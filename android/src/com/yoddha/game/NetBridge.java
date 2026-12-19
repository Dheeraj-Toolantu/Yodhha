package com.yoddha.game;

import android.content.Context;
import android.net.wifi.WifiManager;
import android.os.Build;
import android.os.Handler;
import android.os.Looper;
import android.webkit.JavascriptInterface;
import android.webkit.WebView;

import org.json.JSONObject;

import java.io.BufferedReader;
import java.io.InputStreamReader;
import java.io.OutputStream;
import java.net.DatagramPacket;
import java.net.DatagramSocket;
import java.net.Inet4Address;
import java.net.InetAddress;
import java.net.InetSocketAddress;
import java.net.InterfaceAddress;
import java.net.NetworkInterface;
import java.net.ServerSocket;
import java.net.Socket;
import java.nio.charset.Charset;
import java.util.ArrayList;
import java.util.Collections;
import java.util.List;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/**
 * Local Wi-Fi link between two phones, exposed to the game as window.YoddhaNet.
 *
 *  - host():  opens a TCP server on port 47615 and announces itself with a UDP
 *             broadcast on port 47616 once a second.
 *  - discover(true): listens for those announcements and reports each host.
 *  - join(ip): connects to a host.
 *  - send(line): sends one JSON message (newline-delimited, TCP_NODELAY).
 *
 * Events go back to JavaScript as window.__net.on(type, data). Incoming
 * messages are batched per UI frame so a burst of inputs costs one call.
 */
public class NetBridge {
    static final int TCP_PORT = 47615, UDP_PORT = 47616;
    static final String BEACON = "YODDHA2";
    private static final Charset UTF8 = Charset.forName("UTF-8");

    private final Context ctx;
    private final WebView web;
    private final Handler ui = new Handler(Looper.getMainLooper());
    private final ExecutorService writer = Executors.newSingleThreadExecutor();

    private ServerSocket server;
    private Socket sock;
    private OutputStream out;
    private volatile boolean hosting, discovering;
    private DatagramSocket beaconSock, listenSock;
    private WifiManager.MulticastLock mlock;
    private String name = Build.MODEL;
    private final List<String> inbox = new ArrayList<String>();
    private boolean flushPosted;
    private int session; // bumps on every close so stale threads stay quiet

    NetBridge(Context c, WebView w) { ctx = c.getApplicationContext(); web = w; }

    // ------------------------------------------------------------ JS API
    @JavascriptInterface public String deviceName() { return Build.MODEL; }

    @JavascriptInterface public String localIp() {
        InetAddress a = pickAddress();
        return a == null ? "" : a.getHostAddress();
    }

    @JavascriptInterface public synchronized String host() {
        closeInternal();
        final int my = session;
        try {
            server = new ServerSocket();
            server.setReuseAddress(true);
            server.bind(new InetSocketAddress(TCP_PORT));
        } catch (Exception e) {
            emit("error", msg("Could not open a game on this phone: " + e.getMessage()));
            return localIp();
        }
        hosting = true;
        new Thread(new Runnable() { public void run() {
            try {
                Socket s = server.accept();
                synchronized (NetBridge.this) { if (my != session) { s.close(); return; } }
                attach(s, my);
                hosting = false; // one rival per game
            } catch (Exception e) { /* closed */ }
        }}, "yoddha-accept").start();
        new Thread(new Runnable() { public void run() { beaconLoop(my); } }, "yoddha-beacon").start();
        emit("hosting", "{\"ip\":" + JSONObject.quote(localIp()) + "}");
        return localIp();
    }

    @JavascriptInterface public synchronized void discover(boolean on) {
        discovering = on;
        if (on && listenSock == null) {
            lockMulticast(true);
            new Thread(new Runnable() { public void run() { listenLoop(); } }, "yoddha-discover").start();
        } else if (!on && listenSock != null) {
            listenSock.close(); listenSock = null;
        }
    }

    @JavascriptInterface public void join(final String ip) {
        final int my;
        synchronized (this) { closeInternal(); my = session; }
        new Thread(new Runnable() { public void run() {
            try {
                Socket s = new Socket();
                s.connect(new InetSocketAddress(ip.trim(), TCP_PORT), 5000);
                attach(s, my);
            } catch (Exception e) {
                emit("error", msg("Could not reach " + ip + ". Check that both phones are on the same Wi-Fi."));
            }
        }}, "yoddha-join").start();
    }

    @JavascriptInterface public void send(final String line) {
        final OutputStream o = out;
        if (o == null) return;
        writer.execute(new Runnable() { public void run() {
            try { o.write((line + "\n").getBytes(UTF8)); o.flush(); }
            catch (Exception e) { /* reader thread reports the close */ }
        }});
    }

    @JavascriptInterface public synchronized void close() { closeInternal(); }

    // ------------------------------------------------------------ internals
    private void attach(final Socket s, final int my) throws Exception {
        s.setTcpNoDelay(true);
        s.setKeepAlive(true);
        synchronized (this) {
            if (my != session) { s.close(); return; }
            sock = s; out = s.getOutputStream();
        }
        emit("connected", "{\"ip\":" + JSONObject.quote(s.getInetAddress().getHostAddress()) + "}");
        new Thread(new Runnable() { public void run() {
            try {
                BufferedReader r = new BufferedReader(new InputStreamReader(s.getInputStream(), UTF8));
                String line;
                while ((line = r.readLine()) != null) queue(line, my);
            } catch (Exception e) { /* fall through */ }
            boolean live;
            synchronized (NetBridge.this) { live = my == session; }
            if (live) emit("closed", "{}");
        }}, "yoddha-read").start();
    }

    private void queue(String line, int my) {
        synchronized (inbox) {
            if (my != session) return;
            inbox.add(line);
            if (flushPosted) return;
            flushPosted = true;
        }
        ui.post(new Runnable() { public void run() {
            StringBuilder b = new StringBuilder("window.__net&&window.__net.on('msg',[");
            synchronized (inbox) {
                for (int i = 0; i < inbox.size(); i++) { if (i > 0) b.append(','); b.append(JSONObject.quote(inbox.get(i))); }
                inbox.clear(); flushPosted = false;
            }
            b.append("])");
            web.evaluateJavascript(b.toString(), null);
        }});
    }

    private void emit(final String type, final String json) {
        ui.post(new Runnable() { public void run() {
            web.evaluateJavascript("window.__net&&window.__net.on(" + JSONObject.quote(type) + "," + json + ")", null);
        }});
    }

    private static String msg(String m) { return "{\"message\":" + JSONObject.quote(m) + "}"; }

    private void beaconLoop(int my) {
        try {
            DatagramSocket ds = new DatagramSocket();
            ds.setBroadcast(true);
            synchronized (this) { beaconSock = ds; }
            while (hosting && my == session) {
                InetAddress me = pickAddress();
                String ip = me == null ? "" : me.getHostAddress();
                byte[] data = (BEACON + "|" + ip + "|" + name).getBytes(UTF8);
                for (InetAddress b : broadcastAddresses()) {
                    try { ds.send(new DatagramPacket(data, data.length, b, UDP_PORT)); } catch (Exception e) { /* try next */ }
                }
                Thread.sleep(1000);
            }
            ds.close();
        } catch (Exception e) { /* stopped */ }
    }

    private void listenLoop() {
        try {
            DatagramSocket ds = new DatagramSocket(null);
            ds.setReuseAddress(true);
            ds.setBroadcast(true);
            ds.bind(new InetSocketAddress(UDP_PORT));
            synchronized (this) { listenSock = ds; }
            byte[] buf = new byte[512];
            while (discovering) {
                DatagramPacket p = new DatagramPacket(buf, buf.length);
                ds.receive(p);
                String[] parts = new String(p.getData(), 0, p.getLength(), UTF8).split("\\|", 3);
                if (parts.length < 3 || !BEACON.equals(parts[0])) continue;
                String ip = p.getAddress().getHostAddress();
                InetAddress mine = pickAddress();
                if (mine != null && ip.equals(mine.getHostAddress())) continue; // our own beacon
                emit("found", "{\"ip\":" + JSONObject.quote(ip) + ",\"name\":" + JSONObject.quote(parts[2]) + "}");
            }
        } catch (Exception e) { /* closed */ }
        lockMulticast(false);
    }

    private void lockMulticast(boolean on) {
        try {
            if (on && mlock == null) {
                WifiManager wm = (WifiManager) ctx.getSystemService(Context.WIFI_SERVICE);
                if (wm != null) { mlock = wm.createMulticastLock("yoddha"); mlock.setReferenceCounted(false); mlock.acquire(); }
            } else if (!on && mlock != null) { mlock.release(); mlock = null; }
        } catch (Exception e) { /* optional */ }
    }

    private void closeInternal() {
        session++;
        hosting = false;
        try { if (server != null) server.close(); } catch (Exception e) { }
        try { if (sock != null) sock.close(); } catch (Exception e) { }
        try { if (beaconSock != null) beaconSock.close(); } catch (Exception e) { }
        server = null; sock = null; out = null; beaconSock = null;
        synchronized (inbox) { inbox.clear(); }
    }

    /** Best local IPv4 address: Wi-Fi or hotspot interface first. */
    private static InetAddress pickAddress() {
        InetAddress best = null; int bestScore = -1;
        try {
            for (NetworkInterface ni : Collections.list(NetworkInterface.getNetworkInterfaces())) {
                if (!ni.isUp() || ni.isLoopback()) continue;
                String n = ni.getName().toLowerCase();
                int score = n.startsWith("wlan") ? 3 : (n.startsWith("ap") || n.contains("swlan") || n.contains("softap")) ? 2 : n.startsWith("eth") ? 1 : 0;
                if (n.startsWith("rmnet") || n.startsWith("ccmni") || n.startsWith("tun") || n.startsWith("dummy")) continue;
                for (InetAddress a : Collections.list(ni.getInetAddresses())) {
                    if (!(a instanceof Inet4Address) || a.isLoopbackAddress()) continue;
                    if (!a.isSiteLocalAddress()) continue;
                    if (score > bestScore) { best = a; bestScore = score; }
                }
            }
        } catch (Exception e) { /* none */ }
        return best;
    }

    private static List<InetAddress> broadcastAddresses() {
        List<InetAddress> list = new ArrayList<InetAddress>();
        try {
            for (NetworkInterface ni : Collections.list(NetworkInterface.getNetworkInterfaces())) {
                if (!ni.isUp() || ni.isLoopback()) continue;
                for (InterfaceAddress ia : ni.getInterfaceAddresses()) {
                    InetAddress b = ia.getBroadcast();
                    if (b != null && !list.contains(b)) list.add(b);
                }
            }
            list.add(InetAddress.getByName("255.255.255.255"));
        } catch (Exception e) { /* none */ }
        return list;
    }
}

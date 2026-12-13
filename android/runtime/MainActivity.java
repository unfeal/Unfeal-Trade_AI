package com.unfeal.memecoindesk;

import android.app.Activity;
import android.content.Intent;
import android.content.pm.PackageInfo;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.Bundle;
import android.webkit.*;
import java.io.*;
import java.net.*;
import java.nio.charset.StandardCharsets;
import java.util.Arrays;
import java.util.zip.*;
import org.json.JSONObject;

public final class MainActivity extends Activity {
    private static final String ORIGIN = "https://appassets.androidplatform.net/";
    private static final String REPO = "unfeal/Unfeal-Trade_AI";
    private WebView view;
    private File active, pending;
    private boolean busy;
    private int installedCode;
    private volatile int activeCode;
    private android.content.pm.Signature[] signatures;

    @Override public void onCreate(Bundle state) {
        super.onCreate(state);
        active = new File(getFilesDir(), "web-update.apk");
        pending = new File(getFilesDir(), "web-download.tmp");
        try {
            PackageInfo installed = getPackageManager().getPackageInfo(getPackageName(), PackageManager.GET_SIGNATURES);
            installedCode = activeCode = installed.versionCode;
            signatures = installed.signatures;
            int code = verify(active);
            if (code > installedCode) activeCode = code;
        } catch (Exception error) { active.delete(); }
        view = new WebView(this);
        WebSettings settings = view.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setAllowFileAccess(false);
        settings.setAllowContentAccess(false);
        view.setWebViewClient(new WebViewClient() {
            @Override public WebResourceResponse shouldInterceptRequest(WebView web, WebResourceRequest req) {
                String url = req.getUrl().toString();
                if (!url.startsWith(ORIGIN)) return null;
                String name = req.getUrl().getPath();
                if (name == null || !name.matches("/[A-Za-z0-9._-]+")) return missing();
                name = name.substring(1);
                String mime = name.endsWith(".mjs") ? "text/javascript" : URLConnection.guessContentTypeFromName(name);
                if (mime == null) mime = name.endsWith(".webmanifest") ? "application/manifest+json" : "text/plain";
                try {
                    InputStream stream;
                    if (activeCode > installedCode) {
                        try (ZipFile zip = new ZipFile(active)) {
                            ZipEntry entry = zip.getEntry("assets/" + name);
                            if (entry == null) return missing();
                            stream = new ByteArrayInputStream(read(zip.getInputStream(entry), 2000000));
                        }
                    } else stream = getAssets().open(name);
                    return new WebResourceResponse(mime, "UTF-8", 200, "OK",
                        java.util.Collections.singletonMap("Cache-Control", "no-store"), stream);
                } catch (IOException error) { return missing(); }
            }
            @Override public boolean shouldOverrideUrlLoading(WebView web, WebResourceRequest req) {
                if (!req.isForMainFrame()) return false;
                String url = req.getUrl().toString();
                if (url.equals(ORIGIN + "apply-update") && req.hasGesture() && web.getUrl() != null && web.getUrl().startsWith(ORIGIN)) {
                    update();
                    return true;
                }
                if (url.startsWith(ORIGIN)) return false;
                if (url.startsWith("https://")) {
                    try { startActivity(new Intent(Intent.ACTION_VIEW, req.getUrl())); }
                    catch (android.content.ActivityNotFoundException ignored) {}
                }
                return true;
            }
        });
        setContentView(view);
        view.loadUrl(ORIGIN + "live.html");
    }

    private WebResourceResponse missing() {
        return new WebResourceResponse("text/plain", "UTF-8", 404, "Not Found",
            java.util.Collections.emptyMap(), new ByteArrayInputStream(new byte[0]));
    }

    private int verify(File apk) throws Exception {
        if (!apk.isFile()) return 0;
        PackageInfo info = getPackageManager().getPackageArchiveInfo(apk.getPath(), PackageManager.GET_SIGNATURES);
        if (info == null || !getPackageName().equals(info.packageName) || signatures == null ||
            !Arrays.equals(signatures, info.signatures)) throw new IOException("APK signature");
        try (ZipFile zip = new ZipFile(apk); ZipFile base = new ZipFile(getApplicationInfo().sourceDir)) {
            byte[] dex = read(zip.getInputStream(zip.getEntry("classes.dex")), 2000000);
            if (!Arrays.equals(dex, read(base.getInputStream(base.getEntry("classes.dex")), 2000000)))
                throw new IOException("Native update");
            if (zip.getEntry("assets/live.html") == null || zip.getEntry("assets/app-release.mjs") == null)
                throw new IOException("Missing assets");
        }
        return info.versionCode;
    }

    private void update() {
        if (busy) return;
        busy = true;
        notifyUpdate("Update wird heruntergeladen …");
        new Thread(() -> {
            try {
                JSONObject release = new JSONObject(new String(download("https://api.github.com/repos/" + REPO + "/releases/latest", 500000), StandardCharsets.UTF_8));
                String tag = release.getString("tag_name");
                if (!tag.matches("v[0-9]+\\.[0-9]+\\.[0-9]+") || release.getBoolean("draft") || release.getBoolean("prerelease"))
                    throw new IOException("Release");
                String url = "https://github.com/" + REPO + "/releases/download/" + tag + "/unfeal-trading-ai.apk";
                String digest = null;
                for (int i = 0; i < release.getJSONArray("assets").length(); i++) {
                    JSONObject asset = release.getJSONArray("assets").getJSONObject(i);
                    if (url.equals(asset.optString("browser_download_url"))) digest = asset.optString("digest");
                }
                byte[] bytes = download(url, 10000000);
                byte[] hash = java.security.MessageDigest.getInstance("SHA-256").digest(bytes);
                StringBuilder hex = new StringBuilder("sha256:");
                for (byte b : hash) hex.append(String.format(java.util.Locale.ROOT, "%02x", b & 255));
                if (!hex.toString().equals(digest)) throw new IOException("SHA-256");
                try (FileOutputStream output = new FileOutputStream(pending)) {
                    output.write(bytes);
                    output.getFD().sync();
                }
                int code = verify(pending);
                if (code <= activeCode) throw new IOException("Version");
                if (!pending.renameTo(active)) throw new IOException("Speichern");
                runOnUiThread(() -> {
                    activeCode = code;
                    busy = false;
                    view.loadUrl(ORIGIN + "live.html");
                });
            } catch (Exception error) {
                runOnUiThread(() -> {
                    busy = false;
                    notifyUpdate("Native update".equals(error.getMessage())
                        ? "Diese Version benötigt ein Android-Systemupdate. Öffne den GitHub-Release."
                        : "Update fehlgeschlagen. Versuche es erneut oder öffne den GitHub-Release.");
                });
            } finally { pending.delete(); }
        }).start();
    }

    private byte[] download(String address, int limit) throws Exception {
        for (int redirects = 0; redirects <= 5; redirects++) {
            URL url = new URL(address);
            String host = url.getHost();
            if (!url.getProtocol().equals("https") ||
                !(host.equals("api.github.com") || host.equals("github.com") || host.equals("release-assets.githubusercontent.com") ||
                  host.equals("objects.githubusercontent.com"))) throw new IOException("Download host");
            HttpURLConnection connection = (HttpURLConnection)url.openConnection();
            connection.setInstanceFollowRedirects(false);
            connection.setConnectTimeout(15000);
            connection.setReadTimeout(30000);
            try {
                int status = connection.getResponseCode();
                if (status >= 300 && status < 400) { address = new URL(url, connection.getHeaderField("Location")).toString(); continue; }
                if (status != 200) throw new IOException("HTTP " + status);
                return read(connection.getInputStream(), limit);
            } finally { connection.disconnect(); }
        }
        throw new IOException("Redirect");
    }

    private static byte[] read(InputStream input, int limit) throws IOException {
        try (InputStream stream = input; ByteArrayOutputStream buffer = new ByteArrayOutputStream()) {
            byte[] chunk = new byte[8192];
            for (int size; (size = stream.read(chunk)) != -1;) {
                if (buffer.size() + size > limit) throw new IOException("File size");
                buffer.write(chunk, 0, size);
            }
            return buffer.toByteArray();
        }
    }

    private void notifyUpdate(String message) {
        view.evaluateJavascript("window.unfealUpdateStatus?.(" + JSONObject.quote(message) + ")", null);
    }

    @Override public void onBackPressed() {
        if (view.canGoBack()) view.goBack();
        else super.onBackPressed();
    }
}

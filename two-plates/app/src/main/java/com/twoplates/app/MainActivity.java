package com.twoplates.app;

import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.ContentValues;
import android.content.Intent;
import android.content.pm.ApplicationInfo;
import android.content.res.Configuration;
import android.graphics.Color;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Environment;
import android.os.Handler;
import android.os.Looper;
import android.provider.MediaStore;
import android.view.View;
import android.view.ViewGroup;
import android.view.Window;
import android.webkit.JavascriptInterface;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.FrameLayout;
import android.widget.Toast;

import org.json.JSONArray;
import org.json.JSONObject;
import org.json.JSONTokener;

import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.Charset;
import java.nio.charset.StandardCharsets;
import java.util.HashMap;
import java.util.Locale;
import java.util.Map;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.atomic.AtomicBoolean;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * Two Plates: a WebView shell around the app in assets/www.
 * The app is served from https://appassets.androidplatform.net/ (a reserved, never-routed host)
 * so it gets a normal secure origin for IndexedDB, fetch() and ES modules.
 */
public class MainActivity extends Activity {

    static final String HOST = "appassets.androidplatform.net";
    static final String START_URL = "https://" + HOST + "/index.html";
    private static final int FILE_CHOOSER_REQUEST = 42;
    private static final int MAX_PAGE_BYTES = 5 * 1024 * 1024;

    private WebView webView;
    private FrameLayout root;
    private final ExecutorService io = Executors.newFixedThreadPool(2);
    private final Handler main = new Handler(Looper.getMainLooper());
    private ValueCallback<Uri[]> fileCallback;
    private String userAgent;
    private String pendingSharedUrl;
    private boolean pageReady;
    private static final Pattern URL_IN_TEXT = Pattern.compile("https?://\\S+");

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        styleSystemBars();
        if ((getApplicationInfo().flags & ApplicationInfo.FLAG_DEBUGGABLE) != 0) {
            WebView.setWebContentsDebuggingEnabled(true);
        }
        root = new FrameLayout(this);
        webView = new WebView(this);
        root.addView(webView, new FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));
        setContentView(root);

        WebSettings s = webView.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setDatabaseEnabled(true);
        s.setAllowFileAccess(false);
        s.setAllowContentAccess(false);
        s.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        s.setMediaPlaybackRequiresUserGesture(true);
        userAgent = s.getUserAgentString();

        webView.setWebViewClient(new AppClient());
        webView.setWebChromeClient(new ChromeClient());
        webView.addJavascriptInterface(new Bridge(), "AndroidBridge");
        webView.setBackgroundColor(isNight() ? Color.rgb(0x15, 0x20, 0x26) : Color.rgb(0xF2, 0xF4, 0xF1));

        if (savedInstanceState != null) {
            webView.restoreState(savedInstanceState);
        }
        if (webView.getUrl() == null) {
            webView.loadUrl(START_URL);
        }
        handleShare(getIntent());
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        setIntent(intent);
        handleShare(intent);
    }

    /** "Share → Two Plates" from a browser: open the recipe import with that link. */
    private void handleShare(Intent intent) {
        if (intent == null || !Intent.ACTION_SEND.equals(intent.getAction())) return;
        String text = intent.getStringExtra(Intent.EXTRA_TEXT);
        if (text == null) return;
        Matcher m = URL_IN_TEXT.matcher(text);
        if (!m.find()) return;
        pendingSharedUrl = m.group();
        if (pageReady) flushShare();
    }

    private void flushShare() {
        if (pendingSharedUrl == null || webView == null) return;
        String js = "window.__onSharedUrl && window.__onSharedUrl(" + JSONObject.quote(pendingSharedUrl) + ")";
        pendingSharedUrl = null;
        webView.evaluateJavascript(js, null);
    }

    @Override
    protected void onSaveInstanceState(Bundle outState) {
        super.onSaveInstanceState(outState);
        webView.saveState(outState);
    }

    private boolean isNight() {
        int mode = getResources().getConfiguration().uiMode & Configuration.UI_MODE_NIGHT_MASK;
        return mode == Configuration.UI_MODE_NIGHT_YES;
    }

    @SuppressWarnings("deprecation")
    private void styleSystemBars() {
        boolean night = isNight();
        Window w = getWindow();
        w.setStatusBarColor(night ? Color.rgb(0x15, 0x20, 0x26) : Color.rgb(0xF2, 0xF4, 0xF1));
        w.setNavigationBarColor(night ? Color.rgb(0x1D, 0x2A, 0x31) : Color.WHITE);
        View decor = w.getDecorView();
        int flags = decor.getSystemUiVisibility();
        if (!night) {
            flags |= View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR;
            if (Build.VERSION.SDK_INT >= 26) flags |= View.SYSTEM_UI_FLAG_LIGHT_NAVIGATION_BAR;
        }
        decor.setSystemUiVisibility(flags);
    }

    @Override
    @SuppressWarnings("deprecation")
    public void onBackPressed() {
        webView.evaluateJavascript("(window.__onBack ? window.__onBack() : false)", value -> {
            if (!"true".equals(value)) {
                MainActivity.super.onBackPressed();
            }
        });
    }

    @Override
    protected void onDestroy() {
        io.shutdownNow();
        if (webView != null) {
            root.removeView(webView);
            webView.destroy();
        }
        super.onDestroy();
    }

    @Override
    @SuppressWarnings("deprecation")
    protected void onActivityResult(int requestCode, int resultCode, Intent data) {
        if (requestCode == FILE_CHOOSER_REQUEST && fileCallback != null) {
            Uri[] result = WebChromeClient.FileChooserParams.parseResult(resultCode, data);
            fileCallback.onReceiveValue(result);
            fileCallback = null;
            return;
        }
        super.onActivityResult(requestCode, resultCode, data);
    }

    // ------------------------------------------------------------------ serving assets
    private static final Map<String, String> MIME = new HashMap<>();
    static {
        MIME.put("html", "text/html");
        MIME.put("js", "text/javascript");
        MIME.put("mjs", "text/javascript");
        MIME.put("css", "text/css");
        MIME.put("json", "application/json");
        MIME.put("svg", "image/svg+xml");
        MIME.put("png", "image/png");
        MIME.put("jpg", "image/jpeg");
        MIME.put("webp", "image/webp");
        MIME.put("woff2", "font/woff2");
        MIME.put("txt", "text/plain");
    }

    private WebResourceResponse serveAsset(Uri uri) {
        String path = uri.getPath();
        if (path == null || path.equals("/") || path.isEmpty()) path = "/index.html";
        if (path.contains("..")) return notFound();
        String ext = path.substring(path.lastIndexOf('.') + 1).toLowerCase(Locale.US);
        String mime = MIME.containsKey(ext) ? MIME.get(ext) : "application/octet-stream";
        try {
            InputStream in = getAssets().open("www" + path);
            Map<String, String> headers = new HashMap<>();
            headers.put("Cache-Control", ext.equals("woff2") ? "max-age=31536000" : "no-cache");
            String enc = mime.startsWith("text/") || mime.equals("application/json") || mime.equals("image/svg+xml") ? "utf-8" : null;
            return new WebResourceResponse(mime, enc, 200, "OK", headers, in);
        } catch (IOException e) {
            return notFound();
        }
    }

    private WebResourceResponse notFound() {
        return new WebResourceResponse("text/plain", "utf-8", 404, "Not Found", new HashMap<>(),
                new java.io.ByteArrayInputStream("Not found".getBytes(StandardCharsets.UTF_8)));
    }

    private class AppClient extends WebViewClient {
        @Override
        public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
            Uri u = request.getUrl();
            if (HOST.equals(u.getHost())) return serveAsset(u);
            return super.shouldInterceptRequest(view, request);
        }

        @Override
        public void onPageFinished(WebView view, String url) {
            pageReady = true;
            flushShare();
        }

        @Override
        public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
            Uri u = request.getUrl();
            if (HOST.equals(u.getHost())) return false;
            openExternal(u.toString());
            return true;
        }
    }

    private class ChromeClient extends WebChromeClient {
        @Override
        @SuppressWarnings("deprecation")
        public boolean onShowFileChooser(WebView view, ValueCallback<Uri[]> callback, FileChooserParams params) {
            if (fileCallback != null) fileCallback.onReceiveValue(null);
            fileCallback = callback;
            Intent pick = new Intent(Intent.ACTION_GET_CONTENT);
            pick.addCategory(Intent.CATEGORY_OPENABLE);
            pick.setType("*/*");
            try {
                startActivityForResult(Intent.createChooser(pick, "Choose a backup file"), FILE_CHOOSER_REQUEST);
            } catch (ActivityNotFoundException e) {
                fileCallback = null;
                callback.onReceiveValue(null);
                return false;
            }
            return true;
        }
    }

    private void openExternal(String url) {
        try {
            Intent i = new Intent(Intent.ACTION_VIEW, Uri.parse(url));
            i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            startActivity(i);
        } catch (ActivityNotFoundException e) {
            Toast.makeText(this, "No app can open this link", Toast.LENGTH_SHORT).show();
        }
    }

    // ------------------------------------------------------------------ bridge to the web app
    private void deliver(final String id, final JSONObject res) {
        final String js = "window.__bridgeResolve && window.__bridgeResolve(" + JSONObject.quote(id) + "," + JSONObject.quote(res.toString()) + ")";
        main.post(() -> {
            if (webView != null) webView.evaluateJavascript(js, null);
        });
    }

    public class Bridge {
        @JavascriptInterface
        public void fetchPage(final String id, final String url) {
            io.execute(() -> {
                JSONObject res = httpFetch(url);
                if (needsBrowserFallback(res)) {
                    main.post(() -> browserFetch(id, url, res));
                } else {
                    deliver(id, res);
                }
            });
        }

        @JavascriptInterface
        public void share(final String title, final String text) {
            main.post(() -> {
                Intent send = new Intent(Intent.ACTION_SEND);
                send.setType("text/plain");
                send.putExtra(Intent.EXTRA_SUBJECT, title);
                send.putExtra(Intent.EXTRA_TEXT, text);
                try {
                    startActivity(Intent.createChooser(send, title));
                } catch (ActivityNotFoundException e) {
                    Toast.makeText(MainActivity.this, "No app can share this", Toast.LENGTH_SHORT).show();
                }
            });
        }

        @JavascriptInterface
        public void openUrl(final String url) {
            if (url != null && (url.startsWith("https://") || url.startsWith("http://"))) {
                main.post(() -> openExternal(url));
            }
        }

        @JavascriptInterface
        public void toast(final String msg) {
            main.post(() -> Toast.makeText(MainActivity.this, msg, Toast.LENGTH_SHORT).show());
        }

        @JavascriptInterface
        public String appVersion() {
            try {
                return getPackageManager().getPackageInfo(getPackageName(), 0).versionName;
            } catch (Exception e) {
                return "?";
            }
        }

        /** Automatic copy of the app's data in private storage (survives WebView data loss). */
        @JavascriptInterface
        public void saveBackup(final String json) {
            io.execute(() -> {
                File tmp = new File(getFilesDir(), "backup.json.tmp");
                File dst = new File(getFilesDir(), "backup.json");
                try (OutputStream out = new FileOutputStream(tmp)) {
                    out.write(json.getBytes(StandardCharsets.UTF_8));
                } catch (IOException e) {
                    return;
                }
                //noinspection ResultOfMethodCallIgnored
                tmp.renameTo(dst);
            });
        }

        @JavascriptInterface
        public String readBackup() {
            File f = new File(getFilesDir(), "backup.json");
            if (!f.exists()) return "";
            try (InputStream in = new FileInputStream(f)) {
                return readAll(in, 50 * 1024 * 1024, StandardCharsets.UTF_8);
            } catch (IOException e) {
                return "";
            }
        }

        /** Saves a file the user can find later (Downloads on Android 10+, app folder before that). */
        @JavascriptInterface
        public String saveFile(final String name, final String text) {
            try {
                byte[] bytes = text.getBytes(StandardCharsets.UTF_8);
                if (Build.VERSION.SDK_INT >= 29) {
                    ContentValues v = new ContentValues();
                    v.put(MediaStore.MediaColumns.DISPLAY_NAME, name);
                    v.put(MediaStore.MediaColumns.MIME_TYPE, "application/json");
                    v.put(MediaStore.MediaColumns.RELATIVE_PATH, Environment.DIRECTORY_DOWNLOADS);
                    Uri uri = getContentResolver().insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, v);
                    if (uri == null) return "failed";
                    try (OutputStream out = getContentResolver().openOutputStream(uri)) {
                        if (out == null) return "failed";
                        out.write(bytes);
                    }
                    return "Downloads/" + name;
                } else {
                    File dir = getExternalFilesDir(Environment.DIRECTORY_DOWNLOADS);
                    if (dir == null) return "failed";
                    File f = new File(dir, name);
                    try (OutputStream out = new FileOutputStream(f)) {
                        out.write(bytes);
                    }
                    return f.getAbsolutePath();
                }
            } catch (Exception e) {
                return "failed";
            }
        }
    }

    // ------------------------------------------------------------------ fetching recipe pages
    private static final Pattern LD_JSON = Pattern.compile("<script[^>]*type\\s*=\\s*[\"']?application/ld\\+json[\"']?[^>]*>(.*?)</script>", Pattern.CASE_INSENSITIVE | Pattern.DOTALL);
    private static final Pattern TITLE = Pattern.compile("<title[^>]*>(.*?)</title>", Pattern.CASE_INSENSITIVE | Pattern.DOTALL);
    private static final Pattern CANONICAL = Pattern.compile("<link[^>]+rel=[\"']canonical[\"'][^>]*href=[\"']([^\"']+)", Pattern.CASE_INSENSITIVE);
    private static final Pattern OG_IMAGE = Pattern.compile("<meta[^>]+property=[\"']og:image[\"'][^>]*content=[\"']([^\"']+)", Pattern.CASE_INSENSITIVE);
    private static final Pattern CHARSET = Pattern.compile("charset=([\\w-]+)", Pattern.CASE_INSENSITIVE);

    private JSONObject httpFetch(String startUrl) {
        JSONObject out = new JSONObject();
        HttpURLConnection conn = null;
        try {
            URL url = new URL(startUrl);
            for (int hop = 0; hop < 6; hop++) {
                String proto = url.getProtocol();
                if (!"https".equals(proto) && !"http".equals(proto)) throw new IOException("unsupported link");
                conn = (HttpURLConnection) url.openConnection();
                conn.setInstanceFollowRedirects(false);
                conn.setConnectTimeout(15000);
                conn.setReadTimeout(20000);
                conn.setRequestProperty("User-Agent", userAgent);
                conn.setRequestProperty("Accept", "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8");
                conn.setRequestProperty("Accept-Language", "en-US,en;q=0.9");
                int code = conn.getResponseCode();
                if (code >= 300 && code < 400) {
                    String loc = conn.getHeaderField("Location");
                    conn.disconnect();
                    conn = null;
                    if (loc == null) break;
                    url = new URL(url, loc);
                    continue;
                }
                out.put("status", code);
                out.put("finalUrl", url.toString());
                InputStream in = code >= 400 ? conn.getErrorStream() : conn.getInputStream();
                String html = in == null ? "" : readAll(in, MAX_PAGE_BYTES, charsetOf(conn.getContentType()));
                scrape(out, html);
                return out;
            }
            out.put("error", "too many redirects");
        } catch (Exception e) {
            try {
                out.put("error", e.getClass().getSimpleName() + (e.getMessage() != null ? ": " + e.getMessage() : ""));
            } catch (Exception ignored) {
                // nothing else to report
            }
        } finally {
            if (conn != null) conn.disconnect();
        }
        return out;
    }

    private static boolean needsBrowserFallback(JSONObject res) {
        int status = res.optInt("status", 0);
        if (status == 404 || status == 410) return false;
        if (res.has("error")) return true;
        if (status == 403 || status == 429 || status == 503) return true;
        JSONArray ld = res.optJSONArray("jsonld");
        return status == 200 && (ld == null || ld.length() == 0);
    }

    private static void scrape(JSONObject out, String html) throws Exception {
        JSONArray ld = new JSONArray();
        Matcher m = LD_JSON.matcher(html);
        while (m.find()) ld.put(m.group(1));
        out.put("jsonld", ld);
        Matcher t = TITLE.matcher(html);
        out.put("title", t.find() ? t.group(1).trim() : "");
        Matcher c = CANONICAL.matcher(html);
        out.put("canonical", c.find() ? c.group(1) : "");
        Matcher o = OG_IMAGE.matcher(html);
        out.put("ogImage", o.find() ? o.group(1) : "");
    }

    private static Charset charsetOf(String contentType) {
        if (contentType != null) {
            Matcher m = CHARSET.matcher(contentType);
            if (m.find()) {
                try {
                    return Charset.forName(m.group(1));
                } catch (Exception ignored) {
                    // fall through to UTF-8
                }
            }
        }
        return StandardCharsets.UTF_8;
    }

    private static String readAll(InputStream in, int limit, Charset cs) throws IOException {
        ByteArrayOutputStream buf = new ByteArrayOutputStream();
        byte[] chunk = new byte[16384];
        int n;
        int total = 0;
        try (InputStream src = in) {
            while ((n = src.read(chunk)) != -1) {
                total += n;
                if (total > limit) break;
                buf.write(chunk, 0, n);
            }
        }
        return new String(buf.toByteArray(), cs);
    }

    private static final String EXTRACT_JS = "(function(){try{var s=[].slice.call(document.querySelectorAll('script[type=\"application/ld+json\"]')).map(function(x){return x.textContent;});"
            + "var c=document.querySelector('link[rel=canonical]');var o=document.querySelector('meta[property=\"og:image\"]');"
            + "return JSON.stringify({title:document.title,canonical:c?c.href:'',ogImage:o?o.content:'',jsonld:s,finalUrl:location.href});}catch(e){return JSON.stringify({error:String(e)});}})()";

    /** Loads the page in an invisible WebView (a real browser engine) for sites that block plain HTTP clients. */
    private void browserFetch(final String id, final String url, final JSONObject httpResult) {
        final AtomicBoolean done = new AtomicBoolean(false);
        final WebView w = new WebView(this);
        w.getSettings().setJavaScriptEnabled(true);
        w.getSettings().setDomStorageEnabled(true);
        w.getSettings().setBlockNetworkImage(true);
        w.setAlpha(0f);
        root.addView(w, 0, new FrameLayout.LayoutParams(1, 1));
        final Runnable finish = () -> {
            root.removeView(w);
            w.destroy();
        };
        final Runnable timeout = () -> {
            if (done.compareAndSet(false, true)) {
                deliver(id, httpResult);
                main.post(finish);
            }
        };
        main.postDelayed(timeout, 25000);
        w.setWebViewClient(new WebViewClient() {
            @Override
            public void onPageFinished(final WebView view, String loaded) {
                main.postDelayed(() -> {
                    if (done.get()) return;
                    view.evaluateJavascript(EXTRACT_JS, value -> {
                        if (!done.compareAndSet(false, true)) return;
                        main.removeCallbacks(timeout);
                        JSONObject res = httpResult;
                        try {
                            Object decoded = new JSONTokener(value).nextValue();
                            if (decoded instanceof String) {
                                JSONObject page = new JSONObject((String) decoded);
                                JSONArray ld = page.optJSONArray("jsonld");
                                if (ld != null && ld.length() > 0) {
                                    page.put("status", 200);
                                    page.put("via", "browser");
                                    res = page;
                                }
                            }
                        } catch (Exception ignored) {
                            // keep the plain-HTTP result
                        }
                        deliver(id, res);
                        main.post(finish);
                    });
                }, 1500);
            }
        });
        w.loadUrl(url);
    }
}

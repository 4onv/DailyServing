package ca.dailyserving.app;

import android.app.Activity;
import android.app.AlertDialog;
import android.Manifest;
import android.content.ClipData;
import android.content.ClipboardManager;
import android.content.pm.PackageManager;
import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.net.Uri;
import android.os.Bundle;
import android.view.View;
import android.webkit.WebResourceRequest;
import android.webkit.GeolocationPermissions;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceResponse;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.FrameLayout;
import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.net.URLConnection;
import java.util.Collections;

public final class MainActivity extends Activity {
    private static final String HOST = "dailyserving.local";
    private static final int CAMPUS_LOCATION = 47;
    private WebView web;
    private WatCardWindow watCard;
    private GeolocationPermissions.Callback locationPrompt;
    private String locationOrigin;

    @Override public void onCreate(Bundle savedState) {
        super.onCreate(savedState);
        getWindow().getDecorView().setSystemUiVisibility(
            View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR | View.SYSTEM_UI_FLAG_LIGHT_NAVIGATION_BAR);
        getWindow().setStatusBarColor(0xfffdf7f8);
        getWindow().setNavigationBarColor(0xfffdf7f8);
        FrameLayout frame = new FrameLayout(this);
        frame.setBackgroundColor(0xfffdf7f8);
        frame.setOnApplyWindowInsetsListener((view, insets) -> {
            view.setPadding(insets.getSystemWindowInsetLeft(), insets.getSystemWindowInsetTop(),
                insets.getSystemWindowInsetRight(), insets.getSystemWindowInsetBottom());
            return insets.consumeSystemWindowInsets();
        });
        web = new WebView(this);
        watCard = new WatCardWindow(this, web);
        web.setBackgroundColor(0xfffdf7f8);
        web.getSettings().setJavaScriptEnabled(true);
        web.getSettings().setDomStorageEnabled(true);
        web.getSettings().setAllowFileAccess(false);
        web.getSettings().setAllowContentAccess(false);
        web.getSettings().setGeolocationEnabled(true);
        web.setWebChromeClient(new WebChromeClient() {
            @Override public void onGeolocationPermissionsShowPrompt(String origin, GeolocationPermissions.Callback callback) {
                if (!isLocal(Uri.parse(origin)) || !showingPlanner() || locationPrompt != null) {
                    callback.invoke(origin, false, false);
                    return;
                }
                if (hasLocationPermission()) {
                    callback.invoke(origin, true, false);
                    return;
                }
                locationOrigin = origin;
                locationPrompt = callback;
                requestPermissions(new String[]{Manifest.permission.ACCESS_COARSE_LOCATION,
                    Manifest.permission.ACCESS_FINE_LOCATION}, CAMPUS_LOCATION);
            }

            @Override public void onGeolocationPermissionsHidePrompt() {
                locationPrompt = null;
                locationOrigin = null;
            }
        });
        web.setWebViewClient(new WebViewClient() {
            @Override public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                Uri uri = request.getUrl();
                if (isLocal(uri) && "/connect-watcard".equals(uri.getPath())) {
                    if (request.isForMainFrame() && showingPlanner()) {
                        watCard.setRange(uri);
                        watCard.command(uri);
                    }
                    return true;
                }
                if (isLocal(uri)) return false;
                if (request.isForMainFrame() && "https".equals(uri.getScheme())) {
                    openExternalPage(uri);
                }
                return true;
            }
            @Override public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
                Uri uri = request.getUrl();
                if (!isLocal(uri) || !"GET".equals(request.getMethod())) return error(403, "Forbidden");
                String path = uri.getPath();
                if (path != null && path.startsWith("/waterloo/")) return getWaterlooPage(path.substring("/waterloo/".length()), uri.getEncodedQuery());
                if (path == null || path.contains("..") || path.contains("\\") || !path.startsWith("/")) {
                    return error(400, "Bad path");
                }
                String file = path.length() == 1 ? "index.html" : path.substring(1);
                try {
                    return new WebResourceResponse(contentType(file), null, getAssets().open(file));
                } catch (IOException ex) { return error(404, "Missing asset"); }
            }
        });
        frame.addView(web);
        setContentView(frame);
        web.loadUrl("https://" + HOST + "/index.html");
    }

    private void openExternalPage(Uri uri) {
        Intent browser = new Intent(Intent.ACTION_VIEW, uri).addCategory(Intent.CATEGORY_BROWSABLE);
        try {
            startActivity(browser);
        } catch (ActivityNotFoundException error) {
            new AlertDialog.Builder(this)
                .setTitle("Browser unavailable")
                .setMessage("Copy the link to open " + uri.getHost() + " in a browser.")
                .setPositiveButton("Copy link", (dialog, choice) ->
                    getSystemService(ClipboardManager.class).setPrimaryClip(
                        ClipData.newPlainText("DailyServing link", uri.toString())))
                .setNegativeButton("Cancel", null)
                .show();
        }
    }

    private static boolean isLocal(Uri uri) {
        return "https".equals(uri.getScheme()) && HOST.equals(uri.getHost()) && uri.getPort() == -1;
    }

    private boolean showingPlanner() {
        if (web.getUrl() == null) return false;
        Uri page = Uri.parse(web.getUrl());
        return isLocal(page) && "/index.html".equals(page.getPath());
    }

    private boolean hasLocationPermission() {
        return checkSelfPermission(Manifest.permission.ACCESS_FINE_LOCATION) == PackageManager.PERMISSION_GRANTED ||
            checkSelfPermission(Manifest.permission.ACCESS_COARSE_LOCATION) == PackageManager.PERMISSION_GRANTED;
    }

    @Override public void onRequestPermissionsResult(int requestCode, String[] permissions, int[] results) {
        super.onRequestPermissionsResult(requestCode, permissions, results);
        if (requestCode == CAMPUS_LOCATION && locationPrompt != null) {
            locationPrompt.invoke(locationOrigin, showingPlanner() && hasLocationPermission(), false);
            locationPrompt = null;
            locationOrigin = null;
        }
    }

    @Override protected void onDestroy() {
        watCard.close();
        super.onDestroy();
    }

    @Override protected void onPause() {
        web.onPause();
        super.onPause();
    }

    @Override protected void onResume() {
        super.onResume();
        web.onResume();
    }

    private static String contentType(String file) {
        if (file.endsWith(".js") || file.endsWith(".mjs")) return "text/javascript";
        if (file.endsWith(".css")) return "text/css";
        if (file.endsWith(".json")) return "application/json";
        if (file.endsWith(".svg")) return "image/svg+xml";
        if (file.endsWith(".woff2")) return "font/woff2";
        if (file.endsWith(".webp")) return "image/webp";
        String type = URLConnection.guessContentTypeFromName(file);
        return type == null ? "application/octet-stream" : type;
    }

    private static WebResourceResponse error(int status, String reason) {
        return new WebResourceResponse("text/plain", "utf-8", status, reason,
            Collections.emptyMap(), new ByteArrayInputStream(new byte[0]));
    }

    private static WebResourceResponse getWaterlooPage(String path, String query) {
        boolean menu = "food-services/daily-menu".equals(path) && query != null && query.matches("date=\\d{4}-\\d{2}-\\d{2}");
        boolean reference = query == null && ("food-services/locations-and-hours".equals(path) ||
            "important-dates/undergraduate/2026-2027/final-examinations-end".equals(path));
        if (!menu && !reference) return error(400, "Unknown source");
        HttpURLConnection connection = null;
        try {
            URL url = new URL("https://uwaterloo.ca/" + path + (query == null ? "" : "?" + query));
            connection = (HttpURLConnection) url.openConnection();
            connection.setConnectTimeout(8000);
            connection.setReadTimeout(10000);
            connection.setInstanceFollowRedirects(false);
            connection.setRequestProperty("Accept", "text/html");
            if (connection.getResponseCode() != 200) return error(502, "Menu unavailable");
            try (InputStream stream = connection.getInputStream()) {
                ByteArrayOutputStream data = new ByteArrayOutputStream();
                byte[] buffer = new byte[8192];
                int count;
                while ((count = stream.read(buffer)) != -1) {
                    if (data.size() + count > 4000000) return error(502, "Menu too large");
                    data.write(buffer, 0, count);
                }
                return new WebResourceResponse("text/plain", "utf-8", 200, "OK",
                    Collections.singletonMap("Cache-Control", "no-store"), new ByteArrayInputStream(data.toByteArray()));
            }
        } catch (IOException ex) { return error(503, "Menu unavailable"); }
        finally { if (connection != null) connection.disconnect(); }
    }

    @Override public void onBackPressed() {
        web.evaluateJavascript("window.dispatchEvent(new Event('dailyserving:back',{cancelable:true}))", value -> {
            if ("false".equals(value)) return;
            if (web.canGoBack()) web.goBack();
            else finish();
        });
    }
}

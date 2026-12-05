package ca.dailyserving.app;

import android.app.Activity;
import android.app.Dialog;
import android.net.Uri;
import android.os.Handler;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Button;
import android.widget.LinearLayout;
import android.widget.TextView;
import org.json.JSONObject;
import org.json.JSONTokener;
import java.util.Scanner;

final class WatCardWindow {
    private static final String ROOT = "https://secure.touchnet.net/C22566_oneweb/";
    private final Activity activity;
    private final WebView planner;
    private final Handler handler = new Handler();
    private Dialog dialog;
    private WebView portal;
    private String id, phase, expected, reader;
    private TextView address;
    private boolean reading;

    WatCardWindow(Activity activity, WebView planner) { this.activity = activity; this.planner = planner; }

    void command(Uri request) {
        String key = request.getQueryParameter("id"), action = request.getQueryParameter("action");
        if (key == null || !key.matches("[a-f0-9]{32}")) return;
        if ("open".equals(action)) {
            close();
            id = key;
            phase = "login";
            try (Scanner file = new Scanner(activity.getAssets().open("watcard-page.js"), "UTF-8")) {
                reader = file.useDelimiter("\\A").next().replace("export async function", "async function");
            } catch (Exception ex) { send("failure", null); close(); return; }
            show();
            return;
        }
        if (!key.equals(id) || portal == null) return;
        if ("close".equals(action)) { close(); return; }
        if (!"balance".equals(action) && !"history".equals(action)) return;
        phase = action;
        reading = false;
        expected = ROOT + ("balance".equals(action) ? "Deposit" : "TransactionHistory/Transactions");
        portal.loadUrl(expected);
    }

    private void show() {
        dialog = new Dialog(activity, android.R.style.Theme_Material_Light_NoActionBar);
        LinearLayout layout = new LinearLayout(activity);
        layout.setOrientation(LinearLayout.VERTICAL);
        LinearLayout toolbar = new LinearLayout(activity);
        address = new TextView(activity);
        address.setPadding(16, 0, 0, 0);
        toolbar.addView(address, new LinearLayout.LayoutParams(0, -2, 1));
        Button cancel = new Button(activity);
        cancel.setText("Cancel");
        cancel.setOnClickListener(v -> cancel());
        toolbar.addView(cancel);
        layout.addView(toolbar);
        portal = new WebView(activity);
        portal.getSettings().setJavaScriptEnabled(true);
        portal.getSettings().setDomStorageEnabled(true);
        portal.getSettings().setAllowFileAccess(false);
        portal.getSettings().setAllowContentAccess(false);
        portal.setWebViewClient(new WebViewClient() {
            @Override public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest req) {
                return !"https".equals(req.getUrl().getScheme());
            }
            @Override public void onPageStarted(WebView view, String url, android.graphics.Bitmap icon) {
                if (view == portal) address.setText(Uri.parse(url).getHost());
            }
            @Override public void onReceivedError(WebView view, WebResourceRequest req, WebResourceError error) {
                if (view == portal && req.isForMainFrame() && req.getUrl().toString().equals(view.getUrl())) send("failure", null);
            }
            @Override public void onPageFinished(WebView view, String url) {
                if (view != portal || !url.equals(view.getUrl())) return;
                String path = url.split("[?#]", 2)[0].replaceFirst("/$", "");
                if ("login".equals(phase) && (ROOT + "Account/Dashboard").equalsIgnoreCase(path)) send("ready", null);
                else if (expected != null && expected.equalsIgnoreCase(path) && !reading) read(view);
            }
        });
        layout.addView(portal, new LinearLayout.LayoutParams(-1, 0, 1));
        dialog.setContentView(layout);
        dialog.setOnCancelListener(d -> cancel());
        dialog.show();
        portal.loadUrl(ROOT);
    }

    private String start, end;
    void setRange(Uri request) {
        start = request.getQueryParameter("start");
        end = request.getQueryParameter("end");
    }

    private void read(WebView view) {
        reading = true;
        String kind = phase;
        String range = "{start:" + JSONObject.quote(start) + ",end:" + JSONObject.quote(end) + "}";
        String script = "(function(){" + reader + "\nwindow.__dailyServingResult=null;readWatCardView(" +
            JSONObject.quote(kind) + "," + range + ").then(r=>window.__dailyServingResult=JSON.stringify(r)," +
            "()=>window.__dailyServingResult=JSON.stringify({error:true}));})()";
        view.evaluateJavascript(script, unused -> poll(view, kind));
    }

    private void poll(WebView view, String kind) {
        if (view != portal || !kind.equals(phase) || view.getUrl() == null ||
                !expected.equalsIgnoreCase(view.getUrl().split("[?#]",2)[0].replaceFirst("/$", ""))) return;
        String path = Uri.parse(expected).getPath().toLowerCase(java.util.Locale.ROOT);
        String check = "location.origin === 'https://secure.touchnet.net' && " +
            "(location.pathname.toLowerCase() === " + JSONObject.quote(path) +
            " || location.pathname.toLowerCase() === " + JSONObject.quote(path + "/") +
            ") ? window.__dailyServingResult || null : null";
        view.evaluateJavascript(check, raw -> {
            if (view != portal || !kind.equals(phase)) return;
            if (raw == null || raw.equals("null")) { handler.postDelayed(() -> poll(view, kind), 200); return; }
            try { send(kind, new JSONObject((String)new JSONTokener(raw).nextValue())); }
            catch (Exception e) { send(kind, null); }
        });
    }

    private void send(String kind, JSONObject data) {
        if (id == null || !"https://dailyserving.local/index.html".equals(planner.getUrl())) return;
        try {
            JSONObject message = new JSONObject().put("id", id).put("kind", kind).put("data", data);
            planner.evaluateJavascript("window.dispatchEvent(new CustomEvent('dailyserving:watcard',{detail:JSON.parse(" +
                JSONObject.quote(message.toString()) + ")}))", null);
        } catch (Exception ignored) { }
    }
    private void cancel() { send("cancel", null); close(); }
    void close() {
        handler.removeCallbacksAndMessages(null);
        if (dialog != null) dialog.dismiss();
        WebView old = portal;
        portal = null; dialog = null; expected = null; id = null;
        if (old != null) { old.stopLoading(); old.setWebViewClient(new WebViewClient()); old.destroy(); }
    }
}

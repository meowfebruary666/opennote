package app.opennote.notes;

import android.app.Activity;
import android.content.Intent;
import android.net.Uri;
import android.os.Bundle;
import android.view.WindowInsets;
import android.view.View;
import android.webkit.*;
import android.widget.FrameLayout;
import java.io.*;
import java.net.HttpURLConnection;
import java.net.URL;
import java.util.Locale;

public final class MainActivity extends Activity {
    private static final String HOST="appassets.androidplatform.net";
    private WebView view;
    private String callback;
    private boolean ready;
    private void receive(Intent intent) {
        String url=intent.getDataString();
        if (url!=null && url.length()<8192 && url.startsWith("app.opennote.notes://spotify/callback?")) {
            callback=android.util.Base64.encodeToString(url.getBytes(java.nio.charset.StandardCharsets.UTF_8),android.util.Base64.NO_WRAP);
            deliver();
        }
    }
    private void deliver() {
        if (ready && callback!=null) {
            view.evaluateJavascript("window.opennoteReturn('"+callback+"')",null);
            callback=null;
        }
    }
    @Override protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        receive(intent);
    }
    private ValueCallback<Uri[]> pending;
    private static WebResourceResponse error() {
        return new WebResourceResponse("text/plain","utf-8",404,"Not Found",null,
                new ByteArrayInputStream(new byte[0]));
    }

    private WebResourceResponse resource(Uri url) {
        if (!HOST.equals(url.getHost())) return null;
        String path = url.getPath();
        if (path == null || path.contains("..") || !"https".equals(url.getScheme())) return error();
        try {
            boolean collection=path.matches("/spotify/(album|artist|playlist)/[a-zA-Z0-9]{22}");
            boolean spotify=collection || path.matches("/spotify/[a-zA-Z0-9]{22}");
            if (spotify || path.matches("/genius/[a-zA-Z0-9-]{1,212}-lyrics")) {
                URL urlPage=new URL(spotify ? "https://open.spotify.com/"+(collection?"embed/":"track/")+path.substring(9)
                        : "https://genius.com/"+path.substring(8));
                HttpURLConnection con=(HttpURLConnection)urlPage.openConnection();
                con.setConnectTimeout(5000);
                con.setReadTimeout(6000);
                con.setInstanceFollowRedirects(false);
                try {
                    int status=con.getResponseCode();
                    if (status!=200 || con.getContentLengthLong()>3000000) return error();
                    try (InputStream stream=con.getInputStream()) {
                        ByteArrayOutputStream body=new ByteArrayOutputStream();
                        byte[] buf=new byte[16384];
                        int n;
                        while ((n=stream.read(buf))!=-1) {
                            if (body.size()+n>3000000) return error();
                            body.write(buf,0,n);
                        }
                        return new WebResourceResponse("text/plain","utf-8",new ByteArrayInputStream(body.toByteArray()));
                    }
                } finally { con.disconnect(); }
            }
            String ext = path.substring(path.lastIndexOf('.')+1).toLowerCase(Locale.ROOT);
            String mime=MimeTypeMap.getSingleton().getMimeTypeFromExtension(ext);
            if ("js".equals(ext)) mime="application/javascript";
            if ("woff2".equals(ext)) mime="font/woff2";
            if ("ttf".equals(ext)) mime="font/ttf";
            if ("svg".equals(ext)) mime="image/svg+xml";
            return new WebResourceResponse(mime,null,getAssets().open(path.substring(1)));
        } catch (IOException e) { return error(); }
    }

    @Override public void onCreate(Bundle state) {
        super.onCreate(state);
        FrameLayout root=new FrameLayout(this);
        root.setBackgroundColor(0xff09090a);
        if (android.os.Build.VERSION.SDK_INT>=35) {
            root.setOnApplyWindowInsetsListener(new View.OnApplyWindowInsetsListener() {
                @Override public WindowInsets onApplyWindowInsets(View v, WindowInsets insets) {
                    android.graphics.Insets edges=insets.getInsets(WindowInsets.Type.systemBars()
                            | WindowInsets.Type.displayCutout() | WindowInsets.Type.ime());
                    v.setPadding(edges.left,edges.top,edges.right,edges.bottom);
                    return insets;
                }
            });
        }
        view=new WebView(this);
        root.addView(view);
        setContentView(root);
        view.setBackgroundColor(0xff09090a);
        WebSettings settings=view.getSettings();
        settings.setAllowFileAccess(false);
        settings.setAllowContentAccess(false);
        settings.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setMediaPlaybackRequiresUserGesture(false);
        CookieManager.getInstance().setAcceptCookie(false);
        view.setWebViewClient(new WebViewClient() {
            @Override public void onPageFinished(WebView w,String url) {
                ready=("https://"+HOST+"/index.html").equals(url);
                deliver();
            }
            @Override public WebResourceResponse shouldInterceptRequest(WebView w,WebResourceRequest request) {
                return resource(request.getUrl());
            }
            @Override public boolean shouldOverrideUrlLoading(WebView w,WebResourceRequest request) {
                Uri u=request.getUrl();
                if ("https".equals(u.getScheme()) && ("open.spotify.com".equals(u.getHost()) ||
                    ("accounts.spotify.com".equals(u.getHost()) && "/authorize".equals(u.getPath())) ||
                    "genius.com".equals(u.getHost()) || "lrclib.net".equals(u.getHost()))) {
                    try { startActivity(new Intent(Intent.ACTION_VIEW,u)); }
                    catch (android.content.ActivityNotFoundException ignored) {}
                }
                return true;
            }
        });
        view.setWebChromeClient(new WebChromeClient() {
            @Override public boolean onShowFileChooser(WebView w,ValueCallback<Uri[]> callback,
                                                       FileChooserParams params) {
                if (pending!=null) pending.onReceiveValue(null);
                pending=callback;
                Intent pick=new Intent(Intent.ACTION_OPEN_DOCUMENT);
                pick.addCategory(Intent.CATEGORY_OPENABLE);
                String[] types=params.getAcceptTypes();
                if (types!=null && types.length>0 && types[0].startsWith("image/")) pick.setType("image/*");
                else pick.setType("*/*");
                try { startActivityForResult(pick,1); }
                catch (android.content.ActivityNotFoundException e) {
                    pending=null;callback.onReceiveValue(null);
                }
                return true;
            }
        });
        receive(getIntent());
        view.loadUrl("https://"+HOST+"/index.html");
    }
    @Override protected void onActivityResult(int requestCode,int resultCode,Intent data) {
        super.onActivityResult(requestCode,resultCode,data);
        if (requestCode==1 && pending!=null) {
            Uri file=resultCode==RESULT_OK && data!=null ? data.getData() : null;
            pending.onReceiveValue(file!=null && "content".equals(file.getScheme()) ? new Uri[]{file}:null);
            pending=null;
        }
    }
    @Override public void onDestroy() {
        if (pending!=null) pending.onReceiveValue(null);
        ((FrameLayout)view.getParent()).removeView(view);
        view.destroy();
        super.onDestroy();
    }
}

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
            boolean portrait=path.matches("/portrait/[1-9][0-9]{0,11}");
            if (portrait || path.matches("/genius/[a-zA-Z0-9-]{1,212}-lyrics")) {
                URL urlPage=new URL(portrait ? "https://music.apple.com/us/album/"+path.substring(10)
                        : "https://genius.com/"+path.substring(8));
                HttpURLConnection con=(HttpURLConnection)urlPage.openConnection();
                con.setConnectTimeout(5000);
                con.setReadTimeout(6000);
                con.setInstanceFollowRedirects(false);
                try {
                    int status=con.getResponseCode();
                    // Numeric Apple album URLs redirect to a canonical slug.
                    if (portrait && (status==301 || status==302 || status==307 || status==308)) {
                        String location=con.getHeaderField("Location");
                        if (location==null) return error();
                        URL next=new URL(urlPage,location);
                        if (!"https".equals(next.getProtocol()) || !"music.apple.com".equals(next.getHost())
                                || next.getUserInfo()!=null || next.getPort()!=-1
                                || !next.getPath().startsWith("/us/album/")
                                || !next.getPath().endsWith("/"+path.substring(10))) return error();
                        con.disconnect();
                        con=(HttpURLConnection)next.openConnection();
                        con.setConnectTimeout(5000);
                        con.setReadTimeout(6000);
                        con.setInstanceFollowRedirects(false);
                        status=con.getResponseCode();
                    }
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
            if (path.equals("/catalog/search") || path.equals("/catalog/lookup")) {
                String query = url.getEncodedQuery();
                if (query == null || query.length()>2500) return error();
                URL target = new URL("https://itunes.apple.com/"+path.substring(9)+"?"+query);
                HttpURLConnection con=(HttpURLConnection)target.openConnection();
                con.setConnectTimeout(8000);
                con.setReadTimeout(10000);
                con.setInstanceFollowRedirects(false);
                if (con.getResponseCode()!=200) { con.disconnect(); return error(); }
                return new WebResourceResponse("application/json","utf-8",con.getInputStream());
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
            @Override public WebResourceResponse shouldInterceptRequest(WebView w,WebResourceRequest request) {
                return resource(request.getUrl());
            }
            @Override public boolean shouldOverrideUrlLoading(WebView w,WebResourceRequest request) {
                Uri u=request.getUrl();
                if ("https".equals(u.getScheme()) && (("__ACCOUNT_HOST__".equals(u.getHost()) && "/music/".equals(u.getPath()) && u.getPort()==-1 && u.getUserInfo()==null) ||
                    "music.apple.com".equals(u.getHost()) ||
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

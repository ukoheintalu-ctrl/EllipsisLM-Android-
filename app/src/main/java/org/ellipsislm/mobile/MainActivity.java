package org.ellipsislm.mobile;

import android.app.Activity;
import android.app.AlertDialog;
import android.content.Intent;
import android.content.ClipData;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.speech.tts.TextToSpeech;
import android.speech.tts.Voice;
import android.speech.tts.UtteranceProgressListener;
import android.util.Base64;
import android.view.View;
import android.view.WindowInsets;
import android.view.WindowInsetsController;
import android.view.WindowManager;
import android.widget.FrameLayout;
import android.webkit.PermissionRequest;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Toast;

import androidx.webkit.JavaScriptReplyProxy;
import androidx.webkit.WebViewAssetLoader;
import androidx.webkit.WebViewCompat;
import androidx.webkit.WebViewFeature;

import org.json.JSONObject;
import java.io.*;
import java.util.*;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.util.concurrent.ConcurrentHashMap;

public final class MainActivity extends Activity {
    private static final String ORIGIN = "https://appassets.androidplatform.net";
    private static final String START = ORIGIN + "/assets/index.html";
    private static final int PICK = 42, SAVE = 43;
    private static final long MAX_EXPORT = 128L * 1024 * 1024;
    private WebView web;
    private FrameLayout content;
    private boolean readingFullscreen;
    private StoryMemoryStore storyMemory;
    private ValueCallback<Uri[]> choose;
    private TextToSpeech tts;
    private boolean voiceReady;
    private JavaScriptReplyProxy speechReply, saveReply;
    private String saveId;
    private File exportFile;
    private OutputStream exportStream;
    private long exportLength;
    private final Map<String,HttpURLConnection> localCalls = new ConcurrentHashMap<>();
    private final Set<String> canceledCalls = ConcurrentHashMap.newKeySet();

    @Override public void onCreate(Bundle state) {
        super.onCreate(state);
        storyMemory = new StoryMemoryStore(this);
        try { storyMemory.ensureFolder(); } catch(IOException e) { toast("Story memory folder unavailable; chat history remains available."); }
        // Insets belong to the parent, not the WebView: padding a WebView
        // does not reliably resize its fixed-position HTML viewport.
        content = new FrameLayout(this);
        content.setBackgroundColor(0xff151719);
        if (Build.VERSION.SDK_INT >= 30) {
            getWindow().setDecorFitsSystemWindows(false);
            content.setOnApplyWindowInsetsListener((v, insets) -> {
                updateInsets(insets);
                return WindowInsets.CONSUMED;
            });
        }
        web = new WebView(this);
        web.setBackgroundColor(0xff151719);
        content.addView(web, new FrameLayout.LayoutParams(
            FrameLayout.LayoutParams.MATCH_PARENT, FrameLayout.LayoutParams.MATCH_PARENT));
        setContentView(content);
        if (Build.VERSION.SDK_INT >= 30) content.requestApplyInsets();
        applyReadingMode();
        WebSettings settings = web.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setAllowFileAccess(false);
        settings.setAllowContentAccess(true); // only user-selected content:// documents
        settings.setAllowFileAccessFromFileURLs(false);
        settings.setAllowUniversalAccessFromFileURLs(false);
        settings.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        settings.setJavaScriptCanOpenWindowsAutomatically(false);
        settings.setSupportMultipleWindows(false);
        settings.setMediaPlaybackRequiresUserGesture(true);
        settings.setTextZoom(100);
        final WebViewAssetLoader loader = new WebViewAssetLoader.Builder()
            .addPathHandler("/assets/", new WebViewAssetLoader.AssetsPathHandler(this)).build();
        web.setWebViewClient(new WebViewClient() {
            @Override public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
                Uri uri = request.getUrl();
                if (sameOrigin(uri)) {
                    WebResourceResponse found = loader.shouldInterceptRequest(uri);
                    if (found != null) return found;
                    return new WebResourceResponse("text/plain", "UTF-8", 404, "Not Found",
                        Collections.emptyMap(), new ByteArrayInputStream(new byte[0]));
                }
                return null;
            }
            @Override public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                Uri uri = request.getUrl();
                if (sameOrigin(uri) && "/assets/index.html".equals(uri.getPath())) return false;
                if (request.isForMainFrame() && "https".equals(uri.getScheme())) openExternal(uri);
                return true;
            }
        });
        web.setWebChromeClient(new WebChromeClient() {
            @Override public void onPermissionRequest(PermissionRequest request) { request.deny(); }
            @Override public boolean onShowFileChooser(WebView view, ValueCallback<Uri[]> callback,
                                                        FileChooserParams params) {
                if (choose != null) choose.onReceiveValue(null);
                choose = callback;
                try {
                    Intent pick = params.createIntent();
                    startActivityForResult(pick, PICK);
                    return true;
                } catch (Exception e) {
                    choose.onReceiveValue(null); choose = null;
                    toast("No compatible file picker is installed.");
                    return true;
                }
            }
        });
        if (!WebViewFeature.isFeatureSupported(WebViewFeature.WEB_MESSAGE_LISTENER)) {
            new AlertDialog.Builder(this).setTitle("Update Android System WebView")
                .setMessage("EllipsisLM needs a current Android System WebView for safe file saving and voice playback.")
                .setPositiveButton("Close", (d,w) -> finish()).setCancelable(false).show();
            return;
        }
        WebViewCompat.addWebMessageListener(web, "EllipsisNative", Collections.singleton(ORIGIN),
            (view, message, origin, mainFrame, reply) -> {
                if (!mainFrame || !sameOrigin(origin)) return;
                String id = "";
                try {
                    String raw = message.getData();
                    if (raw == null || raw.length() > 900000) throw new IOException("Message too large.");
                    JSONObject json = new JSONObject(raw);
                    id = json.optString("id");
                    String action = json.getString("action");
                    switch (action) {
                        case "setReadingFullscreen":
                            readingFullscreen=json.getBoolean("enabled");
                            applyReadingMode();
                            response(reply,id,true,Boolean.toString(readingFullscreen)); break;
                        case "readingLayout":
                            response(reply,id,true,readingLayout().toString()); break;
                        case "external":
                            Uri uri = Uri.parse(json.getString("url"));
                            if (!"https".equals(uri.getScheme()) || uri.getHost()==null)
                                throw new IOException("Only HTTPS links may be opened.");
                            openExternal(uri); response(reply,id,true,""); break;
                        case "copy":
                            ((android.content.ClipboardManager)getSystemService(CLIPBOARD_SERVICE))
                                .setPrimaryClip(ClipData.newPlainText("EllipsisLM setup",json.getString("text")));
                            response(reply,id,true,""); break;
                        case "hubGet":
                            publicHubGet(json.getString("url"),reply,id,false); break;
                        case "worldGet":
                            publicHubGet(json.getString("url"),reply,id,true); break;
                        case "storyMemoryInit":
                        case "storyMemoryDeleteStory":
                        case "storyMemoryRead":
                        case "storyMemoryWrite":
                        case "storyMemoryDelete":
                        case "storyMemoryClear":
                            final String memoryId=id;
                            storyMemory.executor.execute(() -> {
                                try {
                                    final String detail=storyMemory.handle(json);
                                    runOnUiThread(() -> response(reply,memoryId,true,detail));
                                } catch(Exception e) {
                                    runOnUiThread(() -> response(reply,memoryId,false,e.getMessage()==null?"Story memory operation failed.":e.getMessage()));
                                }
                            });
                            break;
                        case "kobold":
                            localRequest(json,reply,id); break;
                        case "koboldAbort":
                            String target=json.getString("target");
                            canceledCalls.add(target);
                            // Also expire aborts that arrived just after a completed stream.
                            web.postDelayed(() -> canceledCalls.remove(target), 30000);
                            HttpURLConnection active=localCalls.remove(target);
                            if (active!=null) active.disconnect();
                            response(reply,id,true,""); break;
                        case "speak":
                            speak(json.getString("text"), reply);
                            response(reply,id,true,""); break;
                        case "stopSpeech":
                            if (tts != null) tts.stop();
                            speechEvent(false); response(reply,id,true,""); break;
                        case "saveStart":
                            if (exportFile != null) throw new IOException("A save is already in progress.");
                            exportFile = File.createTempFile("ellipsis-export-", ".bin", getCacheDir());
                            exportStream = new BufferedOutputStream(new FileOutputStream(exportFile));
                            exportLength = 0;
                            response(reply,id,true,""); break;
                        case "saveChunk":
                            if (exportStream == null) throw new IOException("No export started.");
                            byte[] bytes = Base64.decode(json.getString("data"), Base64.DEFAULT);
                            if (exportLength + bytes.length > MAX_EXPORT) throw new IOException("Export exceeds 128 MB.");
                            exportStream.write(bytes); exportLength += bytes.length;
                            response(reply,id,true,""); break;
                        case "saveCancel":
                            if (saveReply == null) clearExport();
                            response(reply,id,true,""); break;
                        case "saveFinish":
                            if (exportStream == null) throw new IOException("No export started.");
                            exportStream.close(); exportStream = null;
                            String name = json.optString("name", "EllipsisLM-backup.zip").replaceAll("[/\\\\\\p{Cntrl}]+","_");
                            if (name.length() > 180) name = name.substring(0,180);
                            if (name.trim().isEmpty()) name = "EllipsisLM-backup.zip";
                            String mime = json.optString("mime","application/octet-stream");
                            if (!mime.matches("[a-zA-Z0-9.+-]+/[a-zA-Z0-9.+-]+")) mime = "application/octet-stream";
                            Intent save = new Intent(Intent.ACTION_CREATE_DOCUMENT)
                                .addCategory(Intent.CATEGORY_OPENABLE).setType(mime)
                                .putExtra(Intent.EXTRA_TITLE, name);
                            saveReply = reply; saveId = id;
                            startActivityForResult(save, SAVE);
                            break; // respond only once user chooses or cancels
                        default: throw new IOException("Unknown app action.");
                    }
                } catch (Exception e) {
                    if (saveReply == reply && Objects.equals(saveId,id)) {
                        saveReply=null; saveId=null; clearExport();
                    }
                    response(reply,id,false,e.getMessage() == null ? "Operation failed." : e.getMessage());
                }
            }
        );
        tts = new TextToSpeech(this, status -> {
            voiceReady = status == TextToSpeech.SUCCESS;
            if (voiceReady && tts != null) tts.setOnUtteranceProgressListener(new UtteranceProgressListener() {
                @Override public void onStart(String id) { runOnUiThread(() -> speechEvent(true)); }
                @Override public void onDone(String id) {
                    if (id.endsWith("-last")) runOnUiThread(() -> speechEvent(false));
                }
                @Override public void onError(String id) { runOnUiThread(() -> {
                    speechEvent(false); toast("Offline voice playback failed.");
                }); }
            });
        });
        web.loadUrl(START);
    }

    private void updateInsets(WindowInsets insets) {
        if (Build.VERSION.SDK_INT < 30 || content == null) return;
        // Keep all physical cutouts safe in both modes. Normal mode always
        // reserves status/navigation bars even during a transient animation.
        android.graphics.Insets cutout = insets.getInsetsIgnoringVisibility(WindowInsets.Type.displayCutout());
        android.graphics.Insets bars = readingFullscreen ? android.graphics.Insets.NONE :
            insets.getInsetsIgnoringVisibility(WindowInsets.Type.systemBars());
        android.graphics.Insets ime = insets.getInsets(WindowInsets.Type.ime());
        int left=Math.max(cutout.left,bars.left), top=Math.max(cutout.top,bars.top);
        int right=Math.max(cutout.right,bars.right), bottom=Math.max(Math.max(cutout.bottom,bars.bottom),ime.bottom);
        if(content.getPaddingLeft()!=left||content.getPaddingTop()!=top||
           content.getPaddingRight()!=right||content.getPaddingBottom()!=bottom)
            content.setPadding(left,top,right,bottom);
    }

    private void applyReadingMode() {
        if (content == null) return;
        if(Build.VERSION.SDK_INT >= 30) {
            WindowInsetsController c=getWindow().getInsetsController();
            if(c!=null){
                c.setSystemBarsBehavior(WindowInsetsController.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE);
                if(readingFullscreen)c.hide(WindowInsets.Type.systemBars());
                else c.show(WindowInsets.Type.systemBars());
            }
            WindowInsets current=content.getRootWindowInsets();
            if(current!=null)updateInsets(current);
            content.requestApplyInsets();
        } else {
            if(readingFullscreen){
                getWindow().addFlags(WindowManager.LayoutParams.FLAG_FULLSCREEN);
                content.setSystemUiVisibility(View.SYSTEM_UI_FLAG_HIDE_NAVIGATION|View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY);
            } else {
                getWindow().clearFlags(WindowManager.LayoutParams.FLAG_FULLSCREEN);
                content.setSystemUiVisibility(0);
            }
        }
    }

    private JSONObject readingLayout() throws Exception {
        JSONObject data=new JSONObject().put("fullscreen",readingFullscreen)
            .put("nativeInsets",Build.VERSION.SDK_INT>=30)
            .put("contentHeightPx",web.getHeight());
        if(Build.VERSION.SDK_INT>=30 && content.getRootWindowInsets()!=null){
            WindowInsets insets=content.getRootWindowInsets();
            int[] screen=new int[2];web.getLocationOnScreen(screen);
            data.put("statusVisible",insets.isVisible(WindowInsets.Type.statusBars()))
                .put("navigationVisible",insets.isVisible(WindowInsets.Type.navigationBars()))
                .put("imeVisible",insets.isVisible(WindowInsets.Type.ime()))
                .put("safeTopPx",insets.getInsetsIgnoringVisibility(WindowInsets.Type.statusBars()|WindowInsets.Type.displayCutout()).top)
                .put("cutoutTopPx",insets.getInsetsIgnoringVisibility(WindowInsets.Type.displayCutout()).top)
                .put("contentTopPx",screen[1]).put("topPaddingPx",content.getPaddingTop());
        }
        return data;
    }

    // Only public, read-only discovery endpoints. No bridge to arbitrary hosts,
    // redirects, cookies, tokens, private addresses or model requests.
    private void publicHubGet(String address, JavaScriptReplyProxy reply, String id, boolean world) throws Exception {
        if (address.length()>4096) throw new IOException("Hub URL too long.");
        URL url=new URL(address);
        String host=url.getHost(), path=url.getPath();
        boolean chub=host.equalsIgnoreCase("api.chub.ai") &&
            (path.equals("/search") || path.matches("/api/characters/[A-Za-z0-9_./%+~@-]+"));
        boolean wyvern=host.equalsIgnoreCase("api.wyvern.chat") &&
            (path.equals("/characters/public") || path.matches("/characters/[A-Za-z0-9_-]+"));
        // World references are limited to public, read-only MediaWiki APIs and
        // specific publisher pages. Never send cookies, credentials, or arbitrary URLs.
        String h=host.toLowerCase(Locale.ROOT);
        boolean api=(h.equals("en.wikipedia.org") && path.equals("/w/api.php")) ||
            ((Arrays.asList("naruto.fandom.com","harrypotter.fandom.com","onepiece.fandom.com",
                "genshin-impact.fandom.com","starwars.fandom.com","witcher.fandom.com").contains(h)) &&
                path.equals("/api.php")) ||
            ((Arrays.asList("azurlane.koumakan.jp","tolkiengateway.net").contains(h)) &&
                (path.equals("/w/api.php")||path.equals("/api.php"))) ||
            ((Arrays.asList("en.uesp.net","bulbapedia.bulbagarden.net").contains(h)) && path.equals("/w/api.php"));
        Uri worldUri=Uri.parse(address);
        boolean wiki=api && "query".equals(worldUri.getQueryParameter("action")) &&
            worldUri.getQueryParameters("action").size()==1 &&
            ("search".equals(worldUri.getQueryParameter("list")) ||
             "extracts|info".equals(worldUri.getQueryParameter("prop")));
        boolean official=url.getQuery()==null &&
            ((h.equals("naruto-official.com")&&path.equals("/en/about")) ||
            (h.equals("azurlane.yo-star.com")&&path.equals("/")) ||
            (h.equals("www.harrypotter.com")&&Arrays.asList("/fact-file/locations/hogwarts",
                "/fact-file/characters-and-pets/harry-potter").contains(path)));
        if (!url.getProtocol().equals("https") || url.getUserInfo()!=null ||
            (url.getPort()!=-1 && url.getPort()!=443) || path.contains("..") ||
            path.toLowerCase(Locale.ROOT).contains("%2e") || !(world ? (wiki || official) : (chub || wyvern)))
            throw new IOException("Unsupported public discovery endpoint.");
        new Thread(() -> {
            HttpURLConnection conn=null;
            try {
                conn=(HttpURLConnection)url.openConnection();
                conn.setRequestMethod("GET");
                conn.setInstanceFollowRedirects(false);
                conn.setConnectTimeout(8000);
                conn.setReadTimeout(12000);
                conn.setRequestProperty("Accept",world&&official?"text/html":"application/json");
                if(world)conn.setRequestProperty("User-Agent","EllipsisLM-Android/2.6 (https://github.com/ukoheintalu-ctrl/EllipsisLM-Android-)");
                int status=conn.getResponseCode();
                if (status!=200) throw new IOException("Hub HTTP "+status);
                if (conn.getContentLengthLong()>2097152) throw new IOException("Hub response too large.");
                ByteArrayOutputStream out=new ByteArrayOutputStream();
                try(InputStream in=conn.getInputStream()){
                    byte[] buf=new byte[8192]; int n;
                    while((n=in.read(buf))!=-1){
                        if(out.size()+n>2097152)throw new IOException("Hub response too large.");
                        out.write(buf,0,n);
                    }
                }
                String result=new String(out.toByteArray(),StandardCharsets.UTF_8);
                runOnUiThread(() -> response(reply,id,true,result));
            } catch(Exception e) {
                String detail=e.getMessage()==null?"Public hub unavailable.":e.getMessage();
                runOnUiThread(() -> response(reply,id,false,detail));
            } finally {if(conn!=null)conn.disconnect();}
        }).start();
    }

    // A native loopback-only transport preserves KoboldCPP streaming without
    // degrading WebView TLS protection or exposing other network destinations.
    private void localRequest(JSONObject json, JavaScriptReplyProxy reply, String id) throws Exception {
        String path=json.getString("path"), method=json.getString("method");
        if (!(path.equals("/v1/models") && method.equals("GET")) &&
            !(path.equals("/v1/chat/completions") && method.equals("POST")) &&
            !(path.equals("/api/extra/abort") && method.equals("POST")) &&
            !(path.equals("/api/extra/tokencount") && method.equals("POST")) &&
            !(path.equals("/api/v1/model") && method.equals("GET")) &&
            !(path.equals("/api/extra/true_max_context_length") && method.equals("GET")) &&
            !(path.equals("/api/v1/config/max_context_length") && method.equals("GET")))
            throw new IOException("Only local KoboldCPP text inference is permitted.");
        final String body=json.optString("body","");
        if (body.length()>700000) throw new IOException("Local request is too large.");
        new Thread(() -> {
            HttpURLConnection conn=null;
            try {
                if (canceledCalls.contains(id)) return;
                conn=(HttpURLConnection)new URL("http://127.0.0.1:5001"+path).openConnection();
                localCalls.put(id,conn);
                if (canceledCalls.contains(id)) return;
                conn.setInstanceFollowRedirects(false);
                conn.setConnectTimeout(5000);
                conn.setReadTimeout(method.equals("GET") ? 5000 : 300000);
                conn.setRequestMethod(method);
                if (method.equals("POST")) {
                    conn.setDoOutput(true);
                    conn.setRequestProperty("Content-Type","application/json");
                    byte[] data=body.getBytes(StandardCharsets.UTF_8);
                    conn.setFixedLengthStreamingMode(data.length);
                    try(OutputStream out=conn.getOutputStream()){out.write(data);}
                }
                int status=conn.getResponseCode();
                if (status>=300 && status<400) throw new IOException("Local redirects are not allowed.");
                sendLocal(reply,new JSONObject().put("event","koboldHeaders").put("id",id)
                    .put("status",status).put("contentType",conn.getContentType()==null?"application/json":conn.getContentType()));
                InputStream stream=status>=400?conn.getErrorStream():conn.getInputStream();
                if (stream!=null) try(InputStream input=stream) {
                    byte[] buffer=new byte[8192]; int n; long total=0;
                    while (!canceledCalls.contains(id) && (n=input.read(buffer))!=-1) {
                        total+=n;
                        if(total>32L*1024*1024) throw new IOException("Local response exceeded size limit.");
                        sendLocal(reply,new JSONObject().put("event","koboldChunk").put("id",id)
                            .put("data",Base64.encodeToString(buffer,0,n,Base64.NO_WRAP)));
                    }
                }
                sendLocal(reply,new JSONObject().put("event","koboldEnd").put("id",id));
            } catch(Exception e) {
                try { sendLocal(reply,new JSONObject().put("event","koboldError").put("id",id)
                    .put("detail","Local KoboldCPP connection failed. Check that it is running in Termux on port 5001.")); }
                catch(Exception ignored){}
            } finally {
                localCalls.remove(id); canceledCalls.remove(id);
                if(conn!=null) conn.disconnect();
            }
        }).start();
    }
    private void sendLocal(JavaScriptReplyProxy reply, JSONObject message) {
        runOnUiThread(() -> { try { reply.postMessage(message.toString()); } catch(Exception ignored){} });
    }

    private boolean sameOrigin(Uri uri) {
        return "https".equals(uri.getScheme())
            && "appassets.androidplatform.net".equals(uri.getHost())
            && (uri.getPort() == -1 || uri.getPort() == 443);
    }

    private void openExternal(Uri uri) {
        if (!"https".equals(uri.getScheme())) return;
        try { startActivity(new Intent(Intent.ACTION_VIEW, uri)); }
        catch (Exception e) { toast("No browser available."); }
    }

    private void speak(String text, JavaScriptReplyProxy reply) throws IOException {
        if (!voiceReady || tts == null) throw new IOException("Android voice is not ready. Install or enable an offline voice in your phone settings.");
        Voice voice = tts.getVoice();
        if (voice == null || voice.isNetworkConnectionRequired()) {
            Set<Voice> voices = tts.getVoices();
            if (voices != null) for (Voice v : voices) {
                if (!v.isNetworkConnectionRequired() && v.getLocale().getLanguage().equals(Locale.getDefault().getLanguage())) {
                    voice = v; break;
                }
            }
            if (voice == null || voice.isNetworkConnectionRequired()) {
                if (voices != null) for (Voice v: voices) if (!v.isNetworkConnectionRequired() && v.getLocale().getLanguage().equals("en")) { voice=v;break; }
            }
        }
        if (voice == null || voice.isNetworkConnectionRequired()) throw new IOException("No offline speech voice is installed. Download a voice in Android Text-to-speech settings.");
        if (tts.setVoice(voice) != TextToSpeech.SUCCESS) throw new IOException("The offline voice could not start.");
        if (text.trim().isEmpty()) return;
        if (text.length() > 100000) throw new IOException("Speech text is too long.");
        tts.stop(); speechReply = reply;
        int max = Math.min(3500, TextToSpeech.getMaxSpeechInputLength()-1);
        String session = UUID.randomUUID().toString();
        int start=0, seq=0;
        while (start < text.length()) {
            int end = Math.min(start + max, text.length());
            if (end < text.length()) {
                int space=text.lastIndexOf(' ', end);
                if (space > start + max/2) end=space+1;
                if (Character.isHighSurrogate(text.charAt(end-1))) end--;
            }
            String part=text.substring(start,end);
            int result=tts.speak(part, seq==0 ? TextToSpeech.QUEUE_FLUSH : TextToSpeech.QUEUE_ADD, null,
                                session+"-"+seq+(end==text.length()?"-last":""));
            if (result != TextToSpeech.SUCCESS) { tts.stop(); speechEvent(false); throw new IOException("Offline voice rejected the text."); }
            start=end; seq++;
        }
    }

    private void response(JavaScriptReplyProxy reply,String id,boolean ok,String detail) {
        if (reply == null) return;
        try { reply.postMessage(new JSONObject().put("id",id).put("ok",ok).put("detail",detail).toString()); }
        catch (Exception ignored) {}
    }
    private void speechEvent(boolean active) {
        if (speechReply == null) return;
        try { speechReply.postMessage(new JSONObject().put("event","speech").put("active",active).toString()); }
        catch (Exception ignored) {}
    }
    private void toast(String text) { Toast.makeText(this,text,Toast.LENGTH_LONG).show(); }
    private void clearExport() {
        if (exportStream != null) try { exportStream.close(); } catch(IOException ignored) {}
        exportStream=null;
        if (exportFile != null) exportFile.delete();
        exportFile=null; exportLength=0;
    }

    @Override protected void onActivityResult(int requestCode,int resultCode,Intent data) {
        super.onActivityResult(requestCode,resultCode,data);
        if (requestCode==PICK && choose != null) {
            ValueCallback<Uri[]> cb=choose; choose=null;
            Uri[] result=WebChromeClient.FileChooserParams.parseResult(resultCode,data);
            cb.onReceiveValue(result);
        } else if (requestCode == SAVE && saveReply != null) {
            final JavaScriptReplyProxy reply=saveReply;
            final String id=saveId;
            final File source=exportFile;
            saveReply=null; saveId=null;
            if (resultCode != RESULT_OK || data == null || data.getData() == null) {
                clearExport(); response(reply,id,false,"Save canceled."); return;
            }
            final Uri dest=data.getData();
            // The picker grants access to this single user-selected document.
            new Thread(() -> {
                boolean ok=false;
                String detail="";
                try (InputStream input=new BufferedInputStream(new FileInputStream(source));
                     OutputStream out=getContentResolver().openOutputStream(dest,"w")) {
                    if (out==null) throw new IOException("Could not open destination.");
                    byte[] b=new byte[65536]; int n;
                    while ((n=input.read(b))!=-1) out.write(b,0,n);
                    out.flush(); ok=true;
                } catch(Exception e) { detail="Could not save your file."; }
                final boolean success=ok; final String msg=detail;
                runOnUiThread(() -> {
                    clearExport(); response(reply,id,success,msg);
                    if (success) toast("File saved.");
                });
            }).start();
        }
    }

    @Override protected void onPause() {
        super.onPause();
        if (tts != null) tts.stop();
        speechEvent(false);
        if (web != null) web.onPause();
    }
    @Override protected void onResume() { super.onResume(); if (web != null) { web.onResume(); applyReadingMode(); } }
    @Override public void onWindowFocusChanged(boolean focused) { super.onWindowFocusChanged(focused); if(focused)applyReadingMode(); }
    @Override public void onBackPressed() {
        if(readingFullscreen){readingFullscreen=false;applyReadingMode();if(web!=null)web.evaluateJavascript("window.ReadingScreen?.sync()",null);return;}
        new AlertDialog.Builder(this).setMessage("Close EllipsisLM? Your stories remain saved on this device.")
            .setNegativeButton("Stay",null).setPositiveButton("Close",(d,w)->finish()).show();
    }
    @Override protected void onDestroy() {
        if(storyMemory!=null) storyMemory.close();
        for (HttpURLConnection conn : localCalls.values()) conn.disconnect();
        localCalls.clear();
        if (tts != null) { tts.stop(); tts.shutdown(); }
        if (choose != null) { choose.onReceiveValue(null); choose=null; }
        clearExport();
        if (web != null) { web.stopLoading(); web.destroy(); }
        super.onDestroy();
    }
}

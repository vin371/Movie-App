package com.vietstream.mobile;

import android.Manifest;
import android.app.Activity;
import android.app.AlertDialog;
import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.content.pm.ActivityInfo;
import android.content.pm.PackageManager;
import android.content.res.Configuration;
import android.graphics.Color;
import android.graphics.drawable.GradientDrawable;
import android.os.Bundle;
import android.os.SystemClock;
import android.speech.RecognizerIntent;
import android.speech.RecognitionListener;
import android.speech.SpeechRecognizer;
import android.util.TypedValue;
import android.view.Gravity;
import android.view.View;
import android.view.ViewGroup;
import android.view.WindowManager;
import android.webkit.JavascriptInterface;
import android.webkit.PermissionRequest;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.FrameLayout;
import android.widget.TextView;
import android.widget.Button;
import android.widget.ImageView;
import android.widget.LinearLayout;
import android.widget.ProgressBar;
import androidx.webkit.JavaScriptReplyProxy;
import androidx.webkit.WebMessageCompat;
import androidx.webkit.WebViewCompat;
import androidx.webkit.WebViewFeature;
import java.util.ArrayList;
import java.util.Collections;
import org.json.JSONObject;

public class MainActivity extends Activity {
  private static final String APP_ORIGIN = "https://movie-app-vietstream.onrender.com";
  private static final String APP_URL = APP_ORIGIN + "/app";
  private static final int VOICE_SEARCH = 41;
  private static final int VOICE_PERMISSION = 42;
  private static final int WEB_MIC_PERMISSION = 43;
  private FrameLayout root;
  private FrameLayout fullscreenContainer;
  private WebView web;
  private View customView;
  private WebChromeClient.CustomViewCallback customCallback;

  // Lớp điều khiển phủ lên video (Overlay)
  private FrameLayout overlayLayout;
  private TextView lockButton;
  private TextView rotateButton;
  private float touchStartX, touchStartY;
  private boolean touchingPlayerButton;
  private View touchBlocker;
  private boolean isLocked = false;
  private Runnable hideControlsRunnable;

  private FrameLayout startup;
  private ProgressBar startupProgress;
  private TextView startupMessage;
  private Button startupRetry;
  private long startupStarted;
  private long startupLastLoad;
  private boolean startupPageFinished;
  private boolean startupTimedOut;
  private Runnable startupTick;
  private int retryCount;
  private int navigationVersion;
  private boolean mainFrameFailed;
  private AlertDialog loadError;
  private JavaScriptReplyProxy voiceReply;
  private String voiceRequest;
  private String systemVoiceRequest;
  private SpeechRecognizer recognizer;
  private PermissionRequest pendingWebMic;

  private boolean canGrantWebMic(PermissionRequest request) {
    String loaded = web == null ? null : web.getUrl();
    return APP_ORIGIN.equals(request.getOrigin().toString())
        && loaded != null && safeRetryUrl(loaded).equals(loaded);
  }

  private void installVoiceSearch() {
    if (!WebViewFeature.isFeatureSupported(WebViewFeature.WEB_MESSAGE_LISTENER)) return;
    WebViewCompat.addWebMessageListener(web, "CPMVVoice", Collections.singleton(APP_ORIGIN),
      (view, message, sourceOrigin, isMainFrame, reply) -> {
        if (!isMainFrame || !APP_ORIGIN.equals(sourceOrigin.toString())
            || message.getType() != WebMessageCompat.TYPE_STRING) return;
        String id = message.getData();
        if (voiceRequest != null && ("cancel:" + voiceRequest).equals(id)) {
          finishVoiceSearch("", "");
          return;
        }
        if (id == null || !id.matches("[0-9]{1,10}")) return;
        if (voiceReply != null || systemVoiceRequest != null) {
          sendVoiceResult(reply, id, "", "Tìm kiếm bằng giọng nói đang mở.");
          return;
        }
        voiceReply = reply;
        voiceRequest = id;
        if (!SpeechRecognizer.isRecognitionAvailable(this)) {
          openSystemVoiceSearch();
        } else if (checkSelfPermission(Manifest.permission.RECORD_AUDIO) != PackageManager.PERMISSION_GRANTED) {
          requestPermissions(new String[] { Manifest.permission.RECORD_AUDIO }, VOICE_PERMISSION);
        } else {
          listenForMovie();
        }
      });
  }

  private Intent speechIntent() {
    return new Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH)
      .putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM)
      .putExtra(RecognizerIntent.EXTRA_LANGUAGE, "vi-VN")
      .putExtra(RecognizerIntent.EXTRA_MAX_RESULTS, 1)
      .putExtra(RecognizerIntent.EXTRA_PROMPT, "Nói tên phim");
  }

  private void openSystemVoiceSearch() {
    systemVoiceRequest = voiceRequest;
    try {
      startActivityForResult(speechIntent(), VOICE_SEARCH);
    } catch (ActivityNotFoundException | SecurityException ignored) {
      systemVoiceRequest = null;
      finishVoiceSearch("", "Thiết bị chưa có dịch vụ giọng nói. Bạn có thể dùng mic trên bàn phím.");
    }
  }

  private void listenForMovie() {
    final String id = voiceRequest;
    try {
      recognizer = SpeechRecognizer.createSpeechRecognizer(this);
      recognizer.setRecognitionListener(new RecognitionListener() {
        @Override public void onReadyForSpeech(Bundle params) {
          if (recognizer != null && id.equals(voiceRequest) && voiceReply != null) {
            voiceReply.postMessage("{\"id\":" + JSONObject.quote(id) + ",\"listening\":true}");
          }
        }
        @Override public void onResults(Bundle results) {
          if (recognizer != null && id.equals(voiceRequest)) finishRecognizedWords(results.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION));
        }
        @Override public void onError(int error) {
          if (recognizer == null || !id.equals(voiceRequest)) return;
          if (error == SpeechRecognizer.ERROR_CLIENT || error == SpeechRecognizer.ERROR_SERVER ||
              error == SpeechRecognizer.ERROR_LANGUAGE_NOT_SUPPORTED) {
            releaseRecognizer();
            openSystemVoiceSearch();
          } else {
            finishVoiceSearch("", error == SpeechRecognizer.ERROR_INSUFFICIENT_PERMISSIONS
              ? "Hãy bật quyền mic rồi thử lại."
              : "Chưa nghe được tên phim. Hãy thử lại hoặc dùng mic trên bàn phím.");
          }
        }
        @Override public void onBeginningOfSpeech() {}
        @Override public void onRmsChanged(float rmsdB) {}
        @Override public void onBufferReceived(byte[] buffer) {}
        @Override public void onEndOfSpeech() {}
        @Override public void onPartialResults(Bundle partialResults) {}
        @Override public void onEvent(int eventType, Bundle params) {}
      });
      recognizer.startListening(speechIntent());
    } catch (RuntimeException ignored) {
      releaseRecognizer();
      openSystemVoiceSearch();
    }
  }

  @Override
  public void onRequestPermissionsResult(int requestCode, String[] permissions, int[] results) {
    super.onRequestPermissionsResult(requestCode, permissions, results);
    if (requestCode == WEB_MIC_PERMISSION) {
      PermissionRequest request = pendingWebMic;
      pendingWebMic = null;
      if (request != null) {
        if (results.length > 0 && results[0] == PackageManager.PERMISSION_GRANTED && canGrantWebMic(request)) {
          request.grant(new String[] { PermissionRequest.RESOURCE_AUDIO_CAPTURE });
        } else request.deny();
      }
      return;
    }
    if (requestCode != VOICE_PERMISSION || voiceReply == null) return;
    if (results.length > 0 && results[0] == PackageManager.PERMISSION_GRANTED) {
      listenForMovie();
    } else {
      finishVoiceSearch("", "Hãy bật quyền mic cho CPMV Play rồi thử lại.");
    }
  }

  private void sendVoiceResult(JavaScriptReplyProxy reply, String id, String text, String error) {
    reply.postMessage("{\"id\":" + JSONObject.quote(id) + ",\"text\":" + JSONObject.quote(text)
      + ",\"error\":" + JSONObject.quote(error) + "}");
  }

  private void finishVoiceSearch(String text, String error) {
    JavaScriptReplyProxy reply = voiceReply;
    String id = voiceRequest;
    voiceReply = null;
    voiceRequest = null;
    releaseRecognizer();
    if (reply != null) sendVoiceResult(reply, id, text, error);
  }

  private void releaseRecognizer() {
    SpeechRecognizer active = recognizer;
    recognizer = null;
    if (active != null) active.destroy();
  }

  private void finishRecognizedWords(ArrayList<String> results) {
    if (results != null && !results.isEmpty() && results.get(0) != null && !results.get(0).trim().isEmpty()) {
      finishVoiceSearch(results.get(0), "");
    } else {
      finishVoiceSearch("", "Chưa nghe được tên phim. Hãy thử lại.");
    }
  }

  @Override
  protected void onActivityResult(int requestCode, int resultCode, Intent data) {
    super.onActivityResult(requestCode, resultCode, data);
    if (requestCode != VOICE_SEARCH) return;
    String id = systemVoiceRequest;
    systemVoiceRequest = null;
    if (id == null || !id.equals(voiceRequest) || voiceReply == null) return;
    ArrayList<String> results = resultCode == RESULT_OK && data != null
      ? data.getStringArrayListExtra(RecognizerIntent.EXTRA_RESULTS) : null;
    if (resultCode == RESULT_OK) finishRecognizedWords(results);
    else finishVoiceSearch("", "");
  }

  @Override
  protected void onDestroy() {
    if (pendingWebMic != null) pendingWebMic.deny();
    pendingWebMic = null;
    voiceReply = null;
    voiceRequest = null;
    if (startupTick != null && web != null) web.removeCallbacks(startupTick);
    releaseRecognizer();
    super.onDestroy();
  }

  public final class PlayerBridge {
    @JavascriptInterface
    public boolean supportsVoiceCapture() { return true; }

    @JavascriptInterface
    public void openTrailer(String videoId) {
      if (videoId == null || !videoId.matches("[A-Za-z0-9_-]{11}")) return;
      runOnUiThread(() -> {
        if (web == null || web.getUrl() == null || !safeRetryUrl(web.getUrl()).equals(web.getUrl())) return;
        try {
          startActivity(new Intent(Intent.ACTION_VIEW,
              android.net.Uri.parse("https://www.youtube.com/watch?v=" + videoId)));
        } catch (ActivityNotFoundException ignored) {
          android.widget.Toast.makeText(MainActivity.this, "Chưa có ứng dụng mở YouTube.", android.widget.Toast.LENGTH_SHORT).show();
        }
      });
    }

    @JavascriptInterface
    public void keepScreenOn(boolean keepOn) {
      runOnUiThread(() -> {
        if (keepOn) getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        else if (customView == null) getWindow().clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
      });
    }

    @JavascriptInterface
    public void enterFullscreen() {
      runOnUiThread(() -> {
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        setRequestedOrientation(ActivityInfo.SCREEN_ORIENTATION_FULL_SENSOR);
        getWindow().getDecorView().setSystemUiVisibility(
          View.SYSTEM_UI_FLAG_FULLSCREEN | View.SYSTEM_UI_FLAG_HIDE_NAVIGATION | View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY
        );
      });
    }

    @JavascriptInterface
    public void exitFullscreen() {
      runOnUiThread(() -> exitFullscreenMode());
    }
  }

  private String safeRetryUrl(String raw) {
    android.net.Uri uri = android.net.Uri.parse(raw);
    android.net.Uri origin = android.net.Uri.parse(APP_ORIGIN);
    return "https".equals(uri.getScheme()) && origin.getHost().equalsIgnoreCase(uri.getHost())
        && (uri.getPort() == -1 || uri.getPort() == 443) ? raw : APP_URL;
  }

  private int dp(int value) {
    return (int) TypedValue.applyDimension(TypedValue.COMPLEX_UNIT_DIP, value, getResources().getDisplayMetrics());
  }

  private void installStartup() {
    startup = new FrameLayout(this);
    startup.setBackgroundColor(Color.parseColor("#101014"));
    startup.setClickable(true);
    LinearLayout column = new LinearLayout(this);
    column.setOrientation(LinearLayout.VERTICAL);
    column.setGravity(Gravity.CENTER);
    column.setPadding(dp(24), dp(20), dp(24), dp(20));
    FrameLayout.LayoutParams centered = new FrameLayout.LayoutParams(dp(300), ViewGroup.LayoutParams.WRAP_CONTENT, Gravity.CENTER);
    startup.addView(column, centered);
    ImageView logo = new ImageView(this);
    logo.setImageResource(R.drawable.ic_launcher);
    column.addView(logo, new LinearLayout.LayoutParams(dp(76), dp(76)));
    TextView title = new TextView(this);
    title.setText("CPMV Play");
    title.setTextSize(28);
    title.setTextColor(Color.parseColor("#F4F2F7"));
    title.setTypeface(title.getTypeface(), android.graphics.Typeface.BOLD);
    title.setPadding(0, dp(16), 0, 0);
    title.setGravity(Gravity.CENTER);
    column.addView(title);
    startupMessage = new TextView(this);
    startupMessage.setTextColor(Color.parseColor("#ADA8B8"));
    startupMessage.setGravity(Gravity.CENTER);
    startupMessage.setPadding(0, dp(16), 0, dp(16));
    column.addView(startupMessage);
    startupProgress = new ProgressBar(this, null, android.R.attr.progressBarStyleHorizontal);
    startupProgress.setIndeterminate(true);
    startupProgress.setIndeterminateTintList(android.content.res.ColorStateList.valueOf(Color.parseColor("#B9A3F5")));
    startupProgress.setImportantForAccessibility(View.IMPORTANT_FOR_ACCESSIBILITY_NO);
    column.addView(startupProgress, new LinearLayout.LayoutParams(dp(96), dp(8)));
    startupRetry = new Button(this);
    startupRetry.setText("Thử lại");
    startupRetry.setOnClickListener(v -> {
      String url = web.getUrl();
      startStartup();
      web.loadUrl(url == null ? APP_URL : safeRetryUrl(url));
    });
    column.addView(startupRetry);
    root.addView(startup, new FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));
    startStartup();
  }

  private boolean isOffline() {
    android.net.ConnectivityManager manager =
      (android.net.ConnectivityManager) getSystemService(CONNECTIVITY_SERVICE);
    if (manager == null) return false;
    android.net.Network network = manager.getActiveNetwork();
    return network == null;
  }

  private void startStartup() {
    if (startupTick != null) web.removeCallbacks(startupTick);
    startupStarted = startupLastLoad = SystemClock.elapsedRealtime();
    startupTimedOut = false;
    startupPageFinished = false;
    startupRetry.setVisibility(View.GONE);
    startupMessage.setText("Đang kết nối máy chủ…");
    startupProgress.setVisibility(View.VISIBLE);
    startupTick = new Runnable() {
      @Override public void run() {
        if (startup == null || isFinishing() || isDestroyed() || startupTimedOut) return;
        long elapsed = SystemClock.elapsedRealtime() - startupStarted;
        if (isOffline() || elapsed >= 90000) {
          startupTimedOut = true;
          startupMessage.setText(isOffline() ? "Bạn đang mất kết nối mạng." : "Máy chủ phản hồi chậm. Hãy thử lại.");
          startupProgress.setVisibility(View.GONE);
          startupRetry.setVisibility(View.VISIBLE);
          web.stopLoading();
          return;
        }
        if (startupPageFinished) {
          final int version = navigationVersion;
          web.evaluateJavascript("(function(){var state=document.documentElement.dataset.cpmvStartup;if(state)return state;var app=document.getElementById('app-content');if(!document.getElementById('cpmv-shell'))return 'missing';if(!app||!app.firstElementChild||app.firstElementChild.classList.contains('loading'))return 'shell';var title=app.querySelector('.page-title');return title&&title.textContent==='Không tải được nội dung'?'failed':'ready';})()", result -> {
            if (startup == null || startupTimedOut || version != navigationVersion) return;
            if ("\"ready\"".equals(result) || "\"failed\"".equals(result)) {
              root.removeView(startup);
              startup = null;
            } else if ((result == null || "null".equals(result) || "\"missing\"".equals(result)) && SystemClock.elapsedRealtime() - startupLastLoad >= 6000) {
              startupPageFinished = false;
              String url = web.getUrl();
              web.loadUrl(url == null ? APP_URL : safeRetryUrl(url));
            }
          });
        }
        web.postDelayed(this, 500);
      }
    };
    web.post(startupTick);
  }

  private void showLoadFailure(String rawUrl, String title, String message, boolean automaticRetry) {
    if (mainFrameFailed || isFinishing() || isDestroyed()) return;
    mainFrameFailed = true;
    if (startup != null) { startupPageFinished = true; return; }
    String retryUrl = safeRetryUrl(rawUrl);
    int version = navigationVersion;
    if (automaticRetry && retryCount++ < 2) {
      web.postDelayed(() -> {
        if (version == navigationVersion && !isFinishing() && !isDestroyed()) web.loadUrl(retryUrl);
      }, 3000);
      return;
    }
    if (loadError != null && loadError.isShowing()) return;
    loadError = new AlertDialog.Builder(this)
        .setTitle(title)
        .setMessage(message)
        .setPositiveButton("Thử lại", (dialog, which) -> {
          retryCount = 0;
          web.loadUrl(retryUrl);
        })
        .setNegativeButton("Đóng", null)
        .show();
  }

  @Override
  public void onCreate(Bundle state) {
    super.onCreate(state);
    // Luôn giữ màn hình sáng khi xem phim
    getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);

    root = new FrameLayout(this);
    web = new WebView(this);
    web.setKeepScreenOn(true);
    WebSettings settings = web.getSettings();
    settings.setJavaScriptEnabled(true);
    settings.setDomStorageEnabled(true);
    settings.setCacheMode(WebSettings.LOAD_DEFAULT);
    settings.setMediaPlaybackRequiresUserGesture(false);
    settings.setSupportZoom(false);
    settings.setBuiltInZoomControls(false);
    settings.setDisplayZoomControls(false);

    web.addJavascriptInterface(new PlayerBridge(), "VietStreamAndroid");
    installVoiceSearch();
    web.setWebViewClient(new WebViewClient() {
      @Override
      public void onPageStarted(WebView view, String url, android.graphics.Bitmap favicon) {
        navigationVersion++;
        startupLastLoad = SystemClock.elapsedRealtime();
        startupPageFinished = false;
        mainFrameFailed = false;
        if (loadError != null && loadError.isShowing()) loadError.dismiss();
      }

      @Override
      public void onPageFinished(WebView view, String url) {
        startupPageFinished = true;
        if (!mainFrameFailed) retryCount = 0;
      }

      @Override
      public void onReceivedError(WebView view, WebResourceRequest request, android.webkit.WebResourceError error) {
        if (!request.isForMainFrame()) return;
        showLoadFailure(request.getUrl().toString(), "Không kết nối được CPMV Play",
            "Kiểm tra kết nối mạng rồi thử lại.", true);
      }

      @Override
      public void onReceivedHttpError(WebView view, WebResourceRequest request, android.webkit.WebResourceResponse response) {
        if (!request.isForMainFrame()) return;
        int status = response.getStatusCode();
        boolean temporary = status >= 500 || status == 429;
        showLoadFailure(request.getUrl().toString(),
            temporary ? "Máy chủ CPMV Play tạm gián đoạn" : "Không tải được trang",
            temporary ? "Dịch vụ chưa sẵn sàng. Hãy thử lại sau. (HTTP " + status + ")"
                : "Không mở được trang này. Hãy thử lại. (HTTP " + status + ")", false);
      }
    });

    web.setWebChromeClient(new WebChromeClient() {
      @Override
      public void onPermissionRequest(PermissionRequest request) {
        String[] resources = request.getResources();
        if (!canGrantWebMic(request) || resources.length != 1 ||
            !PermissionRequest.RESOURCE_AUDIO_CAPTURE.equals(resources[0]) || pendingWebMic != null) {
          request.deny();
          return;
        }
        if (checkSelfPermission(Manifest.permission.RECORD_AUDIO) == PackageManager.PERMISSION_GRANTED) {
          request.grant(new String[] { PermissionRequest.RESOURCE_AUDIO_CAPTURE });
        } else {
          pendingWebMic = request;
          requestPermissions(new String[] { Manifest.permission.RECORD_AUDIO }, WEB_MIC_PERMISSION);
        }
      }

      @Override
      public void onPermissionRequestCanceled(PermissionRequest request) {
        if (pendingWebMic == request) pendingWebMic = null;
      }

      @Override
      public void onShowCustomView(View view, CustomViewCallback callback) {
        if (customView != null) {
          callback.onCustomViewHidden();
          return;
        }
        customView = view;
        customCallback = callback;

        // Container toàn màn hình
        fullscreenContainer = new FrameLayout(MainActivity.this);
        fullscreenContainer.setBackgroundColor(Color.BLACK);
        fullscreenContainer.setKeepScreenOn(true);
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        fullscreenContainer.addView(view, new FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));

        // Lớp chặn chạm nhầm khi đang khóa (trong suốt)
        touchBlocker = new View(MainActivity.this);
        touchBlocker.setVisibility(View.GONE);
        fullscreenContainer.addView(touchBlocker, new FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));

        // Lớp điều khiển phủ lên video (Overlay)
        overlayLayout = new FrameLayout(MainActivity.this);
        fullscreenContainer.addView(overlayLayout, new FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));

        // NÚT KHÓA MÀN HÌNH RIÊNG VỚI BIỂU TƯỢNG 🔒
        // Nằm bên trái / giữa cạnh trái lớp điều khiển phủ lên video, kích thước lớn dễ bấm
        lockButton = new TextView(MainActivity.this);
        lockButton.setGravity(Gravity.CENTER);
        lockButton.setText("🔒\nKhóa");
        lockButton.setTextColor(Color.WHITE);
        lockButton.setTextSize(TypedValue.COMPLEX_UNIT_SP, 14);

        // Nền tối bán trong suốt bo tròn
        GradientDrawable normalBg = new GradientDrawable();
        normalBg.setColor(Color.parseColor("#99141721")); // Bán trong suốt 60%
        normalBg.setCornerRadius(28f);
        normalBg.setStroke(3, Color.parseColor("#44FFFFFF"));
        lockButton.setBackground(normalBg);

        int sizePx = (int) TypedValue.applyDimension(TypedValue.COMPLEX_UNIT_DIP, 64, getResources().getDisplayMetrics());
        FrameLayout.LayoutParams lockLp = new FrameLayout.LayoutParams(sizePx, sizePx);
        lockLp.gravity = Gravity.CENTER_VERTICAL | Gravity.LEFT;
        lockLp.leftMargin = (int) TypedValue.applyDimension(TypedValue.COMPLEX_UNIT_DIP, 24, getResources().getDisplayMetrics());
        overlayLayout.addView(lockButton, lockLp);
        rotateButton = new TextView(MainActivity.this);
        rotateButton.setGravity(Gravity.CENTER);
        rotateButton.setText("↻\nXoay");
        rotateButton.setTextColor(Color.WHITE);
        rotateButton.setTextSize(14);
        rotateButton.setBackgroundColor(Color.parseColor("#99141721"));
        FrameLayout.LayoutParams rotateLp = new FrameLayout.LayoutParams(sizePx, sizePx);
        rotateLp.gravity = Gravity.CENTER_VERTICAL | Gravity.RIGHT;
        rotateLp.rightMargin = lockLp.leftMargin;
        overlayLayout.addView(rotateButton, rotateLp);
        rotateButton.setOnClickListener(v -> {
          if (isLocked) return;
          boolean landscape = getResources().getConfiguration().orientation == Configuration.ORIENTATION_LANDSCAPE;
          setRequestedOrientation(landscape ? ActivityInfo.SCREEN_ORIENTATION_SENSOR_PORTRAIT : ActivityInfo.SCREEN_ORIENTATION_SENSOR_LANDSCAPE);
        });

        // Ban đầu ở toàn màn hình: Cho phép xoay 4 hướng theo cảm biến (FULL_SENSOR)
        isLocked = false;
        setRequestedOrientation(ActivityInfo.SCREEN_ORIENTATION_FULL_SENSOR);
        getWindow().getDecorView().setSystemUiVisibility(
          View.SYSTEM_UI_FLAG_FULLSCREEN | View.SYSTEM_UI_FLAG_HIDE_NAVIGATION | View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY
        );

        // Tự động mờ nút khóa sau 3.5 giây khi người dùng không chạm
        scheduleHideControls();

        // Chạm vào màn hình để hiện lại nút khóa
        touchBlocker.setOnClickListener(v -> {});

        // Bấm nút Khóa / Mở khóa
        lockButton.setOnClickListener(v -> toggleLockState());

        root.addView(fullscreenContainer, new FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));
        web.setVisibility(View.GONE);
      }

      @Override
      public void onHideCustomView() {
        exitFullscreenMode();
      }
    });

    root.addView(web);
    installStartup();
    setContentView(root);

    if (state == null || web.restoreState(state) == null) {
      web.loadUrl(APP_URL);
    }
  }

  @Override public boolean dispatchTouchEvent(android.view.MotionEvent event) {
    if (fullscreenContainer != null) {
      if (event.getActionMasked() == android.view.MotionEvent.ACTION_DOWN) {
        touchStartX = event.getRawX();
        touchStartY = event.getRawY();
        touchingPlayerButton = hitsButton(lockButton, event) || hitsButton(rotateButton, event);
      } else if (event.getActionMasked() == android.view.MotionEvent.ACTION_UP && !touchingPlayerButton) {
        float slop = android.view.ViewConfiguration.get(this).getScaledTouchSlop();
        if (Math.abs(event.getRawX() - touchStartX) < slop && Math.abs(event.getRawY() - touchStartY) < slop) onScreenTouched();
      }
    }
    return super.dispatchTouchEvent(event);
  }

  private boolean hitsButton(View button, android.view.MotionEvent event) {
    if (button == null || button.getVisibility() != View.VISIBLE) return false;
    android.graphics.Rect bounds = new android.graphics.Rect();
    return button.getGlobalVisibleRect(bounds) && bounds.contains((int) event.getRawX(), (int) event.getRawY());
  }

  private void onScreenTouched() {
    if (lockButton == null || fullscreenContainer == null) return;
    if (lockButton.getVisibility() == View.VISIBLE) {
      if (hideControlsRunnable != null) lockButton.removeCallbacks(hideControlsRunnable);
      lockButton.setVisibility(View.GONE);
      if (rotateButton != null) rotateButton.setVisibility(View.GONE);
      return;
    }
    lockButton.setVisibility(View.VISIBLE);
    lockButton.setAlpha(1f);
    lockButton.setText(isLocked ? "🔓\nMở khóa" : "🔒\nKhóa");
    if (rotateButton != null) rotateButton.setVisibility(isLocked ? View.GONE : View.VISIBLE);
    scheduleHideControls();
  }
  private void toggleLockState() {
    if (lockButton == null) return;
    isLocked = !isLocked;
    if (rotateButton != null) rotateButton.setVisibility(isLocked ? View.GONE : View.VISIBLE);
    if (isLocked) {
      // 1. CỐ ĐỊNH HƯỚNG MÀN HÌNH HIỆN TẠI (Dù xoay điện thoại theo hướng nào)
      setRequestedOrientation(ActivityInfo.SCREEN_ORIENTATION_LOCKED);

      // 2. Chặn chạm nhầm vào các điều khiển phát phim
      touchBlocker.setVisibility(View.VISIBLE);

      // 3. Đổi giao diện nút sang trạng thái đang khóa
      GradientDrawable lockedBg = new GradientDrawable();
      lockedBg.setColor(Color.parseColor("#D9E50914")); // Đỏ nổi bật bán trong suốt
      lockedBg.setCornerRadius(28f);
      lockedBg.setStroke(3, Color.parseColor("#FFFF6B72"));
      lockButton.setBackground(lockedBg);
      lockButton.setText("🔓\nMở khóa");
      lockButton.setAlpha(1.0f);
    } else {
      // 1. MỞ KHÓA: Cho phép xoay theo cảm biến ở CẢ BỐN HƯỚNG (FULL_SENSOR)
      setRequestedOrientation(ActivityInfo.SCREEN_ORIENTATION_FULL_SENSOR);

      // 2. Khôi phục các điều khiển phát phim
      touchBlocker.setVisibility(View.GONE);

      // 3. Đổi giao diện nút sang trạng thái sẵn sàng khóa
      GradientDrawable normalBg = new GradientDrawable();
      normalBg.setColor(Color.parseColor("#99141721"));
      normalBg.setCornerRadius(28f);
      normalBg.setStroke(3, Color.parseColor("#44FFFFFF"));
      lockButton.setBackground(normalBg);
      lockButton.setText("🔒\nKhóa");
      lockButton.setAlpha(1.0f);
    }
    if (hideControlsRunnable != null) lockButton.removeCallbacks(hideControlsRunnable);
    lockButton.setVisibility(View.GONE);
    if (rotateButton != null) rotateButton.setVisibility(View.GONE);
  }

  private void scheduleHideControls() {
    if (lockButton == null) return;
    if (hideControlsRunnable != null) lockButton.removeCallbacks(hideControlsRunnable);
    hideControlsRunnable = () -> {
      lockButton.setVisibility(View.GONE);
      if (rotateButton != null) rotateButton.setVisibility(View.GONE);
    };
    lockButton.postDelayed(hideControlsRunnable, 5000);
  }
  private void exitFullscreenMode() {
    if (fullscreenContainer == null && customView == null) return;
    isLocked = false;
    if (lockButton != null && hideControlsRunnable != null) lockButton.removeCallbacks(hideControlsRunnable);
    if (fullscreenContainer != null) {
      root.removeView(fullscreenContainer);
      fullscreenContainer = null;
    }
    customView = null;
    web.setVisibility(View.VISIBLE);
    setRequestedOrientation(ActivityInfo.SCREEN_ORIENTATION_UNSPECIFIED);
    getWindow().getDecorView().setSystemUiVisibility(0);
    if (customCallback != null) {
      customCallback.onCustomViewHidden();
      customCallback = null;
    }
  }

  @Override
  public void onConfigurationChanged(Configuration configuration) {
    super.onConfigurationChanged(configuration);
    // Khi xoay máy: KHÔNG tải lại WebView, giữ nguyên thời điểm phát phim
  }

  @Override
  protected void onSaveInstanceState(Bundle state) {
    web.saveState(state);
    super.onSaveInstanceState(state);
  }

  @Override
  public void onBackPressed() {
    if (customView != null || fullscreenContainer != null) {
      if (isLocked) {
        // Nếu đang khóa thì mở khóa trước
        toggleLockState();
        return;
      }
      exitFullscreenMode();
      return;
    }

    web.evaluateJavascript(
      "(function(){ return window.handleAndroidBack ? window.handleAndroidBack() : false; })()",
      result -> {
        if (!"true".equals(result)) {
          if (web.canGoBack()) {
            web.goBack();
          } else {
            super.onBackPressed();
          }
        }
      }
    );
  }
}

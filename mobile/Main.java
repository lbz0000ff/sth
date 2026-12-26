package local.liusheng.mobile;
import android.app.*;
import android.content.*;
import android.net.Uri;
import android.os.Bundle;
import android.view.*;
import android.webkit.*;
import android.widget.*;
import java.util.ArrayList;

public class Main extends Activity {
  static final String LAN="https://lbzpi.local:8444";
  boolean supportsLan(){return getResources().getIdentifier("telemono_lan","raw",getPackageName())!=0;}
  boolean allowed(String url){
    return (LAN.equals(url)&&supportsLan())||url.matches("https://[a-z0-9-]+[.][a-z0-9.-]+[.]ts[.]net:8443");
  }
  WebView web;
  ValueCallback<Uri[]> files;
  String origin;
  SharedPreferences prefs;
  int dp(int units){return Math.round(getResources().getDisplayMetrics().density*units);}
  public void onCreate(Bundle state){
    super.onCreate(state);
    prefs=getSharedPreferences("private",MODE_PRIVATE);
    origin=prefs.getString("origin","");
    getWindow().setStatusBarColor(0xff47392c);
    getWindow().setNavigationBarColor(0xff47392c);
    if(!allowed(origin)){
      origin="";
      prefs.edit().remove("origin").apply();
      setup("");
    }else open();
  }
  void setup(String message){
    LinearLayout box=new LinearLayout(this);
    box.setOrientation(LinearLayout.VERTICAL);
    box.setGravity(Gravity.CENTER);
    box.setPadding(dp(26),dp(20),dp(26),dp(20));
    box.setBackgroundColor(0xfff6f1e6);
    ImageView icon=new ImageView(this);
    icon.setImageDrawable(getApplicationInfo().loadIcon(getPackageManager()));
    box.addView(icon,dp(74),dp(74));
    TextView title=new TextView(this);
    title.setText(message.isEmpty()?"Telemono":message);
    title.setTextSize(23);
    title.setTextColor(0xff46372a);
    title.setPadding(0,dp(16),0,dp(16));
    box.addView(title);
    EditText address=new EditText(this);
    address.setSingleLine();
    address.setHint("粘贴主机显示的 HTTPS 地址");
    address.setTextColor(0xff46372a);
    address.setHintTextColor(0xff776a5d);
    address.setText(origin);
    address.setInputType(17);
    box.addView(address,-1,-2);
    Button button=new Button(this);
    button.setText("连接");
    button.setOnClickListener(v->{
      String url=address.getText().toString().trim().replaceFirst("/$","");
      if(!allowed(url)){
        address.setError(supportsLan()?"请使用已绑定的树莓派，或 Tailscale HTTPS 地址":"请输入自己的 Tailscale 地址，包含 :8443");return;
      }
      origin=url;
      prefs.edit().putString("origin",origin).apply();
      open();
    });
    if(supportsLan()){
      Button local=new Button(this);
      local.setText("通过家庭局域网连接");
      local.setOnClickListener(v->{address.setText(LAN);button.performClick();});
      box.addView(local,-1,dp(56));
      button.setText("连接上方地址");
    }
    box.addView(button,-1,dp(56));
    ScrollView scroll=new ScrollView(this);
    scroll.setFillViewport(true);
    scroll.addView(box);
    setContentView(scroll);
    if(files!=null){files.onReceiveValue(null);files=null;}
    if(web!=null){web.destroy();web=null;}
  }
  void open(){
    web=new WebView(this);
    web.setBackgroundColor(0xfff6f1e6);
    WebSettings s=web.getSettings();
    s.setJavaScriptEnabled(true);
    s.setDomStorageEnabled(true);
    s.setAllowFileAccess(false);
    s.setAllowContentAccess(false);
    s.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
    CookieManager.getInstance().setAcceptThirdPartyCookies(web,false);
    web.setWebViewClient(new WebViewClient(){
      public boolean shouldOverrideUrlLoading(WebView view,WebResourceRequest req){
        return !req.getUrl().toString().startsWith(origin+"/");
      }
      public void onReceivedError(WebView view,WebResourceRequest req,WebResourceError err){
        if(req.isForMainFrame() && web==view)view.post(()->{if(web==view)setup("暂时无法连接，请检查主机和网络");});
      }
      public void onReceivedHttpError(WebView view,WebResourceRequest req,WebResourceResponse res){
        if(req.isForMainFrame() && web==view)view.post(()->{if(web==view)setup("连接失败，请检查地址或配对码");});
      }
      public boolean onRenderProcessGone(WebView view,RenderProcessGoneDetail detail){
        if(web==view)setup("页面已停止，请重新连接");
        return true;
      }
    });
    web.setWebChromeClient(new WebChromeClient(){
      public boolean onShowFileChooser(WebView view,ValueCallback<Uri[]> cb,FileChooserParams params){
        if(files!=null)files.onReceiveValue(null);
        files=cb;
        Intent pick=new Intent(Intent.ACTION_OPEN_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE).setType("*/*");
        pick.putExtra(Intent.EXTRA_ALLOW_MULTIPLE,params.getMode()==FileChooserParams.MODE_OPEN_MULTIPLE);
        try{startActivityForResult(pick,42);}catch(ActivityNotFoundException e){files=null;cb.onReceiveValue(null);}
        return true;
      }
    });
    setContentView(web);
    web.loadUrl(origin+"/");
  }
  protected void onActivityResult(int request,int result,Intent data){
    super.onActivityResult(request,result,data);
    if(request!=42||files==null)return;
    ArrayList<Uri> selected=new ArrayList<>();
    if(result==RESULT_OK&&data!=null){
      ClipData clip=data.getClipData();
      if(clip!=null){for(int i=0;i<clip.getItemCount();i++)selected.add(clip.getItemAt(i).getUri());}
      else selected.add(data.getData());
    }
    selected.removeIf(uri->uri==null||!"content".equals(uri.getScheme()));
    files.onReceiveValue(selected.isEmpty()?null:selected.toArray(new Uri[0]));
    files=null;
  }
  public void onBackPressed(){
    if(web==null){super.onBackPressed();return;}
    web.evaluateJavascript("!!document.querySelector('.pa-dialog[open],.pa-library[data-overlay],.pa-side-mask')",value->{
      if(web==null)return;
      if("true".equals(value))web.evaluateJavascript("document.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true}))",null);
      else moveTaskToBack(true);
    });
  }
  protected void onPause(){if(web!=null)web.onPause();super.onPause();}
  protected void onResume(){super.onResume();if(web!=null)web.onResume();}
  protected void onDestroy(){if(files!=null)files.onReceiveValue(null);if(web!=null)web.destroy();super.onDestroy();}
}

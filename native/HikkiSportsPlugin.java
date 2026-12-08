package studio.hikki.notes;
import android.Manifest;
import android.os.Build;
import android.content.Context;
import android.content.SharedPreferences;
import android.app.NotificationManager;
import androidx.core.app.NotificationManagerCompat;
import com.getcapacitor.*;
import com.getcapacitor.annotation.*;
import com.google.firebase.messaging.FirebaseMessaging;
@CapacitorPlugin(name="HikkiSports", permissions={@Permission(alias="notifications",strings={Manifest.permission.POST_NOTIFICATIONS})})
public class HikkiSportsPlugin extends Plugin {
  private static final String TOPIC="hikki-palmeiras-";
  private static final String[] KINDS={"start","goals","opponent","correction","interval","second","end","schedule"};

  static boolean enabled(SharedPreferences prefs,String kind) {
    boolean legacy=("opponent".equals(kind)||"correction".equals(kind))&&prefs.getBoolean("goals",false);
    return prefs.getBoolean(kind,legacy);
  }

  static void reconcile(SharedPreferences prefs){
    try{
      FirebaseMessaging messaging=FirebaseMessaging.getInstance();
      String test=prefs.getString("remoteTestTopic",null);
      if(test!=null)messaging.subscribeToTopic(test);
      for(String kind:KINDS){
        if(enabled(prefs,kind))messaging.subscribeToTopic(TOPIC+kind);
        else if(prefs.contains(kind))messaging.unsubscribeFromTopic(TOPIC+kind);
      }
    }catch(IllegalStateException ignored){}
  }

  @Override public void load(){
    SportsMessagingService.ensureChannel(getContext());
    reconcile(prefs());
  }

  private String kind(PluginCall call){
    String k=call.getString("kind","");
    return java.util.Arrays.asList(KINDS).contains(k)?k:null;
  }

  @PluginMethod public void consumeMatch(PluginCall call){
    getActivity().runOnUiThread(()->{
      String id=getActivity().getIntent().getStringExtra("matchId");
      getActivity().getIntent().removeExtra("matchId");
      JSObject result=new JSObject();
      if(id!=null&&id.matches("[0-9]{1,24}"))result.put("id",id);
      call.resolve(result);
    });
  }
  private android.content.SharedPreferences prefs(){return getContext().getSharedPreferences("hikki_sports",Context.MODE_PRIVATE);}
  @PluginMethod public void setRemoteTest(PluginCall call){
    var prefs=prefs();
    String current=prefs.getString("remoteTestTopic",null);
    boolean enable=Boolean.TRUE.equals(call.getBoolean("enabled"));
    if(!enable&&current==null){call.resolve();return;}
    String topic=current==null?"hikki-test-"+java.util.UUID.randomUUID():current;
    try{
      var messaging=FirebaseMessaging.getInstance();
      var task=enable?messaging.subscribeToTopic(topic):messaging.unsubscribeFromTopic(topic);
      task.addOnCompleteListener(result->{
        if(!result.isSuccessful()){call.reject("Falha ao atualizar a inscrição de teste");return;}
        var edit=prefs.edit();
        var response=new JSObject();
        if(enable){
          edit.putString("remoteTestTopic",topic);
          response.put("topic",topic);
        }else edit.remove("remoteTestTopic");
        edit.apply();
        call.resolve(response);
      });
    }catch(IllegalStateException error){call.reject("Firebase indisponível",error);}
  }
  @PluginMethod public void status(PluginCall call){
    JSObject result=new JSObject();
    boolean configured=false;
    for(String k:KINDS){result.put(k,enabled(prefs(),k));configured|=prefs().contains(k);}
    result.put("configured",configured);
    result.put("lastReceivedAt",prefs().getLong("lastReceivedAt",0));
    result.put("tokenAt",prefs().getLong("tokenAt",0));
    if(Build.VERSION.SDK_INT>=26){
      var channel=getContext().getSystemService(NotificationManager.class).getNotificationChannel(SportsMessagingService.CHANNEL);
      if(channel!=null)result.put("channelEnabled",channel.getImportance()!=NotificationManager.IMPORTANCE_NONE);
    }
    result.put("permission",NotificationManagerCompat.from(getContext()).areNotificationsEnabled());
    try{
      FirebaseMessaging.getInstance().getToken().addOnCompleteListener(task->{
        result.put("registered",task.isSuccessful()&&task.getResult()!=null);
        call.resolve(result);
      });
    }catch(IllegalStateException e){
      result.put("registered",false);
      call.resolve(result);
    }
  }
  @PluginMethod public void setEnabled(PluginCall call){
    if(Boolean.TRUE.equals(call.getBoolean("enabled")) && Build.VERSION.SDK_INT>=33 && getPermissionState("notifications")!=PermissionState.GRANTED){
      requestPermissionForAlias("notifications",call,"permissionResult");return;
    }
    apply(call);
  }
  @PermissionCallback private void permissionResult(PluginCall call){
    if(getPermissionState("notifications")!=PermissionState.GRANTED){call.reject("Permissão de notificações negada");return;}
    apply(call);
  }
  private void apply(PluginCall call){
    String k=kind(call);if(k==null){call.reject("Tipo de alerta inválido");return;}
    boolean enabled=Boolean.TRUE.equals(call.getBoolean("enabled"));
    if(enabled&&!NotificationManagerCompat.from(getContext()).areNotificationsEnabled()){call.reject("Notificações bloqueadas no Android");return;}
    try {
      FirebaseMessaging f=FirebaseMessaging.getInstance();
      com.google.android.gms.tasks.Task<Void> task=enabled?f.subscribeToTopic(TOPIC+k):f.unsubscribeFromTopic(TOPIC+k);
      task.addOnCompleteListener(t->{if(!t.isSuccessful()){call.reject("Falha na inscrição Firebase");return;}var state=prefs();
        var edit=state.edit();
        if("goals".equals(k)){
          for(String related:new String[]{"opponent","correction"}){
            if(!state.contains(related))edit.putBoolean(related,enabled(state,related));
          }
        }
        edit.putBoolean(k,enabled).apply();
        reconcile(state);
        call.resolve();});
    } catch(Exception e){call.reject("Firebase indisponível",e);}
  }
}

package studio.hikki.notes;
import android.Manifest;
import android.os.Build;
import android.content.Context;
import android.content.pm.PackageManager;
import androidx.core.app.NotificationManagerCompat;
import com.getcapacitor.*;
import com.getcapacitor.annotation.*;
import com.google.firebase.messaging.FirebaseMessaging;
@CapacitorPlugin(name="HikkiSports", permissions={@Permission(alias="notifications",strings={Manifest.permission.POST_NOTIFICATIONS})})
public class HikkiSportsPlugin extends Plugin {
  private static final String TOPIC="hikki-palmeiras";
  private android.content.SharedPreferences prefs(){return getContext().getSharedPreferences("hikki_sports",Context.MODE_PRIVATE);}
  @PluginMethod public void status(PluginCall call){
    JSObject result=new JSObject();
    result.put("enabled",prefs().getBoolean("enabled",false));
    result.put("permission",NotificationManagerCompat.from(getContext()).areNotificationsEnabled());
    call.resolve(result);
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
    boolean enabled=Boolean.TRUE.equals(call.getBoolean("enabled"));
    if(enabled&&!NotificationManagerCompat.from(getContext()).areNotificationsEnabled()){call.reject("Notificações bloqueadas no Android");return;}
    try {
      FirebaseMessaging f=FirebaseMessaging.getInstance();
      com.google.android.gms.tasks.Task<Void> task=enabled?f.subscribeToTopic(TOPIC):f.unsubscribeFromTopic(TOPIC);
      task.addOnCompleteListener(t->{if(!t.isSuccessful()){call.reject("Falha na inscrição Firebase");return;}prefs().edit().putBoolean("enabled",enabled).apply();call.resolve();});
    } catch(Exception e){call.reject("Firebase indisponível",e);}
  }
}

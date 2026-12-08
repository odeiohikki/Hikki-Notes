package studio.hikki.notes;

import android.Manifest;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.os.Build;
import android.content.pm.PackageManager;
import androidx.core.app.NotificationCompat;
import androidx.core.app.NotificationManagerCompat;
import com.google.firebase.messaging.FirebaseMessagingService;
import com.google.firebase.messaging.RemoteMessage;

public class SportsMessagingService extends FirebaseMessagingService {
  static final String CHANNEL = "hikki_sports";

  static void ensureChannel(Context context) {
    if (Build.VERSION.SDK_INT >= 26) {
      context.getSystemService(NotificationManager.class).createNotificationChannel(
        new NotificationChannel(CHANNEL, "Meu Time", NotificationManager.IMPORTANCE_HIGH)
      );
    }
  }

  @Override public void onMessageReceived(RemoteMessage message) {
    String kind = message.getData().get("kind");
    String match = message.getData().get("matchId");
    String event = message.getData().get("eventId");
    var prefs = getSharedPreferences("hikki_sports", MODE_PRIVATE);
    prefs.edit().putLong("lastReceivedAt", System.currentTimeMillis()).apply();

    RemoteMessage.Notification notification = message.getNotification();
    String title = notification == null ? message.getData().get("title") : notification.getTitle();
    String body = notification == null ? message.getData().get("body") : notification.getBody();
    if (title == null || body == null || !NotificationManagerCompat.from(this).areNotificationsEnabled()) return;
    if (Build.VERSION.SDK_INT >= 33 && checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) return;
    String testTopic = prefs.getString("remoteTestTopic", "");
    boolean test = !testTopic.isEmpty() && ("/topics/" + testTopic).equals(message.getFrom());
    if (!test && (kind == null || !HikkiSportsPlugin.enabled(prefs, kind))) return;
    String identity = event == null ? message.getMessageId() : event;
    if (identity != null && (identity.equals(prefs.getString("lastDisplayedEvent", "")) ||
        java.util.Arrays.asList(prefs.getString("displayedEvents", "").split("\n")).contains(identity))) return;
    ensureChannel(this);
    Intent launch = new Intent(this, MainActivity.class).addFlags(Intent.FLAG_ACTIVITY_CLEAR_TOP);
    if (!test && match != null && match.matches("[0-9]{1,24}")) launch.putExtra("matchId", match);
    int request = identity == null ? 0 : identity.hashCode();
    var builder = new NotificationCompat.Builder(this, CHANNEL)
      .setSmallIcon(R.drawable.ic_stat_sports)
      .setContentTitle(title)
      .setContentText(body)
      .setStyle(new NotificationCompat.BigTextStyle().bigText(body))
      .setPriority(NotificationCompat.PRIORITY_HIGH)
      .setVisibility(NotificationCompat.VISIBILITY_PRIVATE)
      .setOnlyAlertOnce(true)
      .setAutoCancel(true)
      .setContentIntent(PendingIntent.getActivity(this, request, launch,
        PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE));
    try {
      getSystemService(NotificationManager.class).notify(identity, 0, builder.build());
      if (identity != null && !identity.contains("\n")) {
        var history = new java.util.ArrayDeque<String>(java.util.Arrays.asList(prefs.getString("displayedEvents", "").split("\n")));
        history.remove("");
        history.addLast(identity);
        while (history.size() > 128) history.removeFirst();
        prefs.edit().putString("displayedEvents", android.text.TextUtils.join("\n", history)).apply();
      }
    } catch (SecurityException ignored) {
      // Permission can be revoked between the check and notify.
    }
  }

  @Override public void onNewToken(String token) {
    var prefs = getSharedPreferences("hikki_sports", MODE_PRIVATE);
    prefs.edit().putLong("tokenAt", System.currentTimeMillis()).apply();
    HikkiSportsPlugin.reconcile(prefs);
  }
}

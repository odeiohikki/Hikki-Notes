"""Apply the Hikki Notes sources and resources to a synced Capacitor project."""

import re
from pathlib import Path
from shutil import copy2
from xml.etree import ElementTree as ET

java = Path('android/app/src/main/java/studio/hikki/notes')
for source in ('HikkiSportsPlugin.java', 'SportsMessagingService.java'):
    copy2(source, java / source)

path = Path('android/app/src/main/AndroidManifest.xml')
namespace = 'http://schemas.android.com/apk/res/android'
ET.register_namespace('android', namespace)
ET.register_namespace('tools', 'http://schemas.android.com/tools')
manifest = ET.parse(path)
root = manifest.getroot()
application = root.find('application')

def element(parent, tag, **attrs):
    return ET.SubElement(parent, tag, {'{%s}%s' % (namespace, name): value for name, value in attrs.items()})

# The user can grant this special access in Settings. Android's app-side check
# and Capacitor's inexact fallback still apply when access has not been granted.
exact = element(root, 'uses-permission', name='android.permission.SCHEDULE_EXACT_ALARM')
exact.set('{http://schemas.android.com/tools}ignore', 'ProtectedPermissions')
for permission in root.findall('uses-permission'):
    root.remove(permission)
    root.insert(list(root).index(application), permission)
element(application, 'meta-data', name='com.google.firebase.messaging.default_notification_icon',
        resource='@drawable/ic_stat_general')
element(application, 'meta-data', name='com.google.firebase.messaging.default_notification_channel_id',
        value='hikki_sports')
service = element(application, 'service', name='.SportsMessagingService', exported='false')
element(ET.SubElement(service, 'intent-filter'), 'action', name='com.google.firebase.MESSAGING_EVENT')
ET.indent(manifest, space='    ')
manifest.write(path, encoding='utf-8', xml_declaration=True)
# Keep the WebView inside system bars, including Android 15.
activity = Path('android/app/src/main/java/studio/hikki/notes/MainActivity.java')
activity.write_text("""package studio.hikki.notes;
import android.os.Bundle;
import android.view.View;
import androidx.core.view.ViewCompat;
import androidx.core.view.WindowInsetsCompat;
import androidx.core.graphics.Insets;
import androidx.core.view.WindowCompat;
import com.getcapacitor.BridgeActivity;
public class MainActivity extends BridgeActivity {
  @Override protected void onNewIntent(android.content.Intent intent) {
    setIntent(intent);
    super.onNewIntent(intent);
    if (bridge != null && intent.hasExtra("matchId")) {
      bridge.getWebView().evaluateJavascript("window.dispatchEvent(new Event('hikkiSportsIntent'))", null);
    }
  }
  @Override public void onCreate(Bundle state) {
    registerPlugin(BackupPlugin.class);
    registerPlugin(HikkiSportsPlugin.class);
    super.onCreate(state);
    getOnBackPressedDispatcher().addCallback(this, new androidx.activity.OnBackPressedCallback(true) {
      @Override public void handleOnBackPressed() {
        bridge.getWebView().evaluateJavascript(
          "Boolean(document.querySelector('dialog[open]') || document.querySelector('main')?.dataset.tab > 0) && (window.dispatchEvent(new Event('hikkiBack')), true)",
          handled -> {
            if (!"true".equals(handled)) {
              setEnabled(false);
              getOnBackPressedDispatcher().onBackPressed();
              setEnabled(true);
            }
          }
        );
      }
    });
    WindowCompat.setDecorFitsSystemWindows(getWindow(), false);
    View root = findViewById(android.R.id.content);
    ViewCompat.setOnApplyWindowInsetsListener(root, (v, insets) -> {
      Insets bars = insets.getInsets(WindowInsetsCompat.Type.systemBars() | WindowInsetsCompat.Type.displayCutout());
      Insets ime = insets.getInsets(WindowInsetsCompat.Type.ime());
      v.setPadding(bars.left, bars.top, bars.right, Math.max(bars.bottom, ime.bottom));
      return WindowInsetsCompat.CONSUMED;
    });
    getWindow().setStatusBarColor(0xff101e23);
    getWindow().setNavigationBarColor(0xff101e23);
    WindowCompat.getInsetsController(getWindow(), root).setAppearanceLightStatusBars(false);
    WindowCompat.getInsetsController(getWindow(), root).setAppearanceLightNavigationBars(false);
    ViewCompat.requestApplyInsets(root);
  }
}
""")
activity.with_name('BackupPlugin.java').write_text("""package studio.hikki.notes;
import android.app.Activity;
import android.content.Intent;
import androidx.activity.result.ActivityResult;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.ActivityCallback;
import java.io.OutputStream;
import android.util.Base64;
@CapacitorPlugin(name="HikkiBackup")
public class BackupPlugin extends Plugin {
  private java.io.File pending() { return new java.io.File(getContext().getCacheDir(), "pending-backup.zip"); }
  @PluginMethod public void begin(PluginCall call) {
    try (java.io.FileOutputStream out = new java.io.FileOutputStream(pending(), false)) { call.resolve(); }
    catch (Exception e) { call.reject("Falha ao iniciar backup", e); }
  }
  @PluginMethod public void append(PluginCall call) {
    try (java.io.FileOutputStream out = new java.io.FileOutputStream(pending(), true)) {
      out.write(Base64.decode(call.getString("data"), Base64.DEFAULT));
      call.resolve();
    } catch (Exception e) { call.reject("Falha ao preparar backup", e); }
  }
  @PluginMethod public void save(PluginCall call) {
    try (java.util.zip.ZipFile zip = new java.util.zip.ZipFile(pending())) {
      java.util.zip.ZipEntry entry = zip.getEntry("backup.json");
      if (entry == null || entry.getSize() < 1) throw new java.io.IOException("ZIP inválido");
      java.util.zip.CRC32 crc = new java.util.zip.CRC32();
      try (java.io.InputStream in = zip.getInputStream(entry)) {
        byte[] buffer = new byte[65536]; int n;
        while ((n = in.read(buffer)) != -1) crc.update(buffer, 0, n);
      }
      if (crc.getValue() != entry.getCrc()) throw new java.io.IOException("CRC inválido");
    } catch (Exception e) { call.reject("Falha ao validar ZIP", e); return; }
    Intent intent = new Intent(Intent.ACTION_CREATE_DOCUMENT);
    intent.addCategory(Intent.CATEGORY_OPENABLE);
    intent.setType("application/zip");
    intent.putExtra(Intent.EXTRA_TITLE, call.getString("name", "hikki-backup.zip"));
    startActivityForResult(call, intent, "saved");
  }
  private void cleanup(ActivityResult result) {
    try { android.provider.DocumentsContract.deleteDocument(getContext().getContentResolver(), result.getData().getData()); } catch (Exception ignored) {}
    pending().delete();
  }
  @ActivityCallback private void saved(PluginCall call, ActivityResult result) {
    if (call == null) return;
    if (result.getResultCode() != Activity.RESULT_OK || result.getData() == null || result.getData().getData() == null) {
      pending().delete();
      call.reject("Exportação cancelada");
      return;
    }
    try (OutputStream out = getContext().getContentResolver().openOutputStream(result.getData().getData(), "w")) {
      if (out == null) throw new java.io.IOException("Arquivo indisponível");
      java.io.File temp = new java.io.File(getContext().getCacheDir(), "pending-backup.zip");
      if (temp.length() < 22) throw new java.io.IOException("ZIP temporário vazio");
      try (java.io.InputStream in = new java.io.FileInputStream(temp)) {
        byte[] buffer = new byte[65536]; int n;
        while ((n = in.read(buffer)) != -1) out.write(buffer, 0, n);
      }
      out.flush();
    } catch (Exception e) { cleanup(result); call.reject("Não foi possível salvar o backup", e); return; }
    try {
      java.io.File temp = new java.io.File(getContext().getCacheDir(), "pending-backup.zip");
      long count = 0;
      try (java.io.InputStream in = getContext().getContentResolver().openInputStream(result.getData().getData())) {
        if (in == null) throw new java.io.IOException("Não foi possível verificar o arquivo");
        byte[] buffer = new byte[65536]; int n;
        while ((n = in.read(buffer)) != -1) count += n;
      }
      if (count < 22 || count != temp.length()) throw new java.io.IOException("Arquivo incompleto: " + count + " bytes");
      com.getcapacitor.JSObject info = new com.getcapacitor.JSObject();
      info.put("bytes", count);
      temp.delete();
      call.resolve(info);
    } catch (Exception e) { cleanup(result); call.reject("Backup não confirmado", e); }
  }
}
""")
# Use the existing Hikki Notes artwork for the launcher.
from PIL import Image, ImageDraw
source = Image.open('www/icon-512.png').convert('RGBA')
res = Path('android/app/src/main/res')
(res / 'drawable').mkdir(exist_ok=True)
for icon in Path('notification-icons').glob('*.xml'):
    copy2(icon, res / 'drawable' / icon.name)
gradle = Path('android/app/build.gradle')
build = gradle.read_text()
build, codes = re.subn(r'versionCode\s+\d+', 'versionCode 65', build, count=1)
build, names = re.subn(r'versionName\s+"[^"]+"', 'versionName "2.0.0-rc.2"', build, count=1)
if codes != 1 or names != 1:
    raise RuntimeError('Version fields missing from the Capacitor template')
gradle.write_text(build)
for folder in res.glob('mipmap-*'):
    for name in ('ic_launcher.png','ic_launcher_round.png','ic_launcher_foreground.png'):
        target = folder / name
        if target.exists():
            size = Image.open(target).size
            icon = source.resize(size, Image.Resampling.LANCZOS)
            if 'foreground' in name:
                icon = Image.new('RGBA', size)
                scaled = source.resize(tuple(round(n * .68) for n in size), Image.Resampling.LANCZOS)
                icon.paste(scaled, tuple((n-m)//2 for n,m in zip(size,scaled.size)))
            if name == 'ic_launcher_round.png':
                mask = Image.new('L', size)
                ImageDraw.Draw(mask).ellipse((0, 0, size[0] - 1, size[1] - 1), fill=255)
                icon.putalpha(mask)
            icon.save(target)
(res / 'values' / 'hikki_icon.xml').write_text('<resources><color name="hikki_icon_background">#28563D</color></resources>')
# LocalNotifications resolves these drawables by name at runtime.
(res / 'raw').mkdir(exist_ok=True)
(res / 'raw' / 'hikki_notification_icons.xml').write_text(
    '<resources xmlns:tools="http://schemas.android.com/tools" '
    'tools:keep="@drawable/ic_stat_general,@drawable/ic_stat_reminder,@drawable/ic_stat_study,'
    '@drawable/ic_stat_diary,@drawable/ic_stat_sports" />'
)
for target in res.glob('mipmap-anydpi*/ic_launcher*.xml'):
    t = target.read_text()
    t = re.sub(r'android:drawable="@[^"]*ic_launcher_background"', 'android:drawable="@color/hikki_icon_background"', t)
    t = t.replace('</adaptive-icon>', '    <monochrome android:drawable="@drawable/ic_stat_general" />\n</adaptive-icon>')
    target.write_text(t)

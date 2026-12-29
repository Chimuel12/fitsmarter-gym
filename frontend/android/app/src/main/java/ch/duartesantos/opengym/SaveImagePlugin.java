package ch.duartesantos.opengym;

import android.content.ClipData;
import android.content.ComponentName;
import android.content.ContentResolver;
import android.content.ContentValues;
import android.content.Intent;
import android.net.Uri;
import android.os.Build;
import android.os.Environment;
import android.provider.MediaStore;
import androidx.core.content.FileProvider;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.File;
import java.io.FileInputStream;
import java.io.InputStream;
import java.io.OutputStream;

/**
 * Saves a picture the app drew (the share card after a workout, a progress comparison) into the
 * gallery, under Pictures/openGym. MediaStore needs no permission for the app's own new files on
 * Android 10 and later; older phones answer "unsupported" and the page offers the share sheet.
 *
 *   const SaveImage = registerPlugin('SaveImage')
 *   await SaveImage.save({ path: 'file:///…/cache/opengym-workout.png' })   // { saved: true }
 */
@CapacitorPlugin(name = "SaveImage")
public class SaveImagePlugin extends Plugin {

    private static final String[] WHATSAPP = { "com.whatsapp", "com.whatsapp.w4b" };

    /**
     * FitSmarter: hands a picture from the app's cache to one app: target "instagram" (its story
     * screen, else the choices Instagram offers), "whatsapp" (where the user picks the chat and
     * sends it) or "x" (a post to edit and send), these two with `text`. { opened: false } when that app is not installed; nothing is sent from here.
     */
    @PluginMethod
    public void shareTo(PluginCall call) {
        String path = call.getString("path"), target = call.getString("target", ""), text = call.getString("text", "");
        if (path == null || !path.startsWith("file://")) { call.reject("path must be a file URL"); return; }
        File file = new File(Uri.parse(path).getPath());
        if (!file.isFile()) { call.reject("No such file"); return; }
        JSObject ret = new JSObject();
        try {
            Uri uri = FileProvider.getUriForFile(getContext(), getContext().getPackageName() + ".fileprovider", file);
            boolean ok = false;
            if ("instagram".equals(target)) {
                Intent story = send(uri, "").setComponent(new ComponentName("com.instagram.android", "com.instagram.share.handleractivity.StoryShareHandlerActivity"));
                ok = open(story) || open(send(uri, "").setPackage("com.instagram.android"));
            } else if ("whatsapp".equals(target)) {
                for (String p : WHATSAPP) if (open(send(uri, text).setPackage(p))) { ok = true; break; }
            } else if ("x".equals(target)) {
                ok = open(send(uri, text).setPackage("com.twitter.android"));
            }
            ret.put("opened", ok);
            call.resolve(ret);
        } catch (Exception e) { call.reject("Could not share", e); }
    }

    private Intent send(Uri uri, String text) {
        Intent i = new Intent(Intent.ACTION_SEND).setType("image/png").putExtra(Intent.EXTRA_STREAM, uri)
            .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_ACTIVITY_NEW_TASK);
        i.setClipData(ClipData.newRawUri("", uri));
        if (text != null && !text.isEmpty()) i.putExtra(Intent.EXTRA_TEXT, text);
        return i;
    }

    private boolean open(Intent i) {
        try { getContext().startActivity(i); return true; } catch (Exception e) { return false; }
    }

    @PluginMethod
    public void save(PluginCall call) {
        String path = call.getString("path");
        if (path == null || !path.startsWith("file://")) { call.reject("path must be a file URL"); return; }
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.Q) { call.reject("Needs Android 10", "unsupported"); return; }
        File file = new File(Uri.parse(path).getPath());
        if (!file.isFile()) { call.reject("No such file"); return; }
        String name = file.getName();
        String mime = name.endsWith(".jpg") || name.endsWith(".jpeg") ? "image/jpeg" : "image/png";
        ContentResolver resolver = getContext().getContentResolver();
        ContentValues values = new ContentValues();
        values.put(MediaStore.Images.Media.DISPLAY_NAME, name);
        values.put(MediaStore.Images.Media.MIME_TYPE, mime);
        values.put(MediaStore.Images.Media.RELATIVE_PATH, Environment.DIRECTORY_PICTURES + "/FitSmarter");
        values.put(MediaStore.Images.Media.IS_PENDING, 1);
        Uri item = resolver.insert(MediaStore.Images.Media.getContentUri(MediaStore.VOLUME_EXTERNAL_PRIMARY), values);
        if (item == null) { call.reject("Could not save"); return; }
        try (InputStream in = new FileInputStream(file); OutputStream out = resolver.openOutputStream(item)) {
            if (out == null) throw new java.io.IOException("no output stream");
            byte[] buf = new byte[64 * 1024];
            for (int n; (n = in.read(buf)) > 0; ) out.write(buf, 0, n);
        } catch (Exception e) {
            resolver.delete(item, null, null);
            call.reject("Could not save", e);
            return;
        }
        values.clear();
        values.put(MediaStore.Images.Media.IS_PENDING, 0);
        resolver.update(item, values, null, null);
        JSObject ret = new JSObject();
        ret.put("saved", true);
        call.resolve(ret);
    }
}

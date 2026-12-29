package com.shiye.reader.neutts;

import android.content.res.AssetManager;
import android.os.SystemClock;
import android.util.Base64;
import android.util.Log;

import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

// Capacitor plugin "NeuTts": NeuTTS Mini 1 neural TTS running natively on the phone (libneutts.so + libneuttsjni.so).
//   prepare()                              copy assets/neutts to filesDir once, load the model
//   synthesize({ text, voice, language?, seed? }) -> { pcm (base64, 16-bit LE mono 24 kHz), sampleRate, seconds, ms, loadMs, cutShort }
//   status()                               -> { loaded, telemetry, version, voices }
//   release()                              free the model and voices
// The model files, voices and text front-end data ship as assets/neutts/ (see app/native/README.md).
// Telemetry is off: the library is built with NEUTTS_TELEMETRY_DEFAULT=-1 and the JNI wrapper passes telemetry = 0.
@CapacitorPlugin(name = "NeuTts")
public class NeuTtsPlugin extends Plugin {
    private static final String TAG = "NeuTts";
    private static final String ASSET_ROOT = "neutts";
    private static final String MARKER = ".ready";
    private static final String MARKER_VALUE = "v1";
    private static final int SAMPLE_RATE = 24000;

    // id -> {language, transcript}; mirrors neutts/voices/voices.json. The transcript is the exact text of the clip the
    // .mtv voice was made from (Chinese characters are written as Java unicode escapes so the source compiles under
    // any javac encoding).
    private static final Map<String, String[]> VOICES = new LinkedHashMap<>();

    static {
        VOICES.put("amelia", new String[] {"en", "It is part of the National Underground Railroad Network"});
        VOICES.put("oscar", new String[] {"en", "Bitcoin mining can be done with graphics cards"});
        VOICES.put("wei", new String[] {"zh", "\u539f\u5b50\u5982\u6b64\u5fae\u5c0f,\u4ee5\u81f3\u4e8e\u8fd9\u53e5\u8bdd\u672b\u5c3e\u7684\u53e5\u53f7\u5904\u53ef\u4ee5"});
        VOICES.put("mei", new String[] {"zh", "\u8584\u5899\u4e0d\u53ef\u80fd\u957f\u65f6\u95f4\u62b5\u6297\u5f97\u4f4f\u4e00\u6b21\u575a\u51b3\u7684"});
        VOICES.put("hao", new String[] {"zh", "\u571f\u8033\u5176\u4e09\u9762\u73af\u6d77\uff1a\u897f\u9762\u662f\u7231\u7434\u6d77\uff0c\u5317\u9762\u662f\u9ed1\u6d77"});
    }

    // One thread for everything native: calls on one model must run one at a time, and the plugin stays responsive.
    private final ExecutorService exec = Executors.newSingleThreadExecutor();
    private final Map<String, Long> voiceHandles = new LinkedHashMap<>();
    private volatile long model = 0;
    private volatile String version = "";

    /* ---------- assets ---------- */

    private File ensureAssets() throws IOException {
        File dir = new File(getContext().getFilesDir(), ASSET_ROOT);
        File marker = new File(dir, MARKER);
        if (marker.isFile() && MARKER_VALUE.equals(readSmall(marker)) && allPresent(dir)) return dir;
        deleteTree(dir);
        if (!dir.mkdirs()) throw new IOException("cannot create " + dir);
        copyAsset(ASSET_ROOT, dir);
        try (FileOutputStream out = new FileOutputStream(marker)) {
            out.write(MARKER_VALUE.getBytes(StandardCharsets.UTF_8));
        }
        if (!allPresent(dir)) throw new IOException("neutts assets incomplete after copy");
        return dir;
    }

    private boolean allPresent(File dir) {
        if (!new File(dir, "neutts-backbone-q8_0.gguf").isFile()) return false;
        if (!new File(dir, "neutts-decoder-q8_0.gguf").isFile()) return false;
        if (!new File(dir, "neutts-data").isDirectory()) return false;
        for (String id : VOICES.keySet()) {
            if (!new File(new File(dir, "voices"), id + ".mtv").isFile()) return false;
        }
        return true;
    }

    private static String readSmall(File f) {
        try (InputStream in = new java.io.FileInputStream(f)) {
            byte[] buf = new byte[32];
            int n = in.read(buf);
            return n <= 0 ? "" : new String(buf, 0, n, StandardCharsets.UTF_8).trim();
        } catch (IOException e) {
            return "";
        }
    }

    private void copyAsset(String path, File out) throws IOException {
        AssetManager am = getContext().getAssets();
        String[] children = am.list(path);
        if (children != null && children.length > 0) {
            if (!out.isDirectory() && !out.mkdirs()) throw new IOException("cannot create " + out);
            for (String c : children) copyAsset(path + "/" + c, new File(out, c));
            return;
        }
        File parent = out.getParentFile();
        if (parent != null && !parent.isDirectory() && !parent.mkdirs()) throw new IOException("cannot create " + parent);
        try (InputStream in = am.open(path); OutputStream os = new FileOutputStream(out)) {
            byte[] buf = new byte[1 << 16];
            int r;
            while ((r = in.read(buf)) > 0) os.write(buf, 0, r);
        }
    }

    private static void deleteTree(File f) {
        if (!f.exists()) return;
        File[] kids = f.listFiles();
        if (kids != null) {
            for (File k : kids) deleteTree(k);
        }
        //noinspection ResultOfMethodCallIgnored
        f.delete();
    }

    /* ---------- model + voices (call on exec only) ---------- */

    private long openModel() throws IOException {
        if (model != 0) return model;
        File dir = ensureAssets();
        version = NeuTtsNative.nativeVersion();
        long m = NeuTtsNative.nativeOpen(
                new File(dir, "neutts-data").getAbsolutePath(),
                new File(dir, "neutts-backbone-q8_0.gguf").getAbsolutePath(),
                new File(dir, "neutts-decoder-q8_0.gguf").getAbsolutePath(),
                0); // 0: the library picks a good thread count for this device
        if (m == 0) throw new IOException("neutts_model_open failed");
        model = m;
        return m;
    }

    private long openVoice(String id) throws IOException {
        Long open = voiceHandles.get(id);
        if (open != null) return open;
        String[] meta = VOICES.get(id);
        if (meta == null) throw new IllegalArgumentException("unknown NeuTTS voice: " + id);
        long m = openModel();
        File dir = ensureAssets();
        long v = NeuTtsNative.nativeOpenVoice(m, new File(new File(dir, "voices"), id + ".mtv").getAbsolutePath(), meta[1], meta[0]);
        if (v == 0) throw new IOException("neutts_voice_open failed for " + id);
        voiceHandles.put(id, v);
        return v;
    }

    private void closeAll() {
        for (Long v : voiceHandles.values()) {
            try {
                NeuTtsNative.nativeCloseVoice(v);
            } catch (Throwable t) {
                Log.w(TAG, "close voice", t);
            }
        }
        voiceHandles.clear();
        if (model != 0) {
            try {
                NeuTtsNative.nativeClose(model);
            } catch (Throwable t) {
                Log.w(TAG, "close model", t);
            }
            model = 0;
        }
    }

    private static void fail(PluginCall call, Throwable t) {
        String msg = t.getMessage() == null ? t.toString() : t.getMessage();
        call.reject(msg, t instanceof Exception ? (Exception) t : new RuntimeException(t));
    }

    /* ---------- plugin methods ---------- */

    @PluginMethod
    public void prepare(PluginCall call) {
        exec.execute(() -> {
            try {
                long t0 = SystemClock.elapsedRealtime();
                ensureAssets();
                long copyMs = SystemClock.elapsedRealtime() - t0;
                long t1 = SystemClock.elapsedRealtime();
                openModel();
                JSObject ret = new JSObject();
                ret.put("ready", true);
                ret.put("version", version);
                ret.put("voices", new JSArray(VOICES.keySet()));
                ret.put("sampleRate", SAMPLE_RATE);
                ret.put("telemetry", NeuTtsNative.nativeTelemetryEnabled() != 0);
                ret.put("copyMs", copyMs);
                ret.put("loadMs", SystemClock.elapsedRealtime() - t1);
                call.resolve(ret);
            } catch (Throwable t) {
                Log.e(TAG, "prepare failed", t);
                fail(call, t);
            }
        });
    }

    @PluginMethod
    public void synthesize(PluginCall call) {
        final String text = call.getString("text", "");
        final String voiceId = call.getString("voice", "amelia");
        final String langArg = call.getString("language", null);
        final Long seedArg = call.getLong("seed");
        final long seed = seedArg == null ? 0L : seedArg;
        exec.execute(() -> {
            try {
                if (text == null || text.trim().isEmpty()) {
                    call.reject("text is empty");
                    return;
                }
                String[] meta = VOICES.get(voiceId);
                if (meta == null) {
                    call.reject("unknown NeuTTS voice: " + voiceId);
                    return;
                }
                long t0 = SystemClock.elapsedRealtime();
                long m = openModel();
                long v = openVoice(voiceId);
                long t1 = SystemClock.elapsedRealtime();
                String language = (langArg == null || langArg.isEmpty()) ? meta[0] : langArg;
                byte[] pcm = NeuTtsNative.nativeSynth(m, v, text.trim(), language, seed);
                long ms = SystemClock.elapsedRealtime() - t1;
                int cut = NeuTtsNative.nativeCutShort();
                JSObject ret = new JSObject();
                ret.put("pcm", Base64.encodeToString(pcm, Base64.NO_WRAP));
                ret.put("sampleRate", SAMPLE_RATE);
                ret.put("seconds", pcm.length / 2.0 / SAMPLE_RATE);
                ret.put("ms", ms);
                ret.put("loadMs", t1 - t0);
                ret.put("cutShort", cut != 0);
                ret.put("version", version);
                call.resolve(ret);
            } catch (Throwable t) {
                Log.e(TAG, "synthesize failed", t);
                fail(call, t);
            }
        });
    }

    @PluginMethod
    public void status(PluginCall call) {
        JSObject ret = new JSObject();
        ret.put("loaded", model != 0);
        ret.put("voices", new JSArray(VOICES.keySet()));
        ret.put("sampleRate", SAMPLE_RATE);
        try {
            ret.put("telemetry", NeuTtsNative.nativeTelemetryEnabled() != 0);
            ret.put("version", version.isEmpty() ? NeuTtsNative.nativeVersion() : version);
            ret.put("supported", true);
        } catch (Throwable t) {
            // Native libraries missing (a build without jniLibs/arm64-v8a): the voices are not offered.
            ret.put("telemetry", false);
            ret.put("version", "");
            ret.put("supported", false);
            ret.put("error", String.valueOf(t.getMessage() != null ? t.getMessage() : t));
        }
        call.resolve(ret);
    }

    @PluginMethod
    public void release(PluginCall call) {
        exec.execute(() -> {
            closeAll();
            JSObject ret = new JSObject();
            ret.put("loaded", false);
            call.resolve(ret);
        });
    }

    @Override
    protected void handleOnDestroy() {
        exec.execute(this::closeAll);
        exec.shutdown();
        super.handleOnDestroy();
    }
}

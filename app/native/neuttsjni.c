// neuttsjni.c - small JNI bridge between com.shiye.reader.neutts.NeuTtsNative and the NeuTTS Mini 1 C API
// (runtime/include/neutts.h, built by runtime/scripts/build_android.sh into libneutts.so).
//
//   nativeOpen(dataDir, backbone, decoder, threads)        -> model handle (0 on error, exception thrown)
//   nativeOpenVoice(model, voicePath, transcript, lang)   -> voice handle
//   nativeSynth(model, voice, text, lang, seed)           -> 16-bit LE mono PCM bytes at 24000 Hz
//   nativeCutShort()                                       -> 1 if the last nativeSynth() hit the 30 s limit
//
// Strings cross the boundary as standard UTF-8 (Java's modified UTF-8 would break emoji / supplementary characters).
// Build (inside the GitHub Actions workflow, NDK r28+):
//   aarch64-linux-android24-clang -shared -fPIC -O2 -I runtime/include neuttsjni.c \
//       -L runtime/dist/android/libs/arm64-v8a -lneutts -Wl,-soname,libneuttsjni.so -o libneuttsjni.so
#include <jni.h>
#include <stdint.h>
#include <stdlib.h>
#include <string.h>

#include "neutts.h"

#define JNI_FN(name) Java_com_shiye_reader_neutts_NeuTtsNative_##name

static void throw_illegal_state(JNIEnv *env, const char *msg) {
    if ((*env)->ExceptionCheck(env)) return;
    jclass cls = (*env)->FindClass(env, "java/lang/IllegalStateException");
    if (cls) (*env)->ThrowNew(env, cls, (msg && *msg) ? msg : "neutts: unknown error");
}

// Java String (UTF-16) -> malloc'd standard UTF-8. Unlike GetStringUTFChars this encodes surrogate pairs as 4 bytes.
static char *to_utf8(JNIEnv *env, jstring s) {
    if (!s) return NULL;
    jsize n = (*env)->GetStringLength(env, s);
    const jchar *u = (*env)->GetStringChars(env, s, NULL);
    if (!u) return NULL;
    char *out = (char *)malloc((size_t)n * 3 + 1);
    if (!out) {
        (*env)->ReleaseStringChars(env, s, u);
        return NULL;
    }
    size_t k = 0;
    for (jsize i = 0; i < n; i++) {
        uint32_t c = u[i];
        if (c >= 0xD800 && c <= 0xDBFF && i + 1 < n && u[i + 1] >= 0xDC00 && u[i + 1] <= 0xDFFF) {
            c = 0x10000u + ((c - 0xD800u) << 10) + (u[++i] - 0xDC00u);
        }
        if (c < 0x80) {
            out[k++] = (char)c;
        } else if (c < 0x800) {
            out[k++] = (char)(0xC0 | (c >> 6));
            out[k++] = (char)(0x80 | (c & 0x3F));
        } else if (c < 0x10000) {
            out[k++] = (char)(0xE0 | (c >> 12));
            out[k++] = (char)(0x80 | ((c >> 6) & 0x3F));
            out[k++] = (char)(0x80 | (c & 0x3F));
        } else {
            out[k++] = (char)(0xF0 | (c >> 18));
            out[k++] = (char)(0x80 | ((c >> 12) & 0x3F));
            out[k++] = (char)(0x80 | ((c >> 6) & 0x3F));
            out[k++] = (char)(0x80 | (c & 0x3F));
        }
    }
    out[k] = '\0';
    (*env)->ReleaseStringChars(env, s, u);
    return out;
}

static __thread int g_cut_short = 0;

JNIEXPORT jstring JNICALL JNI_FN(nativeVersion)(JNIEnv *env, jclass cls) {
    (void)cls;
    return (*env)->NewStringUTF(env, neutts_version());
}

JNIEXPORT jint JNICALL JNI_FN(nativeTelemetryEnabled)(JNIEnv *env, jclass cls) {
    (void)env;
    (void)cls;
    return (jint)neutts_telemetry_enabled();
}

JNIEXPORT jlong JNICALL JNI_FN(nativeOpen)(JNIEnv *env, jclass cls, jstring jdata, jstring jbackbone,
                                           jstring jdecoder, jint threads) {
    (void)cls;
    char *data = to_utf8(env, jdata);
    char *backbone = to_utf8(env, jbackbone);
    char *decoder = to_utf8(env, jdecoder);
    neutts_model *model = NULL;
    neutts_status st = NEUTTS_OK;
    int oom = 0;
    if (data && backbone && decoder) {
        neutts_options opt = neutts_options_default();
        opt.data_dir = data;
        opt.n_threads = threads;
        opt.telemetry = 0; // never report usage
        st = neutts_model_open(backbone, decoder, &opt, &model);
    } else {
        oom = 1;
    }
    free(data);
    free(backbone);
    free(decoder);
    if (st != NEUTTS_OK || !model) {
        throw_illegal_state(env, oom ? "out of memory" : neutts_last_error());
        return 0;
    }
    return (jlong)(intptr_t)model;
}

JNIEXPORT void JNICALL JNI_FN(nativeClose)(JNIEnv *env, jclass cls, jlong handle) {
    (void)env;
    (void)cls;
    if (handle) neutts_model_close((neutts_model *)(intptr_t)handle);
}

JNIEXPORT jlong JNICALL JNI_FN(nativeOpenVoice)(JNIEnv *env, jclass cls, jlong model, jstring jpath,
                                                jstring jtranscript, jstring jlang) {
    (void)cls;
    char *path = to_utf8(env, jpath);
    char *transcript = to_utf8(env, jtranscript);
    char *lang = to_utf8(env, jlang);
    neutts_voice *voice = NULL;
    neutts_status st = NEUTTS_ERR_OUT_OF_MEMORY;
    if (model && path && transcript && lang) {
        st = neutts_voice_open((neutts_model *)(intptr_t)model, path, transcript, lang, &voice);
    }
    free(path);
    free(transcript);
    free(lang);
    if (st != NEUTTS_OK || !voice) {
        throw_illegal_state(env, neutts_last_error());
        return 0;
    }
    return (jlong)(intptr_t)voice;
}

JNIEXPORT void JNICALL JNI_FN(nativeCloseVoice)(JNIEnv *env, jclass cls, jlong voice) {
    (void)env;
    (void)cls;
    if (voice) neutts_voice_close((neutts_voice *)(intptr_t)voice);
}

JNIEXPORT jint JNICALL JNI_FN(nativeSupportsLanguage)(JNIEnv *env, jclass cls, jlong model, jstring jlang) {
    (void)cls;
    char *lang = to_utf8(env, jlang);
    jint ok = 0;
    if (lang && model) ok = neutts_supports_language((const neutts_model *)(intptr_t)model, lang);
    free(lang);
    return ok;
}

JNIEXPORT jint JNICALL JNI_FN(nativeCutShort)(JNIEnv *env, jclass cls) {
    (void)env;
    (void)cls;
    return (jint)g_cut_short;
}

JNIEXPORT jbyteArray JNICALL JNI_FN(nativeSynth)(JNIEnv *env, jclass cls, jlong model, jlong voice, jstring jtext,
                                                 jstring jlang, jlong seed) {
    (void)cls;
    if (!model || !voice) {
        throw_illegal_state(env, "model or voice is not open");
        return NULL;
    }
    char *text = to_utf8(env, jtext);
    char *lang = to_utf8(env, jlang);
    if (!text || !lang) {
        free(text);
        free(lang);
        throw_illegal_state(env, "out of memory");
        return NULL;
    }
    neutts_audio *audio = NULL;
    g_cut_short = 0;
    neutts_status st = neutts_synthesize((neutts_model *)(intptr_t)model, (const neutts_voice *)(intptr_t)voice, text,
                                         lang, (uint64_t)seed, &audio);
    free(text);
    free(lang);
    if (st != NEUTTS_OK || !audio) {
        throw_illegal_state(env, neutts_last_error());
        return NULL;
    }
    size_t n = 0;
    const float *pcm = neutts_audio_samples(audio, &n); // 24 kHz mono float in [-1, 1]
    g_cut_short = neutts_audio_cut_short(audio);
    if (!pcm || n == 0) {
        neutts_audio_free(audio);
        throw_illegal_state(env, "neutts produced no audio");
        return NULL;
    }
    jbyteArray out = (*env)->NewByteArray(env, (jsize)(n * 2));
    if (!out) { // OutOfMemoryError is pending
        neutts_audio_free(audio);
        return NULL;
    }
    enum { CHUNK = 8192 };
    int16_t tmp[CHUNK];
    size_t off = 0;
    while (off < n) {
        size_t m = (n - off) < CHUNK ? (n - off) : CHUNK;
        for (size_t i = 0; i < m; i++) {
            float v = pcm[off + i];
            if (v > 1.0f) v = 1.0f;
            else if (v < -1.0f) v = -1.0f;
            tmp[i] = (int16_t)(v * 32767.0f);
        }
        (*env)->SetByteArrayRegion(env, out, (jsize)(off * 2), (jsize)(m * 2), (const jbyte *)tmp);
        if ((*env)->ExceptionCheck(env)) {
            (*env)->DeleteLocalRef(env, out);
            neutts_audio_free(audio);
            return NULL;
        }
        off += m;
    }
    neutts_audio_free(audio);
    return out;
}

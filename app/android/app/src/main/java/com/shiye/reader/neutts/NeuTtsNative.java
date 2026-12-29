package com.shiye.reader.neutts;

// JNI bindings for libneutts.so (NeuTTS Mini 1 on-device TTS, runtime/include/neutts.h).
// The wrapper C code lives in app/native/neuttsjni.c; both .so files are packaged in jniLibs/arm64-v8a.
final class NeuTtsNative {
    static {
        System.loadLibrary("neutts");
        System.loadLibrary("neuttsjni");
    }

    private NeuTtsNative() {}

    // Both return 0 / throw IllegalStateException (with neutts_last_error()) on failure.
    static native String nativeVersion();

    static native int nativeTelemetryEnabled();

    static native long nativeOpen(String dataDir, String backbone, String decoder, int threads);

    static native void nativeClose(long model);

    static native long nativeOpenVoice(long model, String voicePath, String transcript, String language);

    static native void nativeCloseVoice(long voice);

    static native int nativeSupportsLanguage(long model, String language);

    // 16-bit little-endian mono PCM at 24000 Hz. Throws IllegalStateException on failure.
    static native byte[] nativeSynth(long model, long voice, String text, String language, long seed);

    // 1 if the last nativeSynth() on this thread stopped at the 30 s limit before the end of the text.
    static native int nativeCutShort();
}

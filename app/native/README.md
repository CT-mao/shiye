# NeuTTS Mini 1 on Android (native TTS)

Optional neural TTS voice set for the 拾页 Android app: [NeuTTS Mini 1](https://huggingface.co/neuphonic/neutts-mini-1)
(`neuphonic/neutts` runtime, C API `runtime/include/neutts.h`) running on the phone's CPU through `libneutts.so`.

| Piece | Where | Notes |
| --- | --- | --- |
| `libneutts.so`, `neutts-data/` | `app/android/app/src/main/assets/neutts/` + `jniLibs/arm64-v8a/` | Built by GitHub Actions (`CT-mao/shiye-neutts-android`, workflow `.github/workflows/android.yml`) with NDK 29; `NEUTTS_TELEMETRY_DEFAULT=-1` |
| `libneuttsjni.so` | `app/android/app/src/main/jniLibs/arm64-v8a/` | JNI wrapper `neuttsjni.c` (this folder), compiled in the same workflow |
| `neutts-backbone-q8_0.gguf` (54,083,840 B), `neutts-decoder-q8_0.gguf` (24,452,704 B) | `app/android/app/src/main/assets/neutts/` | q8_0, 24 kHz; copied from the Hugging Face download |
| `voices/{amelia,oscar,wei,mei,hao}.mtv` | `app/android/app/src/main/assets/neutts/voices/` | Stock voices from the `neutts` Python package (`voices/voices.json` has the transcripts) |
| `neutts-data/` | `app/android/app/src/main/assets/neutts/neutts-data/` | Text front-end data (ICU normaliser tables, word lists, Chinese pronunciation table) |
| `LICENSE`, `THIRD_PARTY_NOTICES.md`, `licenses/` | `app/android/app/src/main/assets/neutts/` | NeuTTS Open License 1.1 + bundled third-party notices |

The voice encoder (`neutts-voice-encoder-q8_0.gguf`) is not shipped: only voice cloning needs it.

## Runtime

- `NeuTtsNative.java` – JNI bindings (`nativeOpen`, `nativeOpenVoice`, `nativeSynth`, ...).
- `NeuTtsPlugin.java` – Capacitor plugin `NeuTts`:
  - `prepare()` copies `assets/neutts` to `filesDir/neutts` once (marker `.ready`) and loads the model.
  - `synthesize({ text, voice, language?, seed? })` returns `{ pcm (base64 16-bit LE mono 24 kHz), sampleRate, seconds, ms, loadMs, cutShort }`.
  - `status()` / `release()`.
  - Registered in `MainActivity.onCreate` before `super.onCreate`.
  - One background thread runs every native call (calls on one model must not overlap).
- `app/src/core/tts.js` adds five voices when the platform is native Android: `neu-amelia`, `neu-oscar` (English),
  `neu-wei`, `neu-mei`, `neu-hao` (Mandarin). `synthesize()` routes them to the plugin and wraps the PCM in a WAV header.
  The ten bundled mesm-tts voices stay available and unchanged (`heart` remains the default).
- Privacy: telemetry is off in the build (`NEUTTS_TELEMETRY_DEFAULT=-1`), the wrapper passes `telemetry = 0`, and no
  Hugging Face token is involved at runtime (models are bundled assets).

## Limits

- One call speaks at most 30 s; the library truncates longer text (`cutShort: true`). The reader sends one sentence /
  line at a time, so this is not hit in normal use.
- NeuTTS has no speed parameter; `speed` is ignored for these voices.
- `arm64-v8a` only (Pixel 8 and every current phone).
- The library targets Android API 24+ (`minSdkVersion` of the app is 26).

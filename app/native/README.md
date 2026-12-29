# NeuTTS Mini 1 on Android and iOS (native TTS)

Optional neural TTS voice set for the 拾页 app on the phone: [NeuTTS Mini 1](https://huggingface.co/neuphonic/neutts-mini-1)
(`neuphonic/neutts` runtime, C API `runtime/include/neutts.h`) running on the phone's CPU. Android and iOS both offer the
same five voices (`neu-amelia`, `neu-oscar` English; `neu-wei`, `neu-mei`, `neu-hao` Mandarin) next to the ten built-in
web-engine voices; `heart` stays the default. Everything is bundled: nothing is downloaded at runtime.

| Piece | Where | Notes |
| --- | --- | --- |
| `libneutts.so` (10.4 MB) | Android: `app/android/app/src/main/jniLibs/arm64-v8a/` | Built by GitHub Actions (`CT-mao/shiye-neutts-android`, workflow `.github/workflows/android.yml`, run 52444003834) with NDK 29; `NEUTTS_TELEMETRY_DEFAULT=-1` |
| `libneuttsjni.so` (15 KB) | Android: the same folder | JNI wrapper `neuttsjni.c` (this folder), compiled in the same workflow |
| `NeuTTS.xcframework` (slice `ios-arm64`) | iOS: `app/ios/App/NeuTTS/` — CI checkout only, not in git | Built by the same private repository's workflow `.github/workflows/apple.yml` (macOS runner, `runtime/scripts/build_apple.sh --slices ios`, iOS 16+, `NEUTTS_TELEMETRY_DEFAULT=-1`) and published in its release `ios-assets`; `neutts-data/` (text front-end data), `LICENSE`, `THIRD_PARTY_NOTICES.md` and `licenses/` are inside the framework bundle |
| `neutts-backbone-q8_0.gguf` (54,083,840 B), `neutts-decoder-q8_0.gguf` (24,452,704 B) | Android: `app/android/app/src/main/assets/neutts/`; iOS: `app/ios/App/App/neutts/` (CI checkout only) | q8_0, 24 kHz; copied from the Hugging Face download |
| `voices/{amelia,oscar,wei,mei,hao}.mtv` | The same folders | Stock voices from the `neutts` Python package (`voices/voices.json` has the transcripts; both plugins carry them) |
| `neutts-data/` (14.4 MB, incl. `zh_g2p.bin`) | Android: `assets/neutts/neutts-data/`; iOS: `NeuTTS.framework/neutts-data/` | Text front-end data (ICU normaliser tables, word lists, Chinese pronunciation table), from the workflow artifacts |
| `LICENSE`, `THIRD_PARTY_NOTICES.md`, `licenses/` | Android: `assets/neutts/`; iOS: inside `NeuTTS.framework/` | NeuTTS Open License 1.1 + bundled third-party notices |

The voice encoder (`neutts-voice-encoder-q8_0.gguf`) is not shipped: only voice cloning needs it. The Neural Engine Core ML
models are not shipped either: on iOS the framework runs on the CPU (its CPU code is built three times — baseline, A11+,
A13+ — and the newest tier the chip supports is picked at run time).

## Runtime

- Android: `NeuTtsNative.java` — JNI bindings (`nativeOpen`, `nativeOpenVoice`, `nativeSynth`, ...).
- iOS: `NeuTtsPlugin.swift` (`app/ios/App/App/`) — the same plugin in Swift, calling `neutts.h` directly; registered in
  `CapacitorView.swift` (`ShiyeViewController.capacitorDidLoad`). The file is wrapped in `#if canImport(NeuTTS)`: a build
  without the framework (a local macOS build without the CI assets) compiles no plugin, its `status()` call fails, and the
  Neu voices are not offered.
- Capacitor plugin `NeuTts` (both platforms):
  - `prepare()` loads the model.
  - `synthesize({ text, voice, language?, seed? })` returns `{ pcm (base64 16-bit LE mono 24 kHz), sampleRate, seconds, ms, loadMs, cutShort }`.
  - `status()` / `release()`. `status()` also returns `supported`: `false` (with `error`) when the native libraries are
    not packaged (an Android build without `jniLibs/arm64-v8a`); `initTts()` in `tts.js` probes it once and then does not
    offer the Neu voices at all.
  - Android copies `assets/neutts` to `filesDir/neutts` once (marker `.ready`), then loads the model from there; iOS reads
    the model files in place from the app bundle (`App.app/neutts/`, `App.app/Frameworks/NeuTTS.framework/neutts-data`).
  - Android registers the plugin in `MainActivity.onCreate`; iOS in `ShiyeViewController.capacitorDidLoad()`.
  - One background thread / serial queue runs every native call (calls on one model must not overlap).
- `app/src/core/tts.js` adds the five voices when the platform is native Android or iOS and the plugin reports `supported`:
  `neu-amelia`, `neu-oscar` (English), `neu-wei`, `neu-mei`, `neu-hao` (Mandarin). `synthesize()` routes them to the
  plugin and wraps the PCM in a WAV header.
  The ten bundled mesm-tts voices stay available and unchanged (`heart` remains the default).
- Privacy: telemetry is off in both builds (`NEUTTS_TELEMETRY_DEFAULT=-1`), the wrappers pass `telemetry = 0`, and no
  Hugging Face token is involved at runtime (models are bundled assets).

## Measured on a Pixel 8 (Android 14, arm64-v8a)

`node test-device.mjs` (all 58 checks pass):

| Call | Text | Audio | First call | Later calls |
| --- | --- | --- | --- | --- |
| `neu-amelia` (English) | "Hello there. This is the app reading English aloud." | 3.16 s | load 717 ms (first run after install; 256 ms once the files are on disk), synth 260 ms | synth only |
| `neu-wei` (Mandarin) | "你好，这是一段在手机上合成的中文测试。" | 3.10 s | — | synth 314 ms, model already loaded |

On the first call the Android plugin also copies `assets/neutts` (89 MB) to `filesDir/neutts` once (marker `.ready` = `v1`),
before loading, so its wall time is larger than the numbers above. With the debug APK at about 150 MB (NeuTTS assets
89 MB), `adb install -r` took about 26 s.

## iOS build (CI)

The model files and the framework do not live in the public repository, so the framework is built in the private
repository `CT-mao/shiye-neutts-android`, and the public workflow `iOS unsigned IPA` (`.github/workflows/ios-ipa.yml`)
fetches both from its release `ios-assets`:

1. `CT-mao/shiye-neutts-android` → Actions → **build-apple-xcframework** → Run workflow. It builds `NeuTTS.xcframework`
   (ios slice) and uploads `NeuTTS.xcframework.zip` to the release `ios-assets` of that repository. The release also holds
   `neutts-ios-assets.zip` (the two GGUF files, `config.json`, `voices/*.mtv`, `voices/voices.json`).
2. The public repository needs the secret `NEUTTS_TOKEN`: a token that can read the private repository (`Contents: read`).
   The workflow stops with a clear message when it is missing.
3. Run the public **iOS unsigned IPA** workflow and download `shiye-unsigned-ipa`.

The fetch step unpacks the framework to `app/ios/App/NeuTTS/` and the model files to `app/ios/App/App/neutts/` (both
gitignored). `ios-prepare.mjs` then adds `-framework NeuTTS` and `FRAMEWORK_SEARCH_PATHS $(SRCROOT)/NeuTTS` to the App
target when the framework is there. The packaging step copies the framework into `App.app/Frameworks/` and the model
files into `App.app/neutts/`, then ad-hoc signs the frameworks and the bundle. `cache/verify-ios-neutts.py` (not in git)
checks a built IPA: the `@rpath/NeuTTS.framework/NeuTTS` link, the framework's iOS 16 minimum and signature, the model
files, and the `CodeResources` seal over `neutts/` and the framework.

## Limits

- One call speaks at most 30 s; the library truncates longer text (`cutShort: true`). The reader sends one sentence /
  line at a time, so this is not hit in normal use.
- NeuTTS has no speed parameter; `speed` is ignored for these voices.
- `arm64` only (Pixel 8 and every current phone; every iPhone since the iPhone 5s).
- Android: the library targets API 24+ (`minSdkVersion` of the app is 26). iOS: 16+ (the framework's minimum), CPU only.
- Timing was measured on a Pixel 8 only; the iPhone (iOS 16.6.1) has not been measured here.

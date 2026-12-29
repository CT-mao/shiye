// NeuTtsPlugin.swift — Capacitor plugin "NeuTts": NeuTTS Mini 1 neural TTS running natively on the phone.
//
// The C API (runtime/include/neutts.h) comes from the prebuilt NeuTTS.xcframework that CI downloads from the release
// "ios-assets" of CT-mao/shiye-neutts-android (see app/native/README.md); the model files and voices ship in the app
// bundle (App/neutts/, a folder reference of the app target, also filled by CI). Same methods and result fields as the
// Android plugin (NeuTtsPlugin.java):
//   prepare()                                      load the model
//   synthesize({ text, voice, language?, seed? })  -> { pcm (base64, 16-bit LE mono 24 kHz), sampleRate, seconds, ms, loadMs, cutShort, version }
//   status()                                       -> { loaded, supported, telemetry, version, voices, sampleRate }
//   release()                                      free the model and voices
// Telemetry is off: the framework is built with NEUTTS_TELEMETRY_DEFAULT=-1 and this plugin passes telemetry = 0.
// The file compiles only when the framework is linked: a build without it offers no Neu voices (tts.js asks status()).
#if canImport(NeuTTS)
import Foundation
import Capacitor
import NeuTTS

@objc(NeuTtsPlugin)
public class NeuTtsPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "NeuTts"
    public let jsName = "NeuTts"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "prepare", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "synthesize", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "status", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "release", returnType: CAPPluginReturnPromise),
    ]

    private static let sampleRate = 24000
    private static let assetRoot = "neutts"

    // id -> {language, transcript}; mirrors the Android plugin and neutts/voices/voices.json. The transcript is the exact
    // text of the clip the .mtv voice was made from.
    private static let voices: [(id: String, lang: String, transcript: String)] = [
        (id: "amelia", lang: "en", transcript: "It is part of the National Underground Railroad Network"),
        (id: "oscar", lang: "en", transcript: "Bitcoin mining can be done with graphics cards"),
        (id: "wei", lang: "zh", transcript: "原子如此微小,以至于这句话末尾的句号处可以"),
        (id: "mei", lang: "zh", transcript: "薄墙不可能长时间抵抗得住一次坚决的"),
        (id: "hao", lang: "zh", transcript: "土耳其三面环海：西面是爱琴海，北面是黑海"),
    ]

    // One serial queue for everything native: calls on one model must run one at a time, and the plugin stays responsive.
    private let queue = DispatchQueue(label: "com.shiye.reader.neutts", qos: .userInitiated)
    private let stateLock = NSLock()
    private var model: OpaquePointer?
    private var voiceHandles: [String: OpaquePointer] = [:]
    private var version = ""

    /* ---------- helpers ---------- */

    private static func error(_ message: String, code: Int = 1) -> NSError {
        return NSError(domain: "NeuTts", code: code, userInfo: [NSLocalizedDescriptionKey: message])
    }

    private static func lastError(_ fallback: String) -> NSError {
        var message = fallback
        if let p = neutts_last_error() {
            let s = String(cString: p)
            if !s.isEmpty { message += ": " + s }
        }
        return error(message)
    }

    // The model files, voices and licences: App.app/neutts/.
    private func assetsDir() throws -> URL {
        guard let url = Bundle.main.url(forResource: NeuTtsPlugin.assetRoot, withExtension: nil) else {
            throw NeuTtsPlugin.error("neutts assets are not in the app bundle")
        }
        return url
    }

    // The text front-end's data sits inside NeuTTS.framework/neutts-data (put there by build_apple.sh).
    private static func dataDir(_ assets: URL) -> String {
        let name = "neutts-data"
        if let bundle = Bundle(identifier: "com.neuphonic.NeuTTS"),
           let url = bundle.url(forResource: name, withExtension: nil) {
            return url.path
        }
        if let frameworks = Bundle.main.privateFrameworksURL {
            let url = frameworks.appendingPathComponent("NeuTTS.framework").appendingPathComponent(name)
            if FileManager.default.fileExists(atPath: url.path) { return url.path }
        }
        return assets.appendingPathComponent(name).path
    }

    // Everything a synthesis needs: the two GGUF files and the five voices in App.app/neutts, and the text front-end's
    // data inside the framework (neutts-data/zh_g2p.bin is part of it).
    private static func assetsReady(_ dir: URL) -> Bool {
        let fm = FileManager.default
        var files = ["neutts-backbone-q8_0.gguf", "neutts-decoder-q8_0.gguf"]
        files += voices.map { "voices/\($0.id).mtv" }
        for name in files where !fm.fileExists(atPath: dir.appendingPathComponent(name).path) { return false }
        let data = dataDir(dir) as NSString
        return fm.fileExists(atPath: data.appendingPathComponent("zh_g2p.bin"))
    }

    /* ---------- model + voices (call on queue only) ---------- */

    private func openModel() throws -> OpaquePointer {
        if let open = model { return open }
        let dir = try assetsDir()
        let backbone = dir.appendingPathComponent("neutts-backbone-q8_0.gguf").path
        let decoder = dir.appendingPathComponent("neutts-decoder-q8_0.gguf").path
        let data = NeuTtsPlugin.dataDir(dir)
        var options = neutts_options_default()
        options.n_threads = 0 // <= 0: the library picks a good thread count for this device
        options.telemetry = 0 // never report usage
        var handle: OpaquePointer?
        let status: neutts_status = data.withCString { dataPtr in
            options.data_dir = dataPtr
            return neutts_model_open(backbone, decoder, &options, &handle)
        }
        guard status == NEUTTS_OK, let m = handle else {
            throw NeuTtsPlugin.lastError("neutts_model_open failed")
        }
        stateLock.lock()
        version = String(cString: neutts_version())
        model = m
        stateLock.unlock()
        return m
    }

    private func openVoice(_ id: String) throws -> OpaquePointer {
        if let open = voiceHandles[id] { return open }
        guard let meta = NeuTtsPlugin.voices.first(where: { $0.id == id }) else {
            throw NeuTtsPlugin.error("unknown NeuTTS voice: \(id)", code: 2)
        }
        let m = try openModel()
        let path = try assetsDir().appendingPathComponent("voices/\(id).mtv").path
        var handle: OpaquePointer?
        let status = neutts_voice_open(m, path, meta.transcript, meta.lang, &handle)
        guard status == NEUTTS_OK, let v = handle else {
            throw NeuTtsPlugin.lastError("neutts_voice_open failed for \(id)")
        }
        voiceHandles[id] = v
        return v
    }

    private func closeAll() {
        for (_, v) in voiceHandles { neutts_voice_close(v) }
        voiceHandles.removeAll()
        if let m = model {
            neutts_model_close(m)
        }
        stateLock.lock()
        model = nil
        stateLock.unlock()
    }

    private func isLoaded() -> Bool {
        stateLock.lock()
        defer { stateLock.unlock() }
        return model != nil
    }

    private func currentVersion() -> String {
        stateLock.lock()
        defer { stateLock.unlock() }
        return version.isEmpty ? String(cString: neutts_version()) : version
    }

    /* ---------- plugin methods ---------- */

    @objc func prepare(_ call: CAPPluginCall) {
        queue.async { [weak self] in
            guard let self = self else { return }
            do {
                let t0 = Date()
                _ = try self.assetsDir()
                _ = try self.openModel()
                call.resolve([
                    "ready": true,
                    "version": self.currentVersion(),
                    "voices": NeuTtsPlugin.voices.map { $0.id },
                    "sampleRate": NeuTtsPlugin.sampleRate,
                    "telemetry": neutts_telemetry_enabled() != 0,
                    "copyMs": 0,
                    "loadMs": Date().timeIntervalSince(t0) * 1000,
                ])
            } catch {
                call.reject(error.localizedDescription)
            }
        }
    }

    @objc func synthesize(_ call: CAPPluginCall) {
        let text = (call.getString("text") ?? "").trimmingCharacters(in: .whitespacesAndNewlines)
        let voiceId = call.getString("voice") ?? "amelia"
        let langArg = call.getString("language")
        let seed = UInt64(max(0, call.getInt("seed") ?? 0))
        queue.async { [weak self] in
            guard let self = self else { return }
            do {
                if text.isEmpty {
                    call.reject("text is empty")
                    return
                }
                guard let meta = NeuTtsPlugin.voices.first(where: { $0.id == voiceId }) else {
                    call.reject("unknown NeuTTS voice: \(voiceId)")
                    return
                }
                let t0 = Date()
                let m = try self.openModel()
                let v = try self.openVoice(voiceId)
                let t1 = Date()
                let language = (langArg ?? "").isEmpty ? meta.lang : (langArg ?? meta.lang)
                var handle: OpaquePointer?
                let status = neutts_synthesize(m, v, text, language, seed, &handle)
                let ms = Date().timeIntervalSince(t1) * 1000
                guard status == NEUTTS_OK, let audio = handle else {
                    throw NeuTtsPlugin.lastError("neutts_synthesize failed")
                }
                defer { neutts_audio_free(audio) }
                var count = 0
                guard let pcm = neutts_audio_samples(audio, &count), count > 0 else {
                    throw NeuTtsPlugin.error("neutts produced no audio")
                }
                let cutShort = neutts_audio_cut_short(audio) != 0
                var samples = [Int16](repeating: 0, count: count)
                for i in 0..<count {
                    let x = max(-1.0, min(1.0, pcm[i]))
                    samples[i] = Int16(x * 32767.0)
                }
                let data = samples.withUnsafeBufferPointer { Data(buffer: $0) }
                call.resolve([
                    "pcm": data.base64EncodedString(),
                    "sampleRate": NeuTtsPlugin.sampleRate,
                    "seconds": Double(count) / Double(NeuTtsPlugin.sampleRate),
                    "ms": ms,
                    "loadMs": t1.timeIntervalSince(t0) * 1000,
                    "cutShort": cutShort,
                    "version": self.currentVersion(),
                ])
            } catch {
                call.reject(error.localizedDescription)
            }
        }
    }

    @objc func status(_ call: CAPPluginCall) {
        // The framework is compiled into the app (this plugin only exists with it), so the only thing that can be missing
        // is the bundled model: a build without App.app/neutts reports supported = false and tts.js hides the Neu voices.
        let supported = (try? assetsDir()).map { NeuTtsPlugin.assetsReady($0) } ?? false
        call.resolve([
            "loaded": self.isLoaded(),
            "supported": supported,
            "voices": NeuTtsPlugin.voices.map { $0.id },
            "sampleRate": NeuTtsPlugin.sampleRate,
            "telemetry": neutts_telemetry_enabled() != 0,
            "version": self.currentVersion(),
        ])
    }

    @objc func release(_ call: CAPPluginCall) {
        queue.async { [weak self] in
            self?.closeAll()
            call.resolve(["loaded": false])
        }
    }
}
#endif

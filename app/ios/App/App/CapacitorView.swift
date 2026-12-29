import SwiftUI
import Capacitor

// The app's own Capacitor plugins are registered here, after the bridge exists (capacitorDidLoad is called at the end of
// loadView). NeuTtsPlugin is compiled only when NeuTTS.xcframework is linked (see NeuTtsPlugin.swift).
class ShiyeViewController: CAPBridgeViewController {
    override func capacitorDidLoad() {
        #if canImport(NeuTTS)
        bridge?.registerPluginInstance(NeuTtsPlugin())
        #endif
    }
}

public struct CapacitorView: UIViewControllerRepresentable {
    public func makeUIViewController(context: Context) -> CAPBridgeViewController {
        ShiyeViewController()
    }

    public func updateUIViewController(_ vc: CAPBridgeViewController, context: Context) {}
}

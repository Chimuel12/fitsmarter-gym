import AVFoundation
import Capacitor
import ImageIO
import UIKit
import Vision

/**
 * Reads a QR code or barcode with Apple's own frameworks: AVFoundation for the camera, Vision for
 * a picture. Nothing leaves the phone and no other company's code is in it. Google's ML Kit, which
 * does this in the Android app, sends Google usage figures, so the iPhone app leaves it out
 * (capacitor.config.json, ios.includePlugins). Used by lib/scan.js.
 *
 *   const CodeScanner = registerPlugin('CodeScanner')
 *   await CodeScanner.scan()                  // { value, format }, or {} when the person closed it
 *   await CodeScanner.read({ data: base64 })  // the same, or {} when the picture has no code
 * scan() rejects with "permission-denied" or "unsupported" (no camera).
 */
@objc(CodeScannerPlugin)
public class CodeScannerPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "CodeScannerPlugin"
    public let jsName = "CodeScanner"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "scan", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "read", returnType: CAPPluginReturnPromise),
    ]

    @objc func scan(_ call: CAPPluginCall) {
        guard AVCaptureDevice.default(for: .video) != nil else {
            call.reject("unsupported")
            return
        }
        AVCaptureDevice.requestAccess(for: .video) { [weak self] ok in
            DispatchQueue.main.async {
                guard ok else { call.reject("permission-denied"); return }
                guard let host = self?.bridge?.viewController else { call.reject("unsupported"); return }
                let camera = CodeCameraViewController()
                camera.onDone = { found in
                    switch found {
                    case .code(let value, let format): call.resolve(["value": value, "format": format])
                    case .closed: call.resolve([:])
                    case .failed: call.reject("unsupported")
                    }
                }
                camera.modalPresentationStyle = .fullScreen
                host.present(camera, animated: true)
            }
        }
    }

    @objc func read(_ call: CAPPluginCall) {
        guard let text = call.getString("data"), let data = Data(base64Encoded: text) else {
            call.reject("data must be a base64 picture")
            return
        }
        DispatchQueue.global(qos: .userInitiated).async {
            do {
                guard let hit = try CodeScannerPlugin.firstCode(in: data) else { call.resolve([:]); return }
                call.resolve(["value": hit.value, "format": hit.format])
            } catch {
                call.reject("unsupported image")
            }
        }
    }

    /// The first code in a picture that carries text, or nil. Throws when it is not a picture.
    static func firstCode(in data: Data) throws -> (value: String, format: String)? {
        guard let source = CGImageSourceCreateWithData(data as CFData, nil),
              let image = CGImageSourceCreateImageAtIndex(source, 0, nil) else { throw CocoaError(.fileReadCorruptFile) }
        // A photo taken upright is stored on its side, with a note of which way is up.
        let info = CGImageSourceCopyPropertiesAtIndex(source, 0, nil) as? [CFString: Any]
        let turn = (info?[kCGImagePropertyOrientation] as? UInt32).flatMap(CGImagePropertyOrientation.init(rawValue:)) ?? .up
        let request = VNDetectBarcodesRequest()
        #if targetEnvironment(simulator)
        // The newer readers find nothing in the simulator (a phone and a Mac are fine).
        request.revision = VNDetectBarcodesRequestRevision1
        #endif
        try VNImageRequestHandler(cgImage: image, orientation: turn).perform([request])
        for found in request.results ?? [] {
            if let value = found.payloadStringValue, !value.isEmpty { return (value, name(found.symbology)) }
        }
        return nil
    }

    /// The names lib/qr.js knows (normalizeFmt). The ones it can't draw are named too, so the page
    /// can say which kind of code it was.
    static func name(_ s: VNBarcodeSymbology) -> String {
        switch s {
        case .qr: return "QR_CODE"
        case .code128: return "CODE_128"
        case .code39, .code39Checksum, .code39FullASCII, .code39FullASCIIChecksum: return "CODE_39"
        case .code93, .code93i: return "CODE_93"
        case .ean13: return "EAN_13"
        case .ean8: return "EAN_8"
        case .upce: return "UPC_E"
        case .itf14, .i2of5, .i2of5Checksum: return "ITF"
        case .pdf417: return "PDF_417"
        case .aztec: return "AZTEC"
        case .dataMatrix: return "DATA_MATRIX"
        default: return "UNKNOWN"
        }
    }

    static let cameraNames: [AVMetadataObject.ObjectType: String] = [
        .qr: "QR_CODE", .code128: "CODE_128", .code39: "CODE_39", .code39Mod43: "CODE_39", .code93: "CODE_93",
        .ean13: "EAN_13", .ean8: "EAN_8", .upce: "UPC_E", .itf14: "ITF", .interleaved2of5: "ITF",
        .pdf417: "PDF_417", .aztec: "AZTEC", .dataMatrix: "DATA_MATRIX",
    ]
}

/// The full-screen camera: a close button, a light when the phone has one, and the first code wins.
final class CodeCameraViewController: UIViewController, AVCaptureMetadataOutputObjectsDelegate {
    enum Outcome { case code(String, String), closed, failed }
    var onDone: ((Outcome) -> Void)?

    private let session = AVCaptureSession()
    private let queue = DispatchQueue(label: "com.fitsmarter.code-camera")
    private var preview: AVCaptureVideoPreviewLayer?
    private var camera: AVCaptureDevice?
    private var finished = false
    private lazy var lightButton = button("flashlight.off.fill", #selector(toggleLight))

    override var prefersStatusBarHidden: Bool { true }

    override func viewDidLoad() {
        super.viewDidLoad()
        view.backgroundColor = .black
        let layer = AVCaptureVideoPreviewLayer(session: session)
        layer.videoGravity = .resizeAspectFill
        view.layer.addSublayer(layer)
        preview = layer

        let close = UIButton(type: .close, primaryAction: UIAction { [weak self] _ in self?.finish(.closed) })
        close.overrideUserInterfaceStyle = .dark
        for b in [close, lightButton] {
            b.translatesAutoresizingMaskIntoConstraints = false
            view.addSubview(b)
            NSLayoutConstraint.activate([b.widthAnchor.constraint(equalToConstant: 44), b.heightAnchor.constraint(equalToConstant: 44)])
        }
        let safe = view.safeAreaLayoutGuide
        NSLayoutConstraint.activate([
            close.topAnchor.constraint(equalTo: safe.topAnchor, constant: 16),
            close.leadingAnchor.constraint(equalTo: safe.leadingAnchor, constant: 16),
            lightButton.topAnchor.constraint(equalTo: safe.topAnchor, constant: 16),
            lightButton.trailingAnchor.constraint(equalTo: safe.trailingAnchor, constant: -16),
        ])
        lightButton.isHidden = true
        start()
    }

    private func button(_ symbol: String, _ action: Selector) -> UIButton {
        let b = UIButton(type: .system)
        b.setImage(UIImage(systemName: symbol), for: .normal)
        b.tintColor = .white
        b.backgroundColor = UIColor(white: 0, alpha: 0.5)
        b.layer.cornerRadius = 22
        b.addTarget(self, action: action, for: .touchUpInside)
        return b
    }

    private func start() {
        queue.async { [weak self] in
            guard let self = self else { return }
            guard let device = AVCaptureDevice.default(for: .video),
                  let input = try? AVCaptureDeviceInput(device: device), self.session.canAddInput(input) else {
                DispatchQueue.main.async { self.finish(.failed) }
                return
            }
            let output = AVCaptureMetadataOutput()
            self.session.beginConfiguration()
            self.session.addInput(input)
            guard self.session.canAddOutput(output) else {
                self.session.commitConfiguration()
                DispatchQueue.main.async { self.finish(.failed) }
                return
            }
            self.session.addOutput(output)
            // The kinds can only be set once the output is in a session, and asking for one this
            // phone doesn't have throws.
            output.metadataObjectTypes = output.availableMetadataObjectTypes.filter { CodeScannerPlugin.cameraNames[$0] != nil }
            output.setMetadataObjectsDelegate(self, queue: .main)
            self.session.commitConfiguration()
            CodeCameraViewController.aim(device)
            self.session.startRunning()
            DispatchQueue.main.async {
                self.camera = device
                self.lightButton.isHidden = !device.hasTorch
                self.turnPreview()
            }
        }
    }

    /// Newer iPhones can't focus closer than about 20 cm, and a small code is too small from there:
    /// zoomed in, it fills enough of the picture from a distance the camera can focus at.
    private static func aim(_ device: AVCaptureDevice) {
        guard (try? device.lockForConfiguration()) != nil else { return }
        defer { device.unlockForConfiguration() }
        if device.isFocusModeSupported(.continuousAutoFocus) { device.focusMode = .continuousAutoFocus }
        if device.minimumFocusDistance >= 150 { device.videoZoomFactor = min(2, device.activeFormat.videoMaxZoomFactor) }
    }

    override func viewDidLayoutSubviews() {
        super.viewDidLayoutSubviews()
        preview?.frame = view.bounds
        turnPreview()
    }

    // The preview does not turn with the iPad by itself.
    private func turnPreview() {
        guard let link = preview?.connection, link.isVideoOrientationSupported else { return }
        switch view.window?.windowScene?.interfaceOrientation {
        case .landscapeLeft: link.videoOrientation = .landscapeLeft
        case .landscapeRight: link.videoOrientation = .landscapeRight
        case .portraitUpsideDown: link.videoOrientation = .portraitUpsideDown
        default: link.videoOrientation = .portrait
        }
    }

    @objc private func toggleLight() {
        guard let camera = camera, camera.hasTorch, (try? camera.lockForConfiguration()) != nil else { return }
        camera.torchMode = camera.torchMode == .on ? .off : .on
        let on = camera.torchMode == .on
        camera.unlockForConfiguration()
        lightButton.setImage(UIImage(systemName: on ? "flashlight.on.fill" : "flashlight.off.fill"), for: .normal)
    }

    func metadataOutput(_ output: AVCaptureMetadataOutput, didOutput objects: [AVMetadataObject], from connection: AVCaptureConnection) {
        for case let code as AVMetadataMachineReadableCodeObject in objects {
            guard let value = code.stringValue, !value.isEmpty else { continue }
            UINotificationFeedbackGenerator().notificationOccurred(.success)
            finish(.code(value, CodeScannerPlugin.cameraNames[code.type] ?? "UNKNOWN"))
            return
        }
    }

    private func finish(_ outcome: Outcome) {
        guard !finished else { return }
        finished = true
        queue.async { [session] in if session.isRunning { session.stopRunning() } }
        let done = onDone
        onDone = nil
        // Dismissing in the middle of the opening animation is ignored: wait for it.
        if let opening = transitionCoordinator, isBeingPresented {
            opening.animate(alongsideTransition: nil) { _ in self.dismiss(animated: true) { done?(outcome) } }
        } else {
            dismiss(animated: true) { done?(outcome) }
        }
    }
}

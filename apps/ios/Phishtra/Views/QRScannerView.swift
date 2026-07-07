//
//  QRScannerView.swift
//  Phishtra
//

import SwiftUI
import AVFoundation

struct QRScannerView: View {
    @State private var scannedCode: String?
    @State private var showResult = false

    var body: some View {
        ZStack {
            QRCameraView(scannedCode: $scannedCode)
                .edgesIgnoringSafeArea(.all)
            
            // Scanner reticle
            RoundedRectangle(cornerRadius: 16)
                .stroke(scannedCode == nil ? Color.orange : Color.green, lineWidth: 4)
                .frame(width: 250, height: 250)
                .animation(.easeInOut, value: scannedCode)
            
            VStack {
                Text("Point camera at a QR code")
                    .font(.headline)
                    .padding()
                    .background(.ultraThinMaterial)
                    .cornerRadius(12)
                    .padding(.top, 40)
                
                Spacer()
                
                if scannedCode != nil {
                    Button("Scan Extracted URL") {
                        showResult = true
                    }
                    .buttonStyle(.borderedProminent)
                    .tint(.orange)
                    .padding(.bottom, 50)
                }
            }
        }
        .sheet(isPresented: $showResult) {
            if let url = scannedCode {
                // In reality, this would query CoreScanner.scanUrl(url) 
                // and pass the result object to ResultView
                ResultView(result: ScanResult(
                    url: url,
                    is_malicious: true, // Dummy payload for scaffolding
                    threat_level: "High",
                    risk_score: 85,
                    signals: ["Suspicious TLD", "Known phishing host"]
                ))
            }
        }
    }
}

// UIKit Camera Wrapper
struct QRCameraView: UIViewControllerRepresentable {
    @Binding var scannedCode: String?

    func makeUIViewController(context: Context) -> QRCameraViewController {
        let vc = QRCameraViewController()
        vc.delegate = context.coordinator
        return vc
    }

    func updateUIViewController(_ uiViewController: QRCameraViewController, context: Context) {}

    func makeCoordinator() -> Coordinator {
        Coordinator(self)
    }

    class Coordinator: NSObject, QRCameraDelegate {
        var parent: QRCameraView

        init(_ parent: QRCameraView) {
            self.parent = parent
        }

        func didFindCode(_ code: String) {
            parent.scannedCode = code
        }
    }
}

protocol QRCameraDelegate: AnyObject {
    func didFindCode(_ code: String)
}

class QRCameraViewController: UIViewController, AVCaptureMetadataOutputObjectsDelegate {
    var captureSession: AVCaptureSession!
    var previewLayer: AVCaptureVideoPreviewLayer!
    weak var delegate: QRCameraDelegate?

    override func viewDidLoad() {
        super.viewDidLoad()
        captureSession = AVCaptureSession()

        guard let videoCaptureDevice = AVCaptureDevice.default(for: .video),
              let videoInput = try? AVCaptureDeviceInput(device: videoCaptureDevice) else { return }

        if captureSession.canAddInput(videoInput) {
            captureSession.addInput(videoInput)
        }

        let metadataOutput = AVCaptureMetadataOutput()
        if captureSession.canAddOutput(metadataOutput) {
            captureSession.addOutput(metadataOutput)
            metadataOutput.setMetadataObjectsDelegate(self, queue: DispatchQueue.main)
            metadataOutput.metadataObjectTypes = [.qr]
        }

        previewLayer = AVCaptureVideoPreviewLayer(session: captureSession)
        previewLayer.frame = view.layer.bounds
        previewLayer.videoGravity = .resizeAspectFill
        view.layer.addSublayer(previewLayer)

        DispatchQueue.global(qos: .background).async {
            self.captureSession.startRunning()
        }
    }

    func metadataOutput(_ output: AVCaptureMetadataOutput, didOutput metadataObjects: [AVMetadataObject], from connection: AVCaptureConnection) {
        if let metadataObject = metadataObjects.first,
           let readableObject = metadataObject as? AVMetadataMachineReadableCodeObject,
           let stringValue = readableObject.stringValue {
            AudioServicesPlaySystemSound(SystemSoundID(kSystemSoundID_Vibrate))
            delegate?.didFindCode(stringValue)
            captureSession.stopRunning()
        }
    }
}

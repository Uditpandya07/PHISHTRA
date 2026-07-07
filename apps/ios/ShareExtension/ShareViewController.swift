//
//  ShareViewController.swift
//  ShareExtension
//

import UIKit
import Social
import MobileCoreServices
import UniformTypeIdentifiers

class ShareViewController: UIViewController {

    override func viewDidLoad() {
        super.viewDidLoad()
        
        view.backgroundColor = UIColor(white: 0.1, alpha: 0.95)
        extractAndScanURL()
    }
    
    private func extractAndScanURL() {
        guard let extensionItem = extensionContext?.inputItems.first as? NSExtensionItem,
              let itemProvider = extensionItem.attachments?.first else {
            completeRequest()
            return
        }
        
        if itemProvider.hasItemConformingToTypeIdentifier(UTType.url.identifier) {
            itemProvider.loadItem(forTypeIdentifier: UTType.url.identifier, options: nil) { [weak self] (url, error) in
                if let shareURL = url as? URL {
                    self?.performScan(url: shareURL)
                } else {
                    self?.completeRequest()
                }
            }
        } else if itemProvider.hasItemConformingToTypeIdentifier(UTType.plainText.identifier) {
            itemProvider.loadItem(forTypeIdentifier: UTType.plainText.identifier, options: nil) { [weak self] (text, error) in
                if let shareText = text as? String, let extractedURL = self?.extractURL(from: shareText) {
                    self?.performScan(url: extractedURL)
                } else {
                    self?.completeRequest()
                }
            }
        } else {
            completeRequest()
        }
    }
    
    private func extractURL(from text: String) -> URL? {
        guard let detector = try? NSDataDetector(types: NSTextCheckingResult.CheckingType.link.rawValue) else { return nil }
        let matches = detector.matches(in: text, options: [], range: NSRange(location: 0, length: text.utf16.count))
        return matches.first?.url
    }
    
    private func performScan(url: URL) {
        // S19-T1: Pass URL to the shared app group container for CoreScanner
        let sharedDefaults = UserDefaults(suiteName: "group.com.phishtra")
        sharedDefaults?.set(url.absoluteString, forKey: "PendingScanURL")
        
        // In a real implementation, we might call the FFI directly here if linked,
        // or just let the main app handle it when opened. For immediate feedback,
        // if the FFI is linked to the extension target, we call CoreScanner.
        
        DispatchQueue.main.async {
            self.showResultUI(for: url)
        }
    }
    
    private func showResultUI(for url: URL) {
        // Scaffold UI for inline result
        let label = UILabel()
        label.text = "Phishtra scanned: \(url.host ?? url.absoluteString)"
        label.textColor = .white
        label.textAlignment = .center
        label.translatesAutoresizingMaskIntoConstraints = false
        
        view.addSubview(label)
        NSLayoutConstraint.activate([
            label.centerXAnchor.constraint(equalTo: view.centerXAnchor),
            label.centerYAnchor.constraint(equalTo: view.centerYAnchor)
        ])
        
        DispatchQueue.main.asyncAfter(deadline: .now() + 2.0) {
            self.completeRequest()
        }
    }
    
    private func completeRequest() {
        self.extensionContext?.completeRequest(returningItems: [], completionHandler: nil)
    }
}

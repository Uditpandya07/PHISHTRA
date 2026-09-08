//
//  MessageFilterExtension.swift
//  MessageFilterExtension
//
//  Phishtra SMS & MMS phishing message filter extension.
//

import Foundation
import IdentityLookup

final class MessageFilterExtension: ILMessageFilterExtension {}

extension MessageFilterExtension: ILMessageFilterQueryHandling {

    func handle(_ queryRequest: ILMessageFilterQueryRequest, context: ILMessageFilterExtensionContext, completion: @escaping (ILMessageFilterQueryResponse) -> Void) {
        let response = ILMessageFilterQueryResponse()
        
        guard let messageBody = queryRequest.messageBody else {
            response.action = .none
            completion(response)
            return
        }
        
        // S19-T4: Extract URL and check local blocklist via App Groups
        if let url = extractURL(from: messageBody) {
            let sharedDefaults = UserDefaults(suiteName: "group.com.phishtra")
            let localBlocklist = sharedDefaults?.stringArray(forKey: "LocalBlocklist") ?? []
            
            if let host = url.host?.lowercased(), localBlocklist.contains(host) {
                // If it's a known phishing domain, filter as junk
                response.action = .filter
                completion(response)
                return
            }

            // Keyword heuristics on SMS phishing
            let lowerBody = messageBody.lowercased()
            let urgentKeywords = ["suspended", "urgent action", "unauthorized transaction", "verify your account", "click here to claim", "tax refund", "package delivery failed"]
            let hasUrgentSmishHook = urgentKeywords.contains { lowerBody.contains($0) }
            
            if hasUrgentSmishHook && (url.host?.contains(".") == true) {
                response.action = .filter
                completion(response)
                return
            }
        }
        
        response.action = .none
        completion(response)
    }
    
    private func extractURL(from text: String) -> URL? {
        guard let detector = try? NSDataDetector(types: NSTextCheckingResult.CheckingType.link.rawValue) else { return nil }
        let matches = detector.matches(in: text, options: [], range: NSRange(location: 0, length: text.utf16.count))
        return matches.first?.url
    }
}

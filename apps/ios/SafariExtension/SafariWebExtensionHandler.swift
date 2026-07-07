//
//  SafariWebExtensionHandler.swift
//  SafariExtension
//

import SafariServices
import os.log

class SafariWebExtensionHandler: NSObject, NSExtensionRequestHandling {

    func beginRequest(with context: NSExtensionContext) {
        let item = context.inputItems[0] as! NSExtensionItem
        let message = item.userInfo?[SFExtensionMessageKey]
        
        os_log(.default, "Received message from Safari.app with dictionary: %@", message as! CVarArg)

        // S19-T3: Receive URL from content script, check against App Groups blocklist
        let response = NSExtensionItem()
        
        if let msgDict = message as? [String: Any],
           let urlString = msgDict["url"] as? String,
           let url = URL(string: urlString),
           let host = url.host {
            
            let sharedDefaults = UserDefaults(suiteName: "group.com.phishtra")
            let localBlocklist = sharedDefaults?.stringArray(forKey: "LocalBlocklist") ?? []
            
            let isBlocked = localBlocklist.contains(host)
            response.userInfo = [ SFExtensionMessageKey: [ "blocked": isBlocked ] ]
        } else {
            response.userInfo = [ SFExtensionMessageKey: [ "blocked": false ] ]
        }

        context.completeRequest(returningItems: [response], completionHandler: nil)
    }
}

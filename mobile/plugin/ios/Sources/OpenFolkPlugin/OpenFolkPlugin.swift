import Foundation
import Capacitor
import Security
import UIKit
import UserNotifications
#if canImport(DeclaredAgeRange)
import DeclaredAgeRange
#endif

/// OpenFolk's own plugin (JavaScript name "OpenFolk", used by webapp/js/platform.js): the end-to-end key in the
/// Keychain, the number on the app icon and the age signal.
@objc(OpenFolkPlugin)
public class OpenFolkPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "OpenFolkPlugin"
    public let jsName = "OpenFolk"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "secureGet", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "secureSet", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "secureRemove", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "setBadge", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "ageSignal", returnType: CAPPluginReturnPromise)
    ]

    private var service: String { (Bundle.main.bundleIdentifier ?? "io.openfolk.app") + ".secure" }

    private func query(_ key: String) -> [String: Any] {
        return [
            kSecClass as String: kSecClassGenericPassword,
            kSecAttrService as String: service,
            kSecAttrAccount as String: key
        ]
    }

    @objc func secureGet(_ call: CAPPluginCall) {
        guard let key = call.getString("key"), !key.isEmpty else { return call.reject("key missing") }
        var q = query(key)
        q[kSecReturnData as String] = true
        q[kSecMatchLimit as String] = kSecMatchLimitOne
        var item: CFTypeRef?
        let status = SecItemCopyMatching(q as CFDictionary, &item)
        if status == errSecItemNotFound { return call.resolve(["value": ""]) }
        guard status == errSecSuccess, let data = item as? Data, let value = String(data: data, encoding: .utf8) else {
            return call.reject("Keychain read failed (\(status))")
        }
        call.resolve(["value": value])
    }

    @objc func secureSet(_ call: CAPPluginCall) {
        guard let key = call.getString("key"), !key.isEmpty, let value = call.getString("value") else {
            return call.reject("key or value missing")
        }
        SecItemDelete(query(key) as CFDictionary)
        var q = query(key)
        q[kSecValueData as String] = Data(value.utf8)
        // Readable once the device was unlocked after a restart; stays on this device (no iCloud Keychain, no backup)
        q[kSecAttrAccessible as String] = kSecAttrAccessibleAfterFirstUnlockThisDeviceOnly
        let status = SecItemAdd(q as CFDictionary, nil)
        if status == errSecSuccess { call.resolve() } else { call.reject("Keychain write failed (\(status))") }
    }

    @objc func secureRemove(_ call: CAPPluginCall) {
        guard let key = call.getString("key"), !key.isEmpty else { return call.reject("key missing") }
        let status = SecItemDelete(query(key) as CFDictionary)
        if status == errSecSuccess || status == errSecItemNotFound { call.resolve() } else { call.reject("Keychain delete failed (\(status))") }
    }

    /// { required, bracket: "adult" | "minor" | "unknown" }. The age is asked for only where the system reports the duty
    /// to (California, AB 1043): without it the law forbids asking. Only "18 or older" is asked, nothing finer, and the
    /// bounds do not leave this method. Rejects when it is not known whether the duty applies. Needs the entitlement
    /// com.apple.developer.declared-age-range; without it the system refuses, which reads as an error here.
    @objc func ageSignal(_ call: CAPPluginCall) {
        #if canImport(DeclaredAgeRange)
        if #available(iOS 26.4, *) {
            Task { @MainActor [weak self] in
                let features: Set<AgeRangeService.RegulatoryFeature>
                do {
                    features = try await AgeRangeService.shared.requiredRegulatoryFeatures
                } catch {
                    return call.reject("age signal not available")
                }
                guard features.contains(.declaredAgeRangeRequired) else {
                    return call.resolve(["required": false, "bracket": "unknown"])
                }
                var bracket = "unknown"
                // Declined, no account, no network: unknown, the next start asks again
                if let controller = self?.bridge?.viewController,
                   let response = try? await AgeRangeService.shared.requestAgeRange(ageGates: 18, in: controller),
                   case .sharing(let range) = response {
                    bracket = Self.bracket(lower: range.lowerBound, upper: range.upperBound)
                }
                call.resolve(["required": true, "bracket": bracket])
            }
            return
        }
        #endif
        call.resolve(["required": false, "bracket": "unknown"])
    }

    /// The range below the gate 18 may end at 17 or at 18; a range that reaches past 18 from below says nothing certain.
    static func bracket(lower: Int?, upper: Int?) -> String {
        if let lower = lower, lower >= 18 { return "adult" }
        if let upper = upper, upper <= 18 { return "minor" }
        return "unknown"
    }

    @objc func setBadge(_ call: CAPPluginCall) {
        let count = max(0, call.getInt("count") ?? 0)
        if #available(iOS 16.0, *) {
            UNUserNotificationCenter.current().setBadgeCount(count) { error in
                if let error = error { call.reject(error.localizedDescription) } else { call.resolve() }
            }
        } else {
            DispatchQueue.main.async {
                UIApplication.shared.applicationIconBadgeNumber = count
                call.resolve()
            }
        }
    }
}

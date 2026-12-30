import Foundation
import Capacitor
import StoreKit

/**
 * Tips through Apple's In-App Purchase, StoreKit 2 (lib/tips.js, docs/TIPS.md). Consumable
 * products: each tip is finished as soon as it is paid, so it can be given again. The page only
 * calls this in a build made with VITE_TIPS=1; until products() is called nothing talks to Apple.
 */
@objc(TipsPlugin)
public class TipsPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "TipsPlugin"
    public let jsName = "Tips"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "products", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "buy", returnType: CAPPluginReturnPromise),
    ]

    // Tips paid outside the sheet: a parent's approval, or a payment the app did not see end.
    private var updates: Task<Void, Never>?

    deinit { updates?.cancel() }

    @objc func products(_ call: CAPPluginCall) {
        let ids = (call.getArray("ids") ?? []).compactMap { $0 as? String }
        if updates == nil {
            updates = Task.detached {
                for await result in Transaction.updates {
                    if case .verified(let transaction) = result { await transaction.finish() }
                }
            }
        }
        Task {
            do {
                for await result in Transaction.unfinished {
                    if case .verified(let transaction) = result { await transaction.finish() }
                }
                let found = try await Product.products(for: ids)
                call.resolve(["products": found.map { ["id": $0.id, "price": $0.displayPrice] }])
            } catch {
                call.reject("no products")
            }
        }
    }

    @objc func buy(_ call: CAPPluginCall) {
        guard let id = call.getString("id"), !id.isEmpty else {
            call.reject("id is required")
            return
        }
        Task { @MainActor in
            do {
                guard let product = try await Product.products(for: [id]).first else {
                    call.reject("unknown product")
                    return
                }
                switch try await product.purchase() {
                case .success(.verified(let transaction)):
                    await transaction.finish()
                    call.resolve(["status": "done"])
                case .success(.unverified):
                    call.reject("not verified")
                case .pending:
                    call.resolve(["status": "pending"])
                case .userCancelled:
                    call.resolve(["status": "cancelled"])
                @unknown default:
                    call.reject("unknown answer")
                }
            } catch {
                call.reject("not paid")
            }
        }
    }
}

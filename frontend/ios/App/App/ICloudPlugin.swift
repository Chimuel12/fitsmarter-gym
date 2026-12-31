import Capacitor
import CloudKit
import Foundation

/**
 * The user's own iCloud as FitSmarter's cloud (src/fitsmarter/cloud-icloud.js): the files the sync
 * keeps, one record each, in the private database of the person's iCloud account. Nobody else can
 * read it, FitSmarter's developer included.
 *
 * CloudKit and not a file in iCloud Drive, because the answer has to be certain: on a new phone a
 * Drive file that has not arrived yet looks like no file at all, and the sync would then write an
 * empty log over the real one. Here "no record" only ever comes from the server.
 *
 *   const ICloud = registerPlugin('ICloud')
 *   await ICloud.ready()                        // rejects "no-account" when signed out of iCloud
 *   await ICloud.read({ name })                 // { text }, or {} when there is no such file
 *   await ICloud.write({ name, text })
 * Codes: no-account, full, network, failed, and changed: another device wrote since the last
 * read, so nothing was written; read and merge again.
 *
 * Only in a build signed with the iCloud entitlement (App/AppStore.entitlements, FS_ICLOUD=YES):
 * without it CloudKit ends the app the moment it is touched, so every call checks `built` first.
 */
@objc(ICloudPlugin)
public class ICloudPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "ICloudPlugin"
    public let jsName = "ICloud"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "ready", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "read", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "write", returnType: CAPPluginReturnPromise),
    ]

    static let built = Bundle.main.object(forInfoDictionaryKey: "FSICloud") as? String == "YES"
    private static let container = "iCloud.com.fitsmarter.app"
    private static let recordType = "File"
    private static let field = "body"

    private lazy var cloud = CKContainer(identifier: ICloudPlugin.container)
    // The record as last read or written: saving it again is refused when the server has a newer one.
    private var known: [String: CKRecord] = [:]
    private let lock = NSLock()

    private func remember(_ record: CKRecord?, _ name: String) {
        lock.lock(); known[name] = record; lock.unlock()
    }
    private func remembered(_ name: String) -> CKRecord? {
        lock.lock(); defer { lock.unlock() }
        return known[name]
    }

    @objc func ready(_ call: CAPPluginCall) {
        guard ICloudPlugin.built else { call.reject("iCloud is not in this build", "failed"); return }
        cloud.accountStatus { status, error in
            switch status {
            case .available: call.resolve()
            case .noAccount, .restricted: call.reject("Not signed in to iCloud", "no-account")
            default: call.reject(error?.localizedDescription ?? "iCloud did not answer", "network")
            }
        }
    }

    @objc func read(_ call: CAPPluginCall) {
        guard ICloudPlugin.built, let name = call.getString("name"), !name.isEmpty else { call.reject("name is missing", "failed"); return }
        cloud.privateCloudDatabase.fetch(withRecordID: CKRecord.ID(recordName: name)) { [weak self] record, error in
            if let error = error {
                if (error as? CKError)?.code == .unknownItem {
                    self?.remember(nil, name)
                    call.resolve([:])
                } else {
                    ICloudPlugin.reject(call, error)
                }
                return
            }
            guard let record = record, let file = (record[ICloudPlugin.field] as? CKAsset)?.fileURL,
                  let text = try? String(contentsOf: file, encoding: .utf8) else {
                call.reject("The file in iCloud could not be read", "failed")
                return
            }
            self?.remember(record, name)
            call.resolve(["text": text])
        }
    }

    @objc func write(_ call: CAPPluginCall) {
        guard ICloudPlugin.built, let name = call.getString("name"), !name.isEmpty, let text = call.getString("text") else {
            call.reject("name or text is missing", "failed")
            return
        }
        // A file and not a text field: a record holds little text, and years of training are more.
        let file = FileManager.default.temporaryDirectory.appendingPathComponent("icloud-\(UUID().uuidString)")
        do { try text.write(to: file, atomically: true, encoding: .utf8) } catch {
            call.reject(error.localizedDescription, "failed")
            return
        }
        let record = remembered(name) ?? CKRecord(recordType: ICloudPlugin.recordType, recordID: CKRecord.ID(recordName: name))
        record[ICloudPlugin.field] = CKAsset(fileURL: file)
        cloud.privateCloudDatabase.save(record) { [weak self] saved, error in
            try? FileManager.default.removeItem(at: file)
            if let error = error {
                self?.remember(nil, name)
                ICloudPlugin.reject(call, error)
                return
            }
            self?.remember(saved, name)
            call.resolve()
        }
    }

    private static func reject(_ call: CAPPluginCall, _ error: Error) {
        let code: String
        switch (error as? CKError)?.code {
        case .notAuthenticated?: code = "no-account"
        case .quotaExceeded?: code = "full"
        case .serverRecordChanged?: code = "changed"
        case .networkFailure?, .networkUnavailable?, .serviceUnavailable?, .requestRateLimited?, .zoneBusy?: code = "network"
        default: code = "failed"
        }
        call.reject(error.localizedDescription, code)
    }
}

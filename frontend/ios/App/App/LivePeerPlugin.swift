import Capacitor
import CoreBluetooth
import Foundation

/**
 * Compete live (2.16.4, lib/compete-live.js, the same calls as LivePeerPlugin.java): finds the
 * phone held against this one over Bluetooth LE. start({ uuid }) broadcasts the random service
 * UUID this phone picked and listens for others that start with the same MAGIC; every one heard
 * goes to the page as 'peer' { uuid, rssi }, and the page decides which is close enough. No name,
 * no connection. iOS only broadcasts while the app is in front, so both people keep the screen open.
 */
@objc(LivePeerPlugin)
public class LivePeerPlugin: CAPPlugin, CAPBridgedPlugin, CBCentralManagerDelegate, CBPeripheralManagerDelegate {
    public let identifier = "LivePeerPlugin"
    public let jsName = "LivePeer"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "status", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "start", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "stop", returnType: CAPPluginReturnPromise),
    ]
    static let magic = "f17c0de5"

    private var central: CBCentralManager?
    private var peripheral: CBPeripheralManager?
    private var uuid: CBUUID?
    private var pending: CAPPluginCall?

    @objc func status(_ call: CAPPluginCall) {
        let auth = CBManager.authorization
        let state = central?.state
        call.resolve([
            "ble": true,
            "on": state == nil ? true : state == .poweredOn,
            "advertise": true,
            "permission": auth == .allowedAlways ? "granted" : auth == .notDetermined ? "prompt" : "denied",
        ])
    }

    @objc func start(_ call: CAPPluginCall) {
        let raw = (call.getString("uuid") ?? "").lowercased()
        guard raw.replacingOccurrences(of: "-", with: "").hasPrefix(LivePeerPlugin.magic), UUID(uuidString: raw) != nil else {
            call.reject("bad uuid"); return
        }
        DispatchQueue.main.async {
            self.stopAll()
            self.uuid = CBUUID(string: raw)
            self.pending = call
            // Creating the managers asks for Bluetooth the first time; both report back in didUpdateState.
            self.central = CBCentralManager(delegate: self, queue: nil)
            self.peripheral = CBPeripheralManager(delegate: self, queue: nil)
        }
    }

    @objc func stop(_ call: CAPPluginCall) {
        DispatchQueue.main.async { self.stopAll(); call.resolve() }
    }

    private func stopAll() {
        central?.stopScan(); peripheral?.stopAdvertising()
        central?.delegate = nil; peripheral?.delegate = nil
        central = nil; peripheral = nil; uuid = nil
    }

    private func fail(_ code: String) {
        pending?.reject(code, code); pending = nil
        stopAll()
    }

    public func centralManagerDidUpdateState(_ c: CBCentralManager) {
        switch c.state {
        case .poweredOn:
            c.scanForPeripherals(withServices: nil, options: [CBCentralManagerScanOptionAllowDuplicatesKey: true])
            pending?.resolve(["advertising": true]); pending = nil
        case .unauthorized: fail("permission")
        case .poweredOff, .unsupported: fail("off")
        default: break
        }
    }

    public func peripheralManagerDidUpdateState(_ p: CBPeripheralManager) {
        if p.state == .poweredOn, let id = uuid {
            p.startAdvertising([CBAdvertisementDataServiceUUIDsKey: [id]])
        }
    }

    public func centralManager(_ c: CBCentralManager, didDiscover peripheral: CBPeripheral, advertisementData: [String: Any], rssi RSSI: NSNumber) {
        let ids = ((advertisementData[CBAdvertisementDataServiceUUIDsKey] as? [CBUUID]) ?? [])
            + ((advertisementData[CBAdvertisementDataOverflowServiceUUIDsKey] as? [CBUUID]) ?? [])
        for id in ids {
            let s = id.uuidString.lowercased()
            if s.hasPrefix(LivePeerPlugin.magic), s != uuid?.uuidString.lowercased() {
                notifyListeners("peer", data: ["uuid": s, "rssi": RSSI.intValue])
            }
        }
    }

    override public func load() {
        NotificationCenter.default.addObserver(self, selector: #selector(background), name: UIApplication.didEnterBackgroundNotification, object: nil)
    }
    @objc private func background() { DispatchQueue.main.async { self.stopAll() } }
}

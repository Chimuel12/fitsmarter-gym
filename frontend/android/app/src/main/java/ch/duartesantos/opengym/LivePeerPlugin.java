package ch.duartesantos.opengym;

import android.Manifest;
import android.bluetooth.BluetoothAdapter;
import android.bluetooth.BluetoothManager;
import android.bluetooth.le.AdvertiseCallback;
import android.bluetooth.le.AdvertiseData;
import android.bluetooth.le.AdvertiseSettings;
import android.bluetooth.le.BluetoothLeAdvertiser;
import android.bluetooth.le.BluetoothLeScanner;
import android.bluetooth.le.ScanCallback;
import android.bluetooth.le.ScanRecord;
import android.bluetooth.le.ScanResult;
import android.bluetooth.le.ScanSettings;
import android.content.Context;
import android.os.Build;
import android.os.ParcelUuid;

import com.getcapacitor.JSObject;
import com.getcapacitor.PermissionState;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;

import java.util.List;
import java.util.Locale;
import java.util.UUID;

/**
 * Compete live (2.16.4, lib/compete-live.js, the same calls as LivePeerPlugin.swift): finds the
 * phone held against this one over Bluetooth LE. start({ uuid }) broadcasts the random service
 * UUID this phone picked and listens for others that start with the same MAGIC; every one heard
 * goes to the page as 'peer' { uuid, rssi }, and the page decides which is close enough. Nothing
 * else is sent: no name, no device address, no connection. stop() ends both; so does leaving the
 * screen (handleOnPause).
 *
 * Android 12 and later ask for "Nearby devices" (scan with neverForLocation, advertise); before
 * that a Bluetooth scan needs the location permission.
 */
@CapacitorPlugin(
    name = "LivePeer",
    permissions = {
        @Permission(alias = "nearby", strings = { Manifest.permission.BLUETOOTH_SCAN, Manifest.permission.BLUETOOTH_ADVERTISE, Manifest.permission.BLUETOOTH_CONNECT }),
        @Permission(alias = "location", strings = { Manifest.permission.ACCESS_FINE_LOCATION }),
    }
)
public class LivePeerPlugin extends Plugin {
    static final String MAGIC = "f17c0de5";

    private BluetoothLeAdvertiser advertiser;
    private BluetoothLeScanner scanner;
    private AdvertiseCallback advertising;
    private ScanCallback scanning;

    private String alias() { return Build.VERSION.SDK_INT >= 31 ? "nearby" : "location"; }

    private BluetoothAdapter adapter() {
        BluetoothManager m = (BluetoothManager) getContext().getSystemService(Context.BLUETOOTH_SERVICE);
        return m == null ? null : m.getAdapter();
    }

    /** { ble, on, advertise, permission }: whether this phone can take part at all, and now. */
    @PluginMethod
    public void status(PluginCall call) {
        BluetoothAdapter a = adapter();
        JSObject r = new JSObject();
        boolean ble = a != null && getContext().getPackageManager().hasSystemFeature("android.hardware.bluetooth_le");
        r.put("ble", ble);
        r.put("on", ble && a.isEnabled());
        r.put("advertise", ble && a.isEnabled() && a.isMultipleAdvertisementSupported());
        r.put("permission", getPermissionState(alias()) == PermissionState.GRANTED ? "granted" : "prompt");
        call.resolve(r);
    }

    @PluginMethod
    public void start(PluginCall call) {
        String uuid = call.getString("uuid", "");
        if (uuid == null || !uuid.toLowerCase(Locale.ROOT).replace("-", "").matches(MAGIC + "[0-9a-f]{24}")) { call.reject("bad uuid"); return; }
        if (getPermissionState(alias()) != PermissionState.GRANTED) { requestPermissionForAlias(alias(), call, "afterPermission"); return; }
        begin(call);
    }

    @PermissionCallback
    private void afterPermission(PluginCall call) {
        if (getPermissionState(alias()) != PermissionState.GRANTED) { call.reject("permission", "permission"); return; }
        begin(call);
    }

    @SuppressWarnings("MissingPermission")
    private void begin(PluginCall call) {
        stopAll();
        BluetoothAdapter a = adapter();
        if (a == null || !a.isEnabled()) { call.reject("bluetooth off", "off"); return; }
        UUID uuid = UUID.fromString(call.getString("uuid"));
        try {
            advertiser = a.getBluetoothLeAdvertiser();
            if (advertiser != null) {
                AdvertiseSettings settings = new AdvertiseSettings.Builder()
                    .setAdvertiseMode(AdvertiseSettings.ADVERTISE_MODE_LOW_LATENCY)
                    .setTxPowerLevel(AdvertiseSettings.ADVERTISE_TX_POWER_MEDIUM)
                    .setConnectable(false).setTimeout(0).build();
                AdvertiseData data = new AdvertiseData.Builder()
                    .setIncludeDeviceName(false).setIncludeTxPowerLevel(false)
                    .addServiceUuid(new ParcelUuid(uuid)).build();
                advertising = new AdvertiseCallback() {
                    @Override public void onStartFailure(int errorCode) {
                        JSObject e = new JSObject(); e.put("error", "advertise " + errorCode); notifyListeners("error", e);
                    }
                };
                advertiser.startAdvertising(settings, data, advertising);
            }
            scanner = a.getBluetoothLeScanner();
            if (scanner == null) { stopAll(); call.reject("no scanner", "off"); return; }
            scanning = new ScanCallback() {
                @Override public void onScanResult(int type, ScanResult result) { heard(result); }
                @Override public void onBatchScanResults(List<ScanResult> results) { for (ScanResult r : results) heard(r); }
                @Override public void onScanFailed(int errorCode) {
                    JSObject e = new JSObject(); e.put("error", "scan " + errorCode); notifyListeners("error", e);
                }
            };
            // No hardware filter: some phones drop masked UUID filters; the screen is on anyway.
            scanner.startScan(null, new ScanSettings.Builder().setScanMode(ScanSettings.SCAN_MODE_LOW_LATENCY).build(), scanning);
        } catch (SecurityException e) {
            stopAll(); call.reject("permission", "permission"); return;
        }
        JSObject r = new JSObject();
        r.put("advertising", advertiser != null);
        call.resolve(r);
    }

    private void heard(ScanResult result) {
        ScanRecord rec = result.getScanRecord();
        List<ParcelUuid> ids = rec == null ? null : rec.getServiceUuids();
        if (ids == null) return;
        for (ParcelUuid p : ids) {
            String s = p.getUuid().toString().toLowerCase(Locale.ROOT);
            if (!s.startsWith(MAGIC)) continue;
            JSObject o = new JSObject();
            o.put("uuid", s);
            o.put("rssi", result.getRssi());
            notifyListeners("peer", o);
        }
    }

    @PluginMethod
    public void stop(PluginCall call) { stopAll(); call.resolve(); }

    @SuppressWarnings("MissingPermission")
    private void stopAll() {
        try { if (advertiser != null && advertising != null) advertiser.stopAdvertising(advertising); } catch (Exception ignored) { }
        try { if (scanner != null && scanning != null) scanner.stopScan(scanning); } catch (Exception ignored) { }
        advertising = null; scanning = null; advertiser = null; scanner = null;
    }

    @Override
    protected void handleOnPause() { stopAll(); super.handleOnPause(); }

    @Override
    protected void handleOnDestroy() { stopAll(); super.handleOnDestroy(); }
}

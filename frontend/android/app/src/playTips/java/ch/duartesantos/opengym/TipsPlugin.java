package ch.duartesantos.opengym;

import androidx.annotation.NonNull;
import androidx.annotation.Nullable;
import com.android.billingclient.api.BillingClient;
import com.android.billingclient.api.BillingClient.BillingResponseCode;
import com.android.billingclient.api.BillingClientStateListener;
import com.android.billingclient.api.BillingFlowParams;
import com.android.billingclient.api.BillingResult;
import com.android.billingclient.api.ConsumeParams;
import com.android.billingclient.api.PendingPurchasesParams;
import com.android.billingclient.api.ProductDetails;
import com.android.billingclient.api.Purchase;
import com.android.billingclient.api.PurchasesUpdatedListener;
import com.android.billingclient.api.QueryProductDetailsParams;
import com.android.billingclient.api.QueryPurchasesParams;
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.util.ArrayList;
import java.util.Collections;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

/**
 * Tips through Google Play Billing (lib/tips.js). One-time products that are consumed as soon as
 * they are paid, so the same tip can be given again; Google refunds a purchase nobody consumed or
 * acknowledged within three days. A tip that was paid later (cash, a parent's approval) or while
 * the app was closed is consumed the next time the page asks for the products.
 * Everything runs on the main thread. Nothing connects to Play before products() is called.
 */
@CapacitorPlugin(name = "Tips")
public class TipsPlugin extends Plugin implements PurchasesUpdatedListener {
    private BillingClient client;
    private final Map<String, ProductDetails> details = new HashMap<>();
    private PluginCall buying;

    private void main(Runnable r) {
        getBridge().executeOnMainThread(r);
    }

    private static boolean ok(BillingResult r) {
        return r.getResponseCode() == BillingResponseCode.OK;
    }

    private void connected(PluginCall call, Runnable then) {
        if (client == null) {
            client = BillingClient.newBuilder(getContext())
                    .setListener(this)
                    .enablePendingPurchases(PendingPurchasesParams.newBuilder().enableOneTimeProducts().build())
                    .build();
        }
        if (client.isReady()) {
            then.run();
            return;
        }
        final boolean[] answered = { false };
        client.startConnection(new BillingClientStateListener() {
            @Override
            public void onBillingSetupFinished(@NonNull BillingResult r) {
                main(() -> {
                    if (answered[0]) return;
                    answered[0] = true;
                    if (ok(r)) then.run();
                    else call.reject("billing unavailable: " + r.getResponseCode());
                });
            }

            @Override
            public void onBillingServiceDisconnected() {
                main(() -> {
                    if (answered[0]) return;
                    answered[0] = true;
                    call.reject("billing disconnected");
                });
            }
        });
    }

    @PluginMethod
    public void products(PluginCall call) {
        final List<QueryProductDetailsParams.Product> wanted = new ArrayList<>();
        try {
            JSArray ids = call.getArray("ids");
            for (int i = 0; ids != null && i < ids.length(); i++) {
                wanted.add(QueryProductDetailsParams.Product.newBuilder()
                        .setProductId(ids.getString(i)).setProductType(BillingClient.ProductType.INAPP).build());
            }
        } catch (org.json.JSONException e) {
            call.reject("bad ids");
            return;
        }
        if (wanted.isEmpty()) {
            call.reject("ids are required");
            return;
        }
        main(() -> connected(call, () -> {
            if (client == null) return;
            consumeLeftovers();
            client.queryProductDetailsAsync(QueryProductDetailsParams.newBuilder().setProductList(wanted).build(), (r, found) -> main(() -> {
                if (!ok(r)) {
                    call.reject("no products: " + r.getResponseCode());
                    return;
                }
                JSArray out = new JSArray();
                for (ProductDetails d : found.getProductDetailsList()) {
                    ProductDetails.OneTimePurchaseOfferDetails offer = d.getOneTimePurchaseOfferDetails();
                    if (offer == null) continue;
                    details.put(d.getProductId(), d);
                    JSObject o = new JSObject();
                    o.put("id", d.getProductId());
                    o.put("price", offer.getFormattedPrice());
                    out.put(o);
                }
                JSObject res = new JSObject();
                res.put("products", out);
                call.resolve(res);
            }));
        }));
    }

    @PluginMethod
    public void buy(PluginCall call) {
        final String id = call.getString("id", "");
        main(() -> {
            ProductDetails d = details.get(id);
            if (d == null || buying != null) {
                call.reject(d == null ? "unknown product" : "a purchase is already open");
                return;
            }
            connected(call, () -> {
                BillingFlowParams.ProductDetailsParams.Builder item =
                        BillingFlowParams.ProductDetailsParams.newBuilder().setProductDetails(d);
                ProductDetails.OneTimePurchaseOfferDetails offer = d.getOneTimePurchaseOfferDetails();
                if (offer != null && offer.getOfferToken() != null) item.setOfferToken(offer.getOfferToken());
                buying = call;
                BillingResult r = client.launchBillingFlow(getActivity(), BillingFlowParams.newBuilder()
                        .setProductDetailsParamsList(Collections.singletonList(item.build())).build());
                if (!ok(r) && buying == call) {
                    buying = null;
                    call.reject("payment sheet not shown: " + r.getResponseCode());
                }
            });
        });
    }

    @Override
    public void onPurchasesUpdated(@NonNull BillingResult r, @Nullable List<Purchase> purchases) {
        main(() -> {
            final PluginCall call = buying;
            buying = null;
            if (!ok(r) || purchases == null || purchases.isEmpty()) {
                // An earlier tip that was paid but never consumed blocks the same one: clear it.
                if (r.getResponseCode() == BillingResponseCode.ITEM_ALREADY_OWNED) consumeLeftovers();
                if (call == null) return;
                if (r.getResponseCode() == BillingResponseCode.USER_CANCELED) answer(call, "cancelled");
                else call.reject("not paid: " + r.getResponseCode());
                return;
            }
            boolean paid = false;
            for (Purchase p : purchases) {
                if (p.getPurchaseState() == Purchase.PurchaseState.PURCHASED) {
                    paid = true;
                    consume(p);
                }
            }
            if (call != null) answer(call, paid ? "done" : "pending");
        });
    }

    private void consumeLeftovers() {
        if (client == null) return;
        client.queryPurchasesAsync(QueryPurchasesParams.newBuilder().setProductType(BillingClient.ProductType.INAPP).build(), (r, list) -> main(() -> {
            if (!ok(r)) return;
            for (Purchase p : list) if (p.getPurchaseState() == Purchase.PurchaseState.PURCHASED) consume(p);
        }));
    }

    // A failed consume is tried again from consumeLeftovers the next time the page opens.
    private void consume(Purchase p) {
        if (client == null) return;
        client.consumeAsync(ConsumeParams.newBuilder().setPurchaseToken(p.getPurchaseToken()).build(), (r, token) -> {});
    }

    private static void answer(PluginCall call, String status) {
        JSObject o = new JSObject();
        o.put("status", status);
        call.resolve(o);
    }

    @Override
    protected void handleOnDestroy() {
        if (client != null) client.endConnection();
        client = null;
        super.handleOnDestroy();
    }
}

package ch.duartesantos.opengym;

import android.app.Activity;
import android.content.Intent;
import android.content.IntentSender;
import android.os.CancellationSignal;
import android.util.Log;
import androidx.activity.result.ActivityResult;
import androidx.activity.result.ActivityResultLauncher;
import androidx.activity.result.IntentSenderRequest;
import androidx.activity.result.contract.ActivityResultContracts;
import com.google.android.gms.common.api.ApiException;
import com.getcapacitor.JSArray;
import com.google.android.gms.auth.api.identity.AuthorizationRequest;
import com.google.android.gms.auth.api.identity.AuthorizationResult;
import com.google.android.gms.auth.api.identity.Identity;
import com.google.android.gms.common.api.Scope;
import java.util.ArrayList;
import java.util.List;
import androidx.core.content.ContextCompat;
import androidx.credentials.Credential;
import androidx.credentials.CredentialManager;
import androidx.credentials.CredentialManagerCallback;
import androidx.credentials.CustomCredential;
import androidx.credentials.GetCredentialRequest;
import androidx.credentials.GetCredentialResponse;
import androidx.credentials.exceptions.GetCredentialCancellationException;
import androidx.credentials.exceptions.GetCredentialException;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.google.android.libraries.identity.googleid.GetSignInWithGoogleOption;
import com.google.android.libraries.identity.googleid.GoogleIdTokenCredential;

/**
 * FitSmarter: "Continue with Google" in the Android app. Google refuses its sign-in page inside a
 * WebView, so the phone's own account picker (Credential Manager) signs in and hands the page a
 * Google ID token, which src/fitsmarter/compete.js passes to Firebase (signInWithCredential).
 *
 * Usage from JS:
 *   const G = registerPlugin('GoogleSignIn');
 *   const { idToken } = await G.signIn({ clientId: '<web client id>' }); // rejects 'cancelled' or 'failed'
 *   const { accessToken, email } = await G.authorize({ scopes: ['https://www.googleapis.com/auth/drive.file'], interactive: true })
 *     // Google Drive for the sync (src/fitsmarter/drive.js). Asks once; after that it answers
 *     // without any screen, so the sync runs on its own. interactive: false rejects 'needs-consent'.
 */
@CapacitorPlugin(name = "GoogleSignIn", requestCodes = { GoogleSignInPlugin.AUTH_REQ })
public class GoogleSignInPlugin extends Plugin {

    @PluginMethod
    public void signIn(PluginCall call) {
        String clientId = call.getString("clientId");
        if (clientId == null || clientId.isEmpty()) { call.reject("clientId missing", "failed"); return; }
        GetCredentialRequest request = new GetCredentialRequest.Builder()
            .addCredentialOption(new GetSignInWithGoogleOption.Builder(clientId).build())
            .build();
        CredentialManager.create(getContext()).getCredentialAsync(getActivity(), request, new CancellationSignal(),
            ContextCompat.getMainExecutor(getContext()),
            new CredentialManagerCallback<GetCredentialResponse, GetCredentialException>() {
                @Override
                public void onResult(GetCredentialResponse result) {
                    Credential c = result.getCredential();
                    if (c instanceof CustomCredential && GoogleIdTokenCredential.TYPE_GOOGLE_ID_TOKEN_CREDENTIAL.equals(c.getType())) {
                        try {
                            GoogleIdTokenCredential g = GoogleIdTokenCredential.createFrom(c.getData());
                            JSObject ret = new JSObject();
                            ret.put("idToken", g.getIdToken());
                            ret.put("name", g.getDisplayName());
                            call.resolve(ret);
                        } catch (Exception e) { call.reject(String.valueOf(e.getMessage()), "failed"); }
                    } else call.reject("unexpected credential", "failed");
                }
                @Override
                public void onError(GetCredentialException e) {
                    call.reject(String.valueOf(e.getMessage()), e instanceof GetCredentialCancellationException ? "cancelled" : "failed");
                }
            });
    }

    static final int AUTH_REQ = 0x5157;
    private static final String TAG = "FitSmarterGoogle";
    private PluginCall pendingAuth;
    private ActivityResultLauncher<IntentSenderRequest> consent;

    // Google's Drive permission screen is opened with the activity-result API (registered here,
    // while the app starts), so its answer always comes back to this plugin.
    @Override
    public void load() {
        try {
            consent = getActivity().registerForActivityResult(new ActivityResultContracts.StartIntentSenderForResult(), this::onConsent);
        } catch (Exception e) { Log.w(TAG, "consent launcher", e); }
    }

    @PluginMethod
    public void authorize(PluginCall call) {
        JSArray arr = call.getArray("scopes");
        List<Scope> scopes = new ArrayList<>();
        try { for (Object o : arr.toList()) scopes.add(new Scope(String.valueOf(o))); } catch (Exception e) { call.reject("bad scopes", "failed"); return; }
        boolean interactive = call.getBoolean("interactive", true);
        Activity act = getActivity();
        Identity.getAuthorizationClient(act)
            .authorize(AuthorizationRequest.builder().setRequestedScopes(scopes).build())
            .addOnSuccessListener(res -> {
                if (res.hasResolution()) {
                    if (!interactive) { call.reject("consent needed", "needs-consent"); return; }
                    if (pendingAuth != null) pendingAuth.reject("replaced by a new request", "failed");
                    pendingAuth = call;
                    try {
                        IntentSender sender = res.getPendingIntent().getIntentSender();
                        if (consent != null) consent.launch(new IntentSenderRequest.Builder(sender).build());
                        else act.startIntentSenderForResult(sender, AUTH_REQ, null, 0, 0, 0);
                    } catch (Exception e) { pendingAuth = null; call.reject("could not open Google's screen: " + e.getMessage(), "failed"); }
                } else resolveAuth(call, res);
            })
            .addOnFailureListener(e -> call.reject(describe(e), "failed"));
    }

    private void onConsent(ActivityResult r) { finishConsent(r.getResultCode(), r.getData()); }

    @Override
    protected void handleOnActivityResult(int requestCode, int resultCode, Intent data) {
        super.handleOnActivityResult(requestCode, resultCode, data);
        if (requestCode == AUTH_REQ) finishConsent(resultCode, data);
    }

    private void finishConsent(int resultCode, Intent data) {
        PluginCall call = pendingAuth;
        pendingAuth = null;
        if (call == null) return;
        Log.i(TAG, "consent result " + resultCode + (data == null ? " (no data)" : ""));
        // Google may close its screen with an error instead of an answer: read it either way, so
        // the app can say what happened instead of treating it as "cancelled".
        if (data != null) {
            try { resolveAuth(call, Identity.getAuthorizationClient(getActivity()).getAuthorizationResultFromIntent(data)); return; }
            catch (Exception e) {
                if (resultCode == Activity.RESULT_OK) { call.reject(describe(e), "failed"); return; }
                if (!(e instanceof ApiException && ((ApiException) e).getStatusCode() == 16)) { call.reject(describe(e), "failed"); return; }
            }
        }
        if (resultCode == Activity.RESULT_OK) call.reject("Google gave no answer", "failed");
        else call.reject("Google closed the permission screen", "cancelled");
    }

    private static String describe(Exception e) {
        if (e instanceof ApiException) {
            ApiException a = (ApiException) e;
            return "Google error " + a.getStatusCode() + (a.getMessage() != null ? " (" + a.getMessage() + ")" : "");
        }
        return String.valueOf(e.getMessage());
    }

    private void resolveAuth(PluginCall call, AuthorizationResult res) {
        if (res.getAccessToken() == null) { call.reject("Google gave no Drive key", "failed"); return; }
        JSObject ret = new JSObject();
        ret.put("accessToken", res.getAccessToken());
        if (res.toGoogleSignInAccount() != null) ret.put("email", res.toGoogleSignInAccount().getEmail());
        call.resolve(ret);
    }
}

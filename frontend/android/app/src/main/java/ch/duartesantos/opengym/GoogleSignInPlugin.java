package ch.duartesantos.opengym;

import android.app.Activity;
import android.content.Intent;
import android.content.IntentSender;
import android.accounts.Account;
import android.os.CancellationSignal;
import android.os.Handler;
import android.os.Looper;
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

    // Each step of the Drive permission, sent to the page (event "authLog") so the Drive screen
    // can show where it is and where it stopped.
    private void trace(String msg) {
        Log.i(TAG, msg);
        JSObject o = new JSObject();
        o.put("msg", msg);
        notifyListeners("authLog", o);
    }

    @PluginMethod
    public void authorize(PluginCall call) {
        JSArray arr = call.getArray("scopes");
        List<Scope> scopes = new ArrayList<>();
        try { for (Object o : arr.toList()) scopes.add(new Scope(String.valueOf(o))); } catch (Exception e) { call.reject("bad scopes", "failed"); return; }
        boolean interactive = call.getBoolean("interactive", true);
        String email = call.getString("email", "");
        Activity act = getActivity();
        AuthorizationRequest.Builder req = AuthorizationRequest.builder().setRequestedScopes(scopes);
        // the account already chosen for Compete: Google does not ask which one a second time
        if (email != null && email.contains("@")) req.setAccount(new Account(email, "com.google"));
        trace("asking Google for Drive" + (email != null && email.contains("@") ? " for " + email : "") + (interactive ? "" : " (silent)"));
        final boolean[] answered = { false };
        // Google's service has to answer this first step quickly (no screen yet); past 30 s it is stuck.
        new Handler(Looper.getMainLooper()).postDelayed(() -> {
            if (answered[0]) return;
            answered[0] = true;
            trace("no answer from Google Play services after 30 s");
            call.reject("Google Play services did not answer", "timeout");
        }, 30000);
        Identity.getAuthorizationClient(act)
            .authorize(req.build())
            .addOnSuccessListener(res -> {
                if (answered[0]) return;
                answered[0] = true;
                if (res.hasResolution()) {
                    trace("Google wants to ask you (account or permission screen)");
                    if (!interactive) { call.reject("consent needed", "needs-consent"); return; }
                    if (pendingAuth != null) pendingAuth.reject("replaced by a new request", "failed");
                    pendingAuth = call;
                    try {
                        IntentSender sender = res.getPendingIntent().getIntentSender();
                        if (consent != null) consent.launch(new IntentSenderRequest.Builder(sender).build());
                        else act.startIntentSenderForResult(sender, AUTH_REQ, null, 0, 0, 0);
                        trace("Google's screen opened");
                    } catch (Exception e) { pendingAuth = null; trace("could not open Google's screen: " + e); call.reject("could not open Google's screen: " + e.getMessage(), "failed"); }
                } else { trace("Drive already allowed, key received"); resolveAuth(call, res); }
            })
            .addOnFailureListener(e -> {
                if (answered[0]) return;
                answered[0] = true;
                trace("Google refused: " + describe(e));
                call.reject(describe(e), "failed");
            });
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
        trace("Google's screen closed, result " + resultCode + (data == null ? " (no data)" : ""));
        // Google may close its screen with an error instead of an answer: read it either way, so
        // the app can say what happened instead of treating it as "cancelled".
        if (data != null) {
            try { resolveAuth(call, Identity.getAuthorizationClient(getActivity()).getAuthorizationResultFromIntent(data)); return; }
            catch (Exception e) {
                trace("Google's answer: " + describe(e));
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

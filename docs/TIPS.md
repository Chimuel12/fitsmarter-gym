# Tips

"Support FitSmarter" in Settings, About: a tip that unlocks nothing and can be given again. **It is
off.** A build made without `VITE_TIPS=1` shows nothing, and the Play build then has no billing
library and no billing permission.

| Build | How a tip is paid |
|---|---|
| Google Play | Google Play Billing (`TipsPlugin.java` in `src/playTips`) |
| App Store | In-App Purchase, StoreKit 2 (`TipsPlugin.swift`) |
| APK from GitHub, web | A link to the page in `VITE_TIP_URL` (https). No address, no row |
| F-Droid, Offline | Never |

## Before turning it on

1. **The exercise media.** They are Gym visual's, and [NOTICE.md](../NOTICE.md) lets only a
   non-commercial fork keep them. Get their written permission, or replace the media.
2. **The products.** Create these three ids in Play Console (one-time products) and in App Store
   Connect (consumables), and set the prices there: `fitsmarter_tip_small`,
   `fitsmarter_tip_medium`, `fitsmarter_tip_large`. The app shows only those the store returns.
3. **The accounts.** Bank and tax details in both consoles, and Apple's paid apps agreement.
4. **The rules.** Read both stores' current payment policies. Call it a tip, not a donation.
5. **A test purchase** on a real phone: a licence tester on Google Play, a sandbox account on iOS.

## Turning it on

Set `VITE_TIPS=1` for the whole build. The page and Gradle read the same variable, so set it for
both `npm run build:mobile` and `./gradlew`:

```bash
export VITE_TIPS=1
```

Set `VITE_TIP_URL` only for the web and the APK. A store build ignores it.

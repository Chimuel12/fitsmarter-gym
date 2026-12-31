# FitSmarter in the App Store: what to enter

The texts are in `fastlane/metadata/ios/<language>/` (English, Spanish, German), one file per field of
App Store Connect. Nothing here is submitted by itself.

## App

| Field | Value |
|---|---|
| Bundle id | `com.fitsmarter.app` |
| Category | Health & Fitness |
| Price | Free |
| Privacy policy | https://chimuel12.github.io/fitsmarter-gym/privacy.html |
| Support | https://chimuel12.github.io/fitsmarter-gym/support.html |
| Copyright | 2026 Paolo Bertini |

Both pages go online when the branch is merged into `main`. The name is only certain once App Store
Connect accepts it.

## App Privacy answers

"Do you or your third-party partners collect data from this app?" **Yes.** Only with features the user
turns on. Nothing is used for tracking.

| Data type | Why it counts | Purpose | Linked |
|---|---|---|---|
| Health | AI connector: weigh-ins, measurements, sleep, heart rate, steps | App functionality | Yes |
| Fitness | AI connector: workouts and plan. Shared link: that workout | App functionality | Yes |
| Name | Shared link: the name on the picture, if set | App functionality | Yes |
| Other user content | AI connector: workout and day notes | App functionality | Yes |

- "Linked: yes" is the careful answer. The connector keeps no name or email, but one person's training
  under one private link is personal data under the GDPR.
- Not declared: Live (end-to-end encrypted, our server cannot read it and deletes it after a day), the
  user's own OneDrive, and tips (Apple takes the payment). Apple's page does not mention encrypted data
  explicitly; this follows its definition, data the developer can access.
- `frontend/ios/App/App/PrivacyInfo.xcprivacy` says the same. Change both together.

## Notes for the reviewer

> FitSmarter needs no account and no sign-in. Skip the tour to open the app.
> Apple Health is optional: Settings, Cloud & AI, Apple Health. To see a session from another app come in,
> add a workout in the Health app and open FitSmarter again.
> Live needs two iPhones: open the Live tab on both and hold them together, or use the QR code. Bluetooth
> is only used to find the other phone. A person can be reported and disconnected from the menu on Live.
> Before anything is sent to an AI the app lists the data and the company and asks for permission; "Stop sharing" in
> Settings, Cloud & AI withdraws it.
> Location is only used for the optional gym reminder and stays on the phone.
> Tips are voluntary and unlock nothing.

Leave out the tips line if the build has no tips.

## Screenshots

In `fastlane/screenshots/en-US/`, four for the iPhone (1206 x 2622) and four for the 13-inch iPad
(2064 x 2752), the two sizes Apple asks for. The app supports both. They show sample data
(`frontend/src/lib/demoSeed.js`) and none of Gym visual's pictures, so the exercises in the workout are
custom ones. The iPad was checked in the simulator, upright and on its side, not on a real one.

## Before submitting

- [ ] **Licences.** Written permission from Gym visual that covers FitSmarter and tips, and from openGym's
      copyright holder. The app and `NOTICE.md` still say the media is licensed for openGym only.
- [ ] **Report on Live.** Build with `VITE_IDEAS_TO` set, or Live has no "Report".
- [ ] **Trader status (EU).** App Store Connect asks. In-app purchases are a sign of being a trader, and a trader's
      address, phone number and email are shown publicly in the EU.
- [ ] **Agreements, bank and tax** in App Store Connect, and the tip products (TIPS.md).
- [ ] **Two real iPhones** for Live, and a sandbox purchase.

The app package has no Apple Watch app or widgets, so the texts do not mention them.

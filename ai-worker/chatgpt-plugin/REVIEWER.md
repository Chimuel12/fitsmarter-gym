# Reviewer access (paste into the dashboard's review details)

FitSmarter has no accounts: people sign in with a code from the app. For review there is a fixed
code (the `REVIEW_CODE` Worker secret, never in this repository).

1. Connect FitSmarter. The FitSmarter sign-in page opens.
2. Type the review code and press Connect. No phone, email or second factor is needed.

It opens a sample account with made-up training: 3 routines, 18 workouts, body weight,
measurements and daily check-ins. Every sign-in gets a fresh, separate sample. On this account the
server applies changes to the sample itself, because there is no phone behind it, and each answer
says "sample account". For real users the FitSmarter app applies the change.

The same page also has a "Try with sample data" button that opens the sample account without a code.

# Xperienze

**Life is short. Xperienze it.**

Xperienze is an event ticketing dashboard for conferences, festivals, sports, classes, community gatherings and more.

- Website: https://xperienze.co.ke
- GitHub Pages preview: https://taitatowett.github.io/tiqo/

## Preview

The dashboard includes event management, attendee ticket counts, and public event pages with Google Maps directions. Public event names open ticket pages. The static website is published to GitHub Pages; payment API routes run separately on Vercel.

The GitHub Pages workflow publishes the static site from `main` or `master`. The `CNAME` file sets the custom domain for GitHub Pages. In HostAfrica DNS, point the apex domain to GitHub Pages using the current A and AAAA records GitHub documents, then add `www` as a CNAME to `taitatowett.github.io`. GitHub Pages must also have the custom domain enabled for the repository and HTTPS enabled after DNS verification.

## Production requirements

### Firebase organizer accounts and shared events

1. Create a Firebase web app and copy its web configuration into `firebase-config.js`. That web config is public; restrict its API key to the production domains.
2. Enable Google and Phone providers in Firebase Authentication. Add `xperienze.co.ke` and the GitHub Pages hostname to Firebase's authorized domains. Configure the SMS region policy for the numbers you will support.
3. Create a Cloud Firestore database with ID `default` and deploy the included rules with `firebase deploy --only firestore:rules`.
4. Deploy the site, then test Google sign-in, phone verification, event creation and public event links on the authorized HTTPS domain.

The rules make event details public and restrict event writes to signed-in users with a verified Google email or Firebase-verified phone. Keep attendee details and payment data out of public event documents.

### PayHero M-Pesa checkout

GitHub Pages serves the static frontend; it cannot run server-side payment code. The Vercel project at `https://xperienze.vercel.app` serves the routes in `api/`. The frontend calls that API origin from `paymentApiBaseUrl` in `firebase-config.js`. PayHero credentials must stay in the `xperienze` Vercel project environment variables and must never be added to browser code or Git.

Set these values as private environment variables in Vercel:

- `PAYHERO_USERNAME`
- `PAYHERO_PASSWORD`
- `PAYHERO_ACCOUNT_ID=15304`
- `PAYHERO_CHANNEL_ID=16914`
- `SITE_URL=https://xperienze.co.ke`
- `PAYHERO_CALLBACK_URL=https://xperienze.vercel.app/api/payhero-callback`
- `PAYMENT_ALERT_EMAIL=xperienzetickets@gmail.com`
- `RESEND_API_KEY` and `EMAIL_FROM` (used for organizer/payment alerts)
- `UPSTASH_REDIS_REST_URL`
- `UPSTASH_REDIS_REST_TOKEN`

The API verifies that channel `16914` is active and belongs to account `15304` before starting an M-Pesa STK push. Payment status is reconciled with PayHero before the UI confirms payment. Upstash Redis stores rate limits, pending payment state, and the organizer settlement ledger. The PayHero endpoint configured here handles M-Pesa STK payments; card payments are not enabled by this integration.

### Organizer withdrawals

The Payments view shows an organizer's available balance from PayHero-confirmed ticket payments and accepts withdrawal requests to M-Pesa, a bank account, or an M-Pesa till. New successful ticket settlements are recorded once in Upstash Redis and remain available for later balance calculations. Each request reserves the gross amount and displays the 5% XPERIENZE service fee retained by the platform and the organizer's net payout. Requests are marked `pending_review` and are sent to `PAYMENT_ALERT_EMAIL` for platform processing; the current PayHero API integration does not expose a documented payout endpoint for automatic organizer disbursements. Configure `RESEND_API_KEY`, `EMAIL_FROM`, and `PAYMENT_ALERT_EMAIL` for request notifications. Legacy payment records that expired before the ledger was added cannot be reconstructed into the available balance.

Vercel environment variables are attached when a deployment is created. After adding or changing them, redeploy the latest `main` commit so the API functions receive the updated values. The GitHub Pages workflow publishes the static frontend separately.

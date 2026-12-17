# Xperienze

**Life is short. Xperienze it.**

Xperienze is an event ticketing dashboard for conferences, festivals, sports, classes, community gatherings and more.

- Website: https://xperienze.co.ke
- GitHub Pages preview: https://taitatowett.github.io/tiqo/

## Preview

The dashboard includes event management, attendee ticket counts, and a public event page with Google Maps directions. Public event names open ticket pages. Ticket checkout uses the Daraja sandbox flow when a separate HTTPS API is configured; sandbox requests do not represent real payments or issue production tickets.

The GitHub Pages workflow publishes the static site from `main` or `master`. The `CNAME` file sets the custom domain for GitHub Pages. In HostAfrica DNS, point the apex domain to GitHub Pages using the current A and AAAA records GitHub documents, then add `www` as a CNAME to `taitatowett.github.io`. GitHub Pages must also have the custom domain enabled for the repository and HTTPS enabled after DNS verification.

## Production requirements

### Firebase organizer accounts and shared events

1. Create a Firebase web app and copy its web configuration into `firebase-config.js`. That web config is public; restrict its API key to the production domains.
2. Enable Google and Phone providers in Firebase Authentication. Add `xperienze.co.ke` and the GitHub Pages hostname to Firebase's authorized domains. Configure the SMS region policy for the numbers you will support.
3. Create a Cloud Firestore database with ID `default` and deploy the included rules with `firebase deploy --only firestore:rules`.
4. Deploy the site, then test Google sign-in, phone verification, event creation and public event links on the authorized HTTPS domain.

The rules make event details public and restrict event writes to signed-in users with a verified Google email or Firebase-verified phone. Keep attendee details and payment data out of public event documents.

### Daraja sandbox checkout

The public site is deployed to GitHub Pages, which cannot run serverless functions. The API functions in `api/` are deployed to Vercel at `https://tiqo-api.vercel.app`, and `paymentApiBaseUrl` in `firebase-config.js` points there. The frontend permits Vercel origins in its Content Security Policy and the API allows the Xperienze custom domain and GitHub Pages origin by default.

Set these values as private environment variables on the API host. Do not put Daraja secrets in browser code, `firebase-config.js`, or Git:

- `DARAJA_ENV=sandbox`
- `DARAJA_CONSUMER_KEY`
- `DARAJA_CONSUMER_SECRET`
- `DARAJA_PASSKEY`
- `DARAJA_TEST_MSISDN`
- `UPSTASH_REDIS_REST_URL`
- `UPSTASH_REDIS_REST_TOKEN`
- `SITE_URL` (the public HTTPS URL of the API, used for the Daraja callback)

The sandbox shortcode defaults to `174379`. The test phone must be configured privately in `DARAJA_TEST_MSISDN`; it is never shown to checkout users. The sandbox checkout requires an Upstash Redis store for rate limits and payment status. It is for simulated test payments only; do not use it for real customer payments or treat it as ticket issuance.

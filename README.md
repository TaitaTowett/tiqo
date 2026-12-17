# Xperienze

**Life is short. Xperienze it.**

Xperienze is an event ticketing dashboard for conferences, festivals, sports, classes, community gatherings and more.

- Website: https://xperienze.co.ke
- GitHub Pages preview: https://taitatowett.github.io/tiqo/

## Preview

The dashboard includes event management, attendee ticket counts, and a public event page with Google Maps directions. Until Firebase is configured, events are preview data stored in the current browser, and checkout does not take payments.

The GitHub Pages workflow publishes the static site from `main` or `master`. The `CNAME` file sets the custom domain for GitHub Pages. In HostAfrica DNS, point the apex domain to GitHub Pages using the current A and AAAA records GitHub documents, then add `www` as a CNAME to `taitatowett.github.io`. GitHub Pages must also have the custom domain enabled for the repository and HTTPS enabled after DNS verification.

## Production requirements

### Firebase organizer accounts and shared events

1. Create a Firebase web app and copy its web configuration into `firebase-config.js`. That web config is public; restrict its API key to the production domains.
2. Enable Google and Phone providers in Firebase Authentication. Add `xperienze.co.ke` and the GitHub Pages hostname to Firebase's authorized domains. Configure the SMS region policy for the numbers you will support.
3. Create a Cloud Firestore database with ID `default` and deploy the included rules with `firebase deploy --only firestore:rules`.
4. Deploy the site, then test Google sign-in, phone verification, event creation and public event links on the authorized HTTPS domain.

The rules make event details public and restrict event writes to signed-in users with a verified Google email or Firebase-verified phone. Keep attendee details and payment data out of public event documents. This preview still has no live checkout, ticket issuance, refund handling or organizer payouts. The existing M-Pesa handlers remain sandbox-only; Safaricom till `3424899` is not connected.

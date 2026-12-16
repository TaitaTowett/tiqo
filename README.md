# Xperienze

**Life is short. Xperienze it.**

Xperienze is an event ticketing dashboard for conferences, festivals, sports, classes, community gatherings and more.

- Website: https://xperienze.co.ke
- GitHub Pages preview: https://taitatowett.github.io/tiqo/

## Preview

The dashboard includes event creation, sales and attendee summaries, transaction and attendee lists, and payment connection setup. Preview records are saved only in the current browser. Demo sales do not take payments.

The GitHub Pages workflow publishes the static site from `main` or `master`. The `CNAME` file sets the custom domain for GitHub Pages. In HostAfrica DNS, point the apex domain to GitHub Pages using the current A and AAAA records GitHub documents, then add `www` as a CNAME to `taitatowett.github.io`. GitHub Pages must also have the custom domain enabled for the repository and HTTPS enabled after DNS verification.

## Production requirements

This repository is still a browser preview. It does not provide organizer accounts, email or phone sign-in, shared event storage, live card or M-Pesa checkout, or organizer payouts. The existing OTP and M-Pesa handlers are sandbox-only and are not connected to this Pages app.

Before accepting real payments, Xperienze needs a production backend, an approved payment-provider account, verified organizer identities and payout details, a reconciled transaction ledger, refund handling, and secure ticket issuance. Safaricom till `3424899` is not configured in this preview. Do not collect real payments or payout account details through it.

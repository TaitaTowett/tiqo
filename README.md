# TIQO

**Independent ticketing for clubs, event teams and community venues.**

TIQO brings online ticket links, door sales, client records and transaction reporting into one venue workspace. The direction is simple: clubs own their client relationships, and online and point-of-sale sales can be managed side by side.

- GitHub Pages preview: https://taitatowett.github.io/tiqo/
- Existing live site: https://tiqo-orpin.vercel.app

## What this preview includes

- A venue overview with sales, ticket, client and POS summaries.
- Event creation and a searchable event list.
- An in-browser demo ledger for online and point-of-sale sales.
- Client history, transaction filters and CSV exports.
- POS setup requests and an example sale webhook payload.

The preview stores its sample data in the current browser. Recording a demo sale does not charge a payment method. The POS screen does not connect to a live terminal, send webhooks or issue credentials.

## GitHub Pages

The repository's **Deploy TIQO to GitHub Pages** workflow publishes the static preview when changes reach `main`. In the repository settings, set **Pages → Build and deployment → Source** to **GitHub Actions**. The public project site is:

https://taitatowett.github.io/tiqo/

The existing Vercel website remains available at https://tiqo-orpin.vercel.app.

## Local preview

Open `index.html` in a modern browser or serve the repository with any static file server. The main dashboard, event form, sale form, POS setup requests, table filters and CSV exports run in the browser.

## Production work still required

GitHub Pages hosts static files. A production ticketing service needs a shared, authenticated backend before different clubs, tills and clients can use it independently. In particular, production must add:

- Venue workspaces, staff roles, authentication and a shared database for events, inventory and client records.
- A server-side transaction ledger with payment-provider reconciliation, idempotent callbacks, refunds and audit history.
- Ticket issuance, signed QR codes, offline-capable door validation and duplicate-scan prevention.
- POS adapters or a signed webhook API, per-venue credentials, product mapping and sync monitoring.
- Consent, retention and export controls for client information.
- Monitoring, rate limits, backups and a documented fee and settlement policy.

The existing `api/` and `netlify/` directories contain earlier OTP and Daraja sandbox handlers. They are not wired into this Pages preview and do not provide the shared production features above. Do not use this preview to collect real money or store real customer data.


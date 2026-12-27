# Zen Payments — Startup Version Application

A professional marketing site and merchant-onboarding application for **Zen Payments**, a payment platform for startups.

## Pages

| Page | Description |
| --- | --- |
| `index.html` | Landing page: products, onboarding steps, developer API, security, pricing preview, FAQ |
| `pricing.html` | Plans, interactive fee calculator, full fee schedule |
| `apply.html` | 8-step merchant application (account → business → address → owners → processing → payouts → plan → review & e-sign) |
| `legal/terms.html`, `legal/privacy.html` | Template legal pages (have counsel review before launch) |

## Application features

- Step-by-step validation: EIN format, ABA routing-number checksum, U.S. phone/ZIP, no P.O. boxes, age 18+ for owners, password strength, matching confirmations
- Beneficial-owner (KYC) section with up to 4 owners, ownership total check and a control-person requirement
- Processing profile with a channel split that must total 100%
- Required documents: 3 monthly bank statements (one file per month, auto-labeled with the last 3 full months, duplicates rejected) and driver's license front and back, with image previews; PDF/PNG/JPG/HEIC up to 10 MB each
- Review screen with masked tax ID, SSN and account number, typed e-signature
- Auto-saved drafts in `localStorage`, **excluding all sensitive fields** (password, EIN/SSN, bank numbers, signature) and all uploaded files
- `?plan=starter|growth|scale` preselects a plan

## Form backend: Forminit

On submit, the application is sent to the [Forminit](https://forminit.com) form backend
(Form ID `jp8e5p3qzlx`) via its SDK (`<script src="https://forminit.com/sdk/v1/forminit.js">`
in `apply.html`). Submissions appear in the Forminit dashboard at <https://app.forminit.com>.

- Every field is mapped to a Forminit `fi-*` name in `buildForminitData()` in `assets/js/apply.js`.
- The step-1 **account password is never sent** to Forminit (Forminit's own rules forbid relaying passwords).
- Uploaded files (3 bank statements, licence front/back, optional EIN letter) post as `fi-file-*` parts.
- The submit handler disables the button while sending, blocks double-submits, keeps the user's
  input on error, and shows the success screen only on a valid Forminit response (`data.hashId`).

To finish setup, submit the form once from the live site so Forminit switches the form to its inbox.
If it lands in Spam, set the site's domain under **Authorized domains** in the Forminit dashboard.

## Still required before real applicants

Forminit is a general-purpose form/notification backend — **not** a KYC/KYB or PCI-scoped
system. This form collects SSNs, full bank-account numbers and ID/bank-statement images, so
before onboarding real merchants you still need:

1. A KYC/KYB identity-verification provider. Full SSNs should be collected by that provider, not this form.
2. A sponsor bank / processing partner and a real Merchant Agreement.
3. A review of where sensitive documents are stored and who can access them.
4. Legal review of the Terms, Privacy Policy and the disclosures in the footer.

## Run locally

```bash
python3 -m http.server 8000
```

Then open http://localhost:8000. No build step is needed: it's plain HTML, CSS and JS, ready for GitHub Pages, Netlify or Vercel.

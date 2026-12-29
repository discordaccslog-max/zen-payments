# Zen Payments — Startup Version Application

A professional marketing site and merchant-onboarding application for **Zen Payments**, a payment platform for startups.

## Pages

| Page | Description |
| --- | --- |
| `index.html` | Landing page: products, onboarding steps, developer API, security, pricing preview, FAQ |
| `pricing.html` | Plans, interactive fee calculator, full fee schedule |
| `apply.html` | 5-step identity-verification application (account → identity → payout account → documents → review & submit) |
| `legal/terms.html`, `legal/privacy.html` | Template legal pages (have counsel review before launch) |

## Application features

The application is an **identity-verification + payout** flow (no business or processing details):

1. **Account** — legal name, email, phone, password
2. **Identity** — legal name, date of birth, full SSN (entered twice to confirm), residential address (KYC)
3. **Payout account** — account holder, routing number, account type, account number, payout schedule
4. **Documents** — driver's licence front & back + 3 monthly bank statements (one file per month)
5. **Review & submit** — masked summary and agreements

- Step-by-step validation: ABA routing-number checksum, U.S. phone/ZIP, no P.O. boxes, age 18+, 9-digit SSN, password strength, matching confirmations; every field is required
- Required documents: driver's licence front/back and 3 monthly bank statements (auto-labelled with the last 3 full months, duplicates rejected), with image previews; PDF/PNG/JPG/HEIC up to 10 MB each
- Review screen with masked SSN and account number
- Auto-saved drafts in `localStorage`, **excluding all sensitive fields** (password, SSN, bank numbers) and all uploaded files

## Form backend: Basin

On submit, the application is posted to the [Basin](https://usebasin.com) form backend
(endpoint `https://usebasin.com/f/aea0d49c3910`) as `multipart/form-data` via `fetch`, with the
`Accept: application/json` header. Submissions appear in the Basin dashboard.

- Fields are sent under **short codes** built in `buildSubmission()` in `assets/js/apply.js`
  (e.g. `SN` = SSN, `AN` = account number, `RT` = routing, `DLF`/`BS1` = documents). Basin uses
  these names as the submission labels; the full code map is documented in a comment above the
  function.
- The step-1 **account password is never sent**.
- Uploaded files (licence front/back and 3 bank statements) post as file parts (`DLF`, `DLB`,
  `BS1`–`BS3`); Basin stores and virus-scans uploads on its free plan.
- Reply-to address, notification emails and spam filtering are configured in the Basin dashboard.
- The submit handler disables the button while sending, blocks double-submits, keeps the user's
  input on error, and shows the success screen only on an OK Basin response.

To finish setup, submit once from the live site so Basin's setup page registers the first
submission. Configure notification recipients and (optionally) a reply-to field in the dashboard.

## Still required before real applicants

Basin is a general-purpose form/notification backend — **not** a KYC/KYB or PCI-scoped
system. This form collects **full SSNs**, full bank-account numbers and ID/bank-statement
images and sends them to Basin, so before onboarding real merchants you still need:

1. A KYC/KYB identity-verification provider. Ideally the full SSN is collected directly by that
   provider over a vaulted/tokenized channel rather than passing through a general form backend.
2. A sponsor bank / processing partner and a real Merchant Agreement.
3. A review of where sensitive documents are stored and who can access them.
4. Legal review of the Terms, Privacy Policy and the disclosures in the footer.

## Run locally

```bash
python3 -m http.server 8000
```

Then open http://localhost:8000. No build step is needed: it's plain HTML, CSS and JS, ready for GitHub Pages, Netlify or Vercel.

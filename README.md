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

## Important: there is no backend yet

This is a static front end. **Submitting the application sends no data anywhere.** Before taking real applications you need:

1. A secure onboarding API over HTTPS. Replace the block marked `NOTE` in `assets/js/apply.js` (`submitApplication`).
2. A KYC/KYB identity-verification provider. Full SSNs should be collected by that provider, not by this form.
3. A sponsor bank / processing partner and a real Merchant Agreement.
4. Legal review of the Terms, Privacy Policy and the disclosures in the footer.

## Run locally

```bash
python3 -m http.server 8000
```

Then open http://localhost:8000. No build step is needed: it's plain HTML, CSS and JS, ready for GitHub Pages, Netlify or Vercel.

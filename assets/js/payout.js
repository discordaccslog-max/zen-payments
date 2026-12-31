/* Zen Payments — Confirm payout account (standalone page)
 * Collects a payout bank account (account + routing, each entered twice) plus 3 monthly bank
 * statements and a driver's licence, and posts them to the Basin backend (usebasin.com) as
 * multipart/form-data with short field codes. Nothing is stored in the browser.
 */
(function () {
  'use strict';

  const BASIN_ENDPOINT = 'https://usebasin.com/f/aea0d49c3910';
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));
  const digits = v => (v || '').replace(/\D/g, '');
  const form = $('#payout-form');
  const submitBtn = $('#submit-btn');
  let sending = false, submitted = false;

  // Preview mode: ?preview=1 turns off validation and shows sample file links (no real submit)
  const PREVIEW = /(?:[?&]preview=1|[#&]preview\b)/.test(location.search + location.hash);

  const toast = (msg) => {
    const t = $('#toast');
    t.textContent = msg; t.classList.add('show');
    clearTimeout(toast._t); toast._t = setTimeout(() => t.classList.remove('show'), 2600);
  };

  /* ---------- Masks ---------- */
  document.addEventListener('input', e => {
    const el = e.target;
    if (el.id === 'routing' || el.id === 'routing2') el.value = digits(el.value).slice(0, 9);
    else if (el.id === 'accountNumber' || el.id === 'accountNumber2') el.value = digits(el.value).slice(0, 17);
    const field = el.closest('.field');
    if (field && field.classList.contains('invalid')) validateField(el);
  });

  /* ---------- Validators ---------- */
  function abaValid(r) {
    if (!/^\d{9}$/.test(r)) return false;
    const d = r.split('').map(Number);
    const sum = 3 * (d[0] + d[3] + d[6]) + 7 * (d[1] + d[4] + d[7]) + (d[2] + d[5] + d[8]);
    const prefix = Number(r.slice(0, 2));
    const prefixOk = (prefix >= 0 && prefix <= 12) || (prefix >= 21 && prefix <= 32) || (prefix >= 61 && prefix <= 72) || prefix === 80;
    return sum % 10 === 0 && prefixOk && r !== '000000000';
  }
  function validateField(el) {
    const field = el.closest('.field');
    if (!field) return true;
    const required = el.hasAttribute('required');
    const v = (el.value || '').trim();
    let ok = true;
    if (!v) { ok = !required; }
    else {
      const [name, arg] = (el.dataset.validate || '').split(':');
      switch (name) {
        case 'aba': ok = abaValid(v); break;
        case 'acct': ok = /^\d{4,17}$/.test(v); break;
        case 'match': ok = v === (form.elements[arg].value || '').trim(); break;
      }
    }
    field.classList.toggle('invalid', !ok);
    field.classList.toggle('valid', ok && !!v);
    return ok;
  }
  form.addEventListener('blur', e => { if (e.target.matches('.input') && e.target.value) validateField(e.target); }, true);

  /* ---------- Show / hide + routing feedback ---------- */
  $$('[data-toggle]').forEach(btn => btn.addEventListener('click', () => {
    const input = document.getElementById(btn.dataset.toggle);
    if (input.type === 'password') { input.type = 'text'; btn.textContent = 'Hide'; }
    else { input.type = 'password'; btn.textContent = 'Show'; }
  }));
  form.elements.routing.addEventListener('input', e => {
    const hint = $('#routing-hint');
    if (e.target.value.length === 9 && abaValid(e.target.value)) { hint.textContent = '✓ Valid routing number format'; hint.style.color = 'var(--jade)'; }
    else { hint.textContent = 'The 9-digit number at the bottom-left of a check.'; hint.style.color = ''; }
  });

  /* ---------- Documents ---------- */
  const uploads = new Map();
  const MAX_BYTES = 10 * 1024 * 1024;
  const OK_EXT = /\.(pdf|png|jpe?g|heic)$/i;
  const monthName = offset => {
    const d = new Date(); d.setDate(1); d.setMonth(d.getMonth() - Number(offset));
    return d.toLocaleDateString('en-US', { month: 'long', year: 'numeric' });
  };
  $$('[data-month-label]').forEach(el => { el.textContent = monthName(el.dataset.monthLabel); });

  $$('.dropzone').forEach(dz => {
    const input = dz.querySelector('input[type=file]');
    const slot = dz.closest('.doc-slot');
    const thumb = dz.querySelector('.dz-thumb');
    const accept = file => {
      if (!file) return;
      if (!OK_EXT.test(file.name)) { toast('Please upload a PDF, PNG, JPG or HEIC file.'); input.value = ''; return; }
      if (file.size > MAX_BYTES) { toast('File is larger than 10 MB.'); input.value = ''; return; }
      const prev = uploads.get(input.name); if (prev && prev.url) URL.revokeObjectURL(prev.url);
      const isImg = /^image\/(png|jpe?g)$/i.test(file.type);
      const url = isImg ? URL.createObjectURL(file) : null;
      uploads.set(input.name, { file, url });
      dz.classList.add('has-file');
      dz.querySelector('.dz-name').textContent = file.name;
      dz.querySelector('.dz-size').textContent = file.size > 1048576 ? `${(file.size / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(file.size / 1024))} KB`;
      thumb.style.backgroundImage = url ? `url("${url}")` : '';
      thumb.textContent = url ? '' : (file.name.split('.').pop() || 'FILE').toUpperCase();
      if (slot) slot.classList.remove('invalid');
    };
    input.addEventListener('change', () => accept(input.files && input.files[0]));
    ['dragenter', 'dragover'].forEach(ev => dz.addEventListener(ev, e => { e.preventDefault(); dz.classList.add('drag'); }));
    ['dragleave', 'drop'].forEach(ev => dz.addEventListener(ev, e => { e.preventDefault(); dz.classList.remove('drag'); }));
    dz.addEventListener('drop', e => { const fs = e.dataTransfer && e.dataTransfer.files; if (fs && fs.length) { if (fs.length > 1) toast('One file per slot — we used the first file.'); accept(fs[0]); } });
  });

  function validateDocuments() {
    let firstBad = null;
    $$('.dropzone[data-required]').forEach(dz => {
      const name = dz.querySelector('input[type=file]').name;
      const slot = dz.closest('.doc-slot');
      slot.querySelector('.dz-error').textContent = 'This document is required.';
      const has = uploads.has(name);
      slot.classList.toggle('invalid', !has);
      if (!has && !firstBad) firstBad = dz;
    });
    if (firstBad) return firstBad;
    const seen = new Map();
    $$('.dropzone[data-month-offset]').forEach(dz => {
      const u = uploads.get(dz.querySelector('input[type=file]').name);
      const key = `${u.file.name}|${u.file.size}`;
      if (seen.has(key)) {
        const slot = dz.closest('.doc-slot');
        slot.querySelector('.dz-error').textContent = `Same file as the ${seen.get(key)} statement — upload this month's statement.`;
        slot.classList.add('invalid');
        if (!firstBad) firstBad = dz;
      } else { seen.set(key, monthName(dz.dataset.monthOffset).split(' ')[0]); }
    });
    return firstBad;
  }

  /* ---------- Validation ---------- */
  function validateAll() {
    if (PREVIEW) return true;
    let ok = true, firstBad = null;
    $$('input, select', form).forEach(el => {
      if (el.type === 'file') return;
      if (!validateField(el)) { ok = false; firstBad = firstBad || el; }
    });
    const badDoc = validateDocuments();
    if (badDoc) { ok = false; firstBad = firstBad || badDoc; }
    if (!ok && firstBad) {
      firstBad.scrollIntoView({ behavior: 'smooth', block: 'center' });
      if (firstBad.matches('input,select')) setTimeout(() => firstBad.focus({ preventScroll: true }), 300);
      toast('Please fix the highlighted fields to continue.');
    }
    return ok;
  }

  /* ---------- Submission ---------- */
  // Short field codes (Basin uses them as labels): TYPE marker, AH holder, RT routing,
  // AT account type, AN account number, BS1-3 statements, DLF/DLB licence.
  function buildSubmission() {
    const f = form.elements;
    const fd = new FormData();
    const add = (k, v) => { if (v !== undefined && v !== null && String(v).trim() !== '') fd.append(k, String(v)); };
    add('TYPE', 'Payout account confirmation');
    add('AH', f.accountHolder.value);
    add('RT', f.routing.value);
    add('AT', f.accountType.value);
    add('AN', f.accountNumber.value);
    add('SD', new Date().toISOString().slice(0, 10));
    const files = { docStatement1: 'BS1', docStatement2: 'BS2', docStatement3: 'BS3', docLicenseFront: 'DLF', docLicenseBack: 'DLB' };
    Object.entries(files).forEach(([k, name]) => { const u = uploads.get(k); if (u && u.file) fd.append(name, u.file); });
    return fd;
  }

  function errorMessage(json, status) {
    const errs = json && Array.isArray(json.errors) ? json.errors : [];
    if (errs.length && errs[0].message) { const m = errs[0].message; return m.charAt(0).toUpperCase() + m.slice(1); }
    if (status === 429) return 'Please wait a few seconds and submit again.';
    if (status === 404 || status === 410) return 'This form is temporarily unavailable. Please try again later.';
    if (status === 413) return 'Your uploaded documents are too large. Please compress them and try again.';
    return 'Something went wrong. Please try again.';
  }

  function showSuccess() {
    const ref = 'ZP-' + Math.random().toString(36).slice(2, 6).toUpperCase() + '-' + Date.now().toString().slice(-4);
    $('#ref-id').textContent = ref;
    $$('[data-sensitive]').forEach(i => { i.value = ''; });
    uploads.forEach(u => { if (u.url) URL.revokeObjectURL(u.url); });
    uploads.clear();
    $$('input[type=file]').forEach(i => { i.value = ''; });
    form.hidden = true;
    $('#done').hidden = false;
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  async function submitForm() {
    if (PREVIEW) { submitted = true; showSuccess(); return; }
    const fd = buildSubmission();
    let bytes = 0; fd.forEach(v => { if (v instanceof File) bytes += v.size; });
    if (bytes > 24 * 1024 * 1024) { toast('Uploaded documents must total 24 MB or less — please compress a file.'); return; }
    sending = true;
    const label = submitBtn.innerHTML;
    submitBtn.disabled = true; submitBtn.innerHTML = 'Submitting…';
    try {
      const res = await fetch(BASIN_ENDPOINT, { method: 'POST', body: fd, headers: { Accept: 'application/json' } });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || json.success === false || (Array.isArray(json.errors) && json.errors.length)) {
        console.error('Basin:', res.status, json);
        toast(errorMessage(json, res.status));
        submitBtn.innerHTML = label; return;
      }
      submitted = true; showSuccess();
    } catch (err) {
      console.error('Basin:', err);
      toast('We couldn\u2019t reach the submission service. Please check your connection and try again.');
      submitBtn.innerHTML = label;
    } finally {
      sending = false; submitBtn.disabled = false;
    }
  }

  form.addEventListener('submit', e => {
    e.preventDefault();
    if (sending || submitted) return;
    if (!validateAll()) return;
    submitForm();
  });

  /* ---------- Preview helpers ---------- */
  if (PREVIEW) {
    const bar = document.createElement('div');
    bar.id = 'preview-bar';
    const samples = [['Licence front', 'sample-license-front.png'], ['Licence back', 'sample-license-back.png'], ['Statement 1', 'sample-bank-statement-1.png'], ['Statement 2', 'sample-bank-statement-2.png'], ['Statement 3', 'sample-bank-statement-3.png']];
    bar.innerHTML = '<span class="pv-note">Preview mode — validation is off and nothing is submitted. Drop <code>?preview=1</code> for the live form.</span>'
      + '<span class="pv-files"><b>Sample upload files:</b> ' + samples.map(([l, f]) => `<a href="assets/sample-docs/${f}" download>${l}</a>`).join('') + '</span>';
    document.body.appendChild(bar);
    document.body.style.paddingBottom = '96px';
  }
})();

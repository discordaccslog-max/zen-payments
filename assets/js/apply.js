/* Zen Payments — Identity verification application wizard
 * On submit, the application is sent to the Forminit form backend (forminit.com)
 * via its SDK, mapped to fi-* field names. The account password is never sent.
 * Draft progress is kept in localStorage, excluding every sensitive field and all uploads.
 */
(function () {
  'use strict';

  const DRAFT_KEY = 'zen.application.draft.v2';
  const STATES = ['AL','AK','AZ','AR','CA','CO','CT','DE','DC','FL','GA','HI','ID','IL','IN','IA','KS','KY','LA','ME','MD','MA','MI','MN','MS','MO','MT','NE','NV','NH','NJ','NM','NY','NC','ND','OH','OK','OR','PA','RI','SC','SD','TN','TX','UT','VT','VA','WA','WV','WI','WY'];
  const STATE_NAMES = {AL:'Alabama',AK:'Alaska',AZ:'Arizona',AR:'Arkansas',CA:'California',CO:'Colorado',CT:'Connecticut',DE:'Delaware',DC:'District of Columbia',FL:'Florida',GA:'Georgia',HI:'Hawaii',ID:'Idaho',IL:'Illinois',IN:'Indiana',IA:'Iowa',KS:'Kansas',KY:'Kentucky',LA:'Louisiana',ME:'Maine',MD:'Maryland',MA:'Massachusetts',MI:'Michigan',MN:'Minnesota',MS:'Mississippi',MO:'Missouri',MT:'Montana',NE:'Nebraska',NV:'Nevada',NH:'New Hampshire',NJ:'New Jersey',NM:'New Mexico',NY:'New York',NC:'North Carolina',ND:'North Dakota',OH:'Ohio',OK:'Oklahoma',OR:'Oregon',PA:'Pennsylvania',RI:'Rhode Island',SC:'South Carolina',SD:'South Dakota',TN:'Tennessee',TX:'Texas',UT:'Utah',VT:'Vermont',VA:'Virginia',WA:'Washington',WV:'West Virginia',WI:'Wisconsin',WY:'Wyoming'};

  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));

  const form = $('#app-form');
  const panels = $$('.step-panel[data-panel]:not([data-panel="done"])');
  const TOTAL = panels.length;
  const stepperItems = $$('#stepper li');
  const nextBtn = $('#next-btn');
  const backBtn = $('#back-btn');
  let current = 0;
  let maxReached = 0;

  // Preview mode: add ?preview=1 (or #preview) to the URL to walk through every step
  // without filling fields in and without submitting. The live form still validates for real applicants.
  const PREVIEW = /(?:[?&]preview=1|[#&]preview\b)/.test(location.search + location.hash);

  /* ---------- Helpers ---------- */
  const digits = v => (v || '').replace(/\D/g, '');
  const toast = (msg) => {
    const t = $('#toast');
    t.textContent = msg;
    t.classList.add('show');
    clearTimeout(toast._t);
    toast._t = setTimeout(() => t.classList.remove('show'), 2400);
  };
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  /* ---------- Populate state selects ---------- */
  $$('select[data-states]').forEach(sel => {
    STATES.forEach(code => {
      const o = document.createElement('option');
      o.value = code; o.textContent = `${STATE_NAMES[code]} (${code})`;
      sel.appendChild(o);
    });
  });

  /* ---------- Input masks ---------- */
  const masks = {
    phone(v) {
      const d = digits(v).replace(/^1(?=\d{10})/, '').slice(0, 10);
      if (d.length < 4) return d;
      if (d.length < 7) return `(${d.slice(0, 3)}) ${d.slice(3)}`;
      return `(${d.slice(0, 3)}) ${d.slice(3, 6)}-${d.slice(6)}`;
    }
  };
  document.addEventListener('input', e => {
    const el = e.target;
    if (el.dataset && el.dataset.mask && masks[el.dataset.mask]) el.value = masks[el.dataset.mask](el.value);
    if (el.id === 'zip') {
      const d = digits(el.value).slice(0, 9);
      el.value = d.length > 5 ? `${d.slice(0, 5)}-${d.slice(5)}` : d;
    } else if (el.id === 'ssn' || el.id === 'ssn2') {
      const d = digits(el.value).slice(0, 9);
      el.value = d.length > 5 ? `${d.slice(0, 3)}-${d.slice(3, 5)}-${d.slice(5)}` : d.length > 3 ? `${d.slice(0, 3)}-${d.slice(3)}` : d;
    } else if (el.id === 'routing' || el.id === 'accountNumber' || el.id === 'accountNumber2') {
      el.value = digits(el.value).slice(0, Number(el.maxLength) > 0 ? el.maxLength : 17);
    }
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
  function passwordScore(p) {
    let s = 0;
    if (p.length >= 10) s++;
    if (/[a-z]/.test(p) && /[A-Z]/.test(p)) s++;
    if (/\d/.test(p)) s++;
    if (/[^A-Za-z0-9]/.test(p)) s++;
    if (p.length < 6) s = Math.min(s, 1);
    return s;
  }
  function ageFrom(dateStr) {
    const d = new Date(dateStr + 'T00:00:00');
    if (isNaN(d)) return -1;
    const now = new Date();
    let a = now.getFullYear() - d.getFullYear();
    const m = now.getMonth() - d.getMonth();
    if (m < 0 || (m === 0 && now.getDate() < d.getDate())) a--;
    return a;
  }

  function validateField(el) {
    const field = el.closest('.field');
    if (!field || el.closest('[hidden]')) return true;
    const required = el.hasAttribute('required');
    const v = (el.value || '').trim();
    let ok = true;

    if (!v) {
      ok = !required;
    } else {
      const rule = el.dataset.validate || '';
      const [name, arg] = rule.split(':');
      switch (name) {
        case 'email': ok = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v); break;
        case 'phone': ok = /^[2-9]\d{2}[2-9]\d{6}$/.test(digits(v)); break;
        case 'password': ok = v.length >= 10 && /\d/.test(v) && /[^A-Za-z0-9]/.test(v); break;
        case 'match': ok = v === (form.elements[arg].value || '').trim(); break;
        case 'nopobox': ok = !/\b(p\.?\s*o\.?\s*box|post\s*office\s*box)\b/i.test(v); break;
        case 'zip': ok = /^\d{5}(-\d{4})?$/.test(v); break;
        case 'aba': ok = abaValid(v); break;
        case 'acct': ok = /^\d{4,17}$/.test(v); break;
        case 'ssn': { const d = digits(v); ok = /^\d{9}$/.test(d) && d.slice(0, 3) !== '000' && d.slice(0, 3) !== '666' && d[0] !== '9' && d.slice(3, 5) !== '00' && d.slice(5) !== '0000'; break; }
        case 'adult': { const a = ageFrom(v); ok = a >= 18 && a < 120; break; }
      }
    }
    field.classList.toggle('invalid', !ok);
    field.classList.toggle('valid', ok && !!v);
    return ok;
  }

  function validateStep(i) {
    if (PREVIEW) return true; // preview mode: never block navigation
    const panel = panels[i];
    let ok = true;
    let firstBad = null;
    $$('input, select, textarea', panel).forEach(el => {
      if (el.type === 'radio' || el.type === 'checkbox' || el.type === 'file' || el.readOnly) return;
      if (!validateField(el)) { ok = false; firstBad = firstBad || el; }
    });
    // Required standalone checkboxes (e.g. the step-1 consent); the review-step agreements are handled below
    $$('input[type=checkbox][required]', panel).forEach(cb => {
      if (cb.name.indexOf('agree') === 0) return;
      const line = cb.closest('.checkline');
      if (line) line.classList.toggle('invalid', !cb.checked);
      if (!cb.checked) { ok = false; firstBad = firstBad || cb; }
    });

    if (i === 3) {
      const badDoc = validateDocuments(panel);
      if (badDoc) { ok = false; firstBad = firstBad || badDoc; }
    }
    if (i === 4) {
      const boxes = $$('input[name^="agree"]', panel);
      const allOk = boxes.every(b => b.checked);
      boxes.forEach(b => b.closest('.checkline').classList.toggle('invalid', !b.checked));
      $('[data-error-for="agreements"]', panel).style.display = allOk ? 'none' : 'block';
      if (!allOk) { ok = false; firstBad = firstBad || boxes.find(b => !b.checked); }
    }

    if (!ok && firstBad) {
      firstBad.scrollIntoView({ behavior: 'smooth', block: 'center' });
      if (firstBad.focus && firstBad.matches('input,select,textarea')) setTimeout(() => firstBad.focus({ preventScroll: true }), 300);
      toast('Please fix the highlighted fields to continue.');
    }
    return ok;
  }

  // Live validation once a field has been touched
  form.addEventListener('blur', e => {
    const el = e.target;
    if (el.matches('.input') && el.value) validateField(el);
  }, true);
  form.addEventListener('input', e => {
    const el = e.target;
    const field = el.closest('.field');
    if (field && field.classList.contains('invalid')) validateField(el);
    if (el.type === 'checkbox') {
      const line = el.closest('.checkline');
      if (line && el.checked) line.classList.remove('invalid');
    }
  });

  /* ---------- Password strength ---------- */
  const pw = form.elements.password;
  pw.addEventListener('input', () => {
    const s = pw.value ? passwordScore(pw.value) : 0;
    $('#pw-strength').dataset.level = s;
    $('#pw-hint').textContent = !pw.value ? 'At least 10 characters with a mix of letters, numbers and symbols.'
      : ['Too weak', 'Weak — add more variety', 'Fair — almost there', 'Good', 'Strong password'][s];
  });

  /* ---------- Show / hide toggles ---------- */
  $$('[data-toggle]').forEach(btn => {
    btn.addEventListener('click', () => {
      const input = document.getElementById(btn.dataset.toggle);
      if (input.type === 'password') { input.type = 'text'; btn.textContent = 'Hide'; }
      else { input.type = 'password'; btn.textContent = 'Show'; }
    });
  });

  /* ---------- Routing number feedback ---------- */
  form.elements.routing.addEventListener('input', e => {
    const v = e.target.value;
    const hint = $('#routing-hint');
    if (v.length === 9 && abaValid(v)) { hint.textContent = '✓ Valid routing number format'; hint.style.color = 'var(--jade)'; }
    else { hint.textContent = 'Found at the bottom-left of a check.'; hint.style.color = ''; }
  });

  /* ---------- Document uploads ---------- */
  // Files are held in memory only (never written to localStorage) until submission.
  const uploads = new Map();
  const MAX_BYTES = 10 * 1024 * 1024;
  const OK_EXT = /\.(pdf|png|jpe?g|heic)$/i;
  const monthName = offset => {
    const d = new Date();
    d.setDate(1);
    d.setMonth(d.getMonth() - Number(offset));
    return d.toLocaleDateString('en-US', { month: 'long', year: 'numeric' });
  };
  $$('[data-month-label]').forEach(el => { el.textContent = monthName(el.dataset.monthLabel); });
  $$('.dropzone[data-month-offset]').forEach(dz => { dz.dataset.docLabel = `Bank statement — ${monthName(dz.dataset.monthOffset)}`; });

  $$('.dropzone').forEach(dz => {
    const input = dz.querySelector('input[type=file]');
    const slot = dz.closest('.doc-slot');
    const thumb = dz.querySelector('.dz-thumb');
    const accept = file => {
      if (!file) return;
      if (!OK_EXT.test(file.name)) { toast('Please upload a PDF, PNG, JPG or HEIC file.'); input.value = ''; return; }
      if (file.size > MAX_BYTES) { toast('File is larger than 10 MB.'); input.value = ''; return; }
      const prev = uploads.get(input.name);
      if (prev && prev.url) URL.revokeObjectURL(prev.url);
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
    dz.addEventListener('drop', e => {
      const files = e.dataTransfer && e.dataTransfer.files;
      if (files && files.length) { if (files.length > 1) toast('One file per slot — we used the first file.'); accept(files[0]); }
    });
  });

  function validateDocuments(panel) {
    let firstBad = null;
    $$('.dropzone[data-required]', panel).forEach(dz => {
      const name = dz.querySelector('input[type=file]').name;
      const has = uploads.has(name);
      const slot = dz.closest('.doc-slot');
      slot.querySelector('.dz-error').textContent = 'This document is required.';
      slot.classList.toggle('invalid', !has);
      if (!has && !firstBad) firstBad = dz;
    });
    if (firstBad) return firstBad;
    // The 3 statements must be 3 different files: flag every slot that repeats an earlier one
    const seen = new Map();
    $$('.dropzone[data-month-offset]', panel).forEach(dz => {
      const u = uploads.get(dz.querySelector('input[type=file]').name);
      const key = `${u.file.name}|${u.file.size}`;
      if (seen.has(key)) {
        const slot = dz.closest('.doc-slot');
        slot.querySelector('.dz-error').textContent = `Same file as the ${seen.get(key)} statement — upload this month's statement.`;
        slot.classList.add('invalid');
        if (!firstBad) firstBad = dz;
      } else {
        seen.set(key, monthName(dz.dataset.monthOffset).split(' ')[0]);
      }
    });
    return firstBad;
  }

  /* ---------- Draft persistence (non-sensitive only) ---------- */
  function collect(includeSensitive) {
    const data = {};
    Array.from(form.elements).forEach(el => {
      if (!el.name || el.type === 'file') return;
      if (!includeSensitive && (el.hasAttribute('data-sensitive') || el.type === 'password')) return;
      if (el.type === 'checkbox') {
        if ($$(`input[name="${el.name}"]`, form).length > 1) {
          data[el.name] = data[el.name] || [];
          if (el.checked) data[el.name].push(el.value);
        } else data[el.name] = el.checked;
      } else if (el.type === 'radio') {
        if (el.checked) data[el.name] = el.value;
      } else data[el.name] = el.value;
    });
    return data;
  }
  let saveTimer;
  function saveDraft() {
    if (submitted) return;
    clearTimeout(saveTimer);
    saveTimer = setTimeout(() => {
      try {
        const payload = { step: current, maxReached, data: collect(false), savedAt: Date.now() };
        localStorage.setItem(DRAFT_KEY, JSON.stringify(payload));
        const s = $('#save-state');
        s.classList.add('saved');
        s.querySelector('span').textContent = 'Draft saved · ' + new Date().toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
      } catch (_) { /* storage unavailable */ }
    }, 400);
  }
  form.addEventListener('input', saveDraft);
  form.addEventListener('change', saveDraft);

  function restoreDraft() {
    let raw;
    try { raw = JSON.parse(localStorage.getItem(DRAFT_KEY) || 'null'); } catch (_) { raw = null; }
    if (!raw || !raw.data) return false;
    Object.entries(raw.data).forEach(([k, v]) => {
      $$(`[name="${k}"]`, form).forEach(el => {
        if (el.type === 'checkbox') el.checked = Array.isArray(v) ? v.includes(el.value) : !!v;
        else if (el.type === 'radio') el.checked = el.value === v;
        else el.value = v;
      });
    });
    maxReached = Math.min(raw.maxReached || 0, TOTAL - 1);
    // Sensitive fields (password, SSN, bank numbers) aren't stored, so the user resumes at step 1
    current = 0;
    toast('Welcome back — we restored your saved progress. Sensitive fields need to be re-entered.');
    return true;
  }

  /* ---------- Prefills ---------- */
  function prefillIdentity() {
    const f = form.elements;
    if (!f.idFirstName.value) f.idFirstName.value = f.firstName.value;
    if (!f.idLastName.value) f.idLastName.value = f.lastName.value;
  }
  function prefillPayout() {
    const f = form.elements;
    if (!f.accountHolder.value) {
      const nm = `${f.idFirstName.value || f.firstName.value} ${f.idLastName.value || f.lastName.value}`.trim();
      f.accountHolder.value = nm;
    }
  }

  /* ---------- Review ---------- */
  function mask(v, keep = 4) { const s = String(v || ''); return s ? '•••• ' + s.slice(-keep) : '—'; }
  function renderReview() {
    const f = form.elements;
    const val = n => (f[n] && f[n].value) ? f[n].value : '—';
    const residential = [val('addr1'), f.addr2.value, `${val('city')}, ${val('state')} ${val('zip')}`].filter(Boolean).join(', ');
    const docLabel = name => { const u = uploads.get(name); return u ? `✓ ${u.file.name}` : 'Missing'; };
    const sec = (title, step, rows) => `
      <div class="review-section">
        <div class="rhead"><h4>${esc(title)}</h4><button type="button" class="link-btn" data-goto="${step}">Edit</button></div>
        <dl class="review-dl">${rows.map(([k, v]) => `<div><dt>${esc(k)}</dt><dd>${esc(v)}</dd></div>`).join('')}</dl>
      </div>`;
    $('#review').innerHTML = [
      sec('Account', 0, [['Name', `${val('firstName')} ${val('lastName')}`], ['Email', val('email')], ['Phone', val('phone')]]),
      sec('Identity', 1, [['Legal name', `${val('idFirstName')} ${val('idLastName')}`], ['Date of birth', val('dob')], ['SSN', mask(f.ssn.value)], ['Residential address', residential]]),
      sec('Payout account', 2, [['Account holder', val('accountHolder')], ['Account type', val('accountType')], ['Routing number', val('routing')], ['Account number', mask(f.accountNumber.value)], ['Schedule', f.payoutSchedule.value || 'Daily']]),
      sec('Documents', 3, [["Driver's license (front)", docLabel('docLicenseFront')], ["Driver's license (back)", docLabel('docLicenseBack')], ['Bank statement 1', docLabel('docStatement1')], ['Bank statement 2', docLabel('docStatement2')], ['Bank statement 3', docLabel('docStatement3')]])
    ].join('');
    $$('#review [data-goto]').forEach(b => b.addEventListener('click', () => go(Number(b.dataset.goto))));
  }

  /* ---------- Navigation ---------- */
  function render() {
    panels.forEach((p, i) => p.classList.toggle('active', i === current));
    stepperItems.forEach((li, i) => {
      li.classList.toggle('active', i === current);
      li.classList.toggle('done', i < current);
      li.classList.toggle('clickable', i <= maxReached);
      li.querySelector('.num').textContent = (i < current) ? '✓' : i + 1;
    });
    const pct = Math.round((current / TOTAL) * 100);
    $('#progress-bar').style.width = Math.max(4, pct) + '%';
    $('#progress-step').textContent = `Step ${current + 1} of ${TOTAL}`;
    $('#progress-pct').textContent = `${pct}% complete`;
    backBtn.style.visibility = current === 0 ? 'hidden' : 'visible';
    nextBtn.innerHTML = current === TOTAL - 1 ? 'Submit application <span class="arrow">→</span>' : 'Continue <span class="arrow">→</span>';
    if (current === 1) prefillIdentity();
    if (current === 2) prefillPayout();
    if (current === 3) {
      const n = `${form.elements.idFirstName.value || form.elements.firstName.value} ${form.elements.idLastName.value || form.elements.lastName.value}`.trim();
      $$('[data-applicant-name]').forEach(el => { el.textContent = n || 'you'; });
    }
    if (current === TOTAL - 1) renderReview();
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }
  function go(i) {
    if (i < 0 || i >= TOTAL) return;
    current = i;
    maxReached = Math.max(maxReached, i);
    render();
    saveDraft();
  }
  stepperItems.forEach((li, i) => li.addEventListener('click', () => {
    if (i <= maxReached && i !== current) {
      if (i > current && !validateStep(current)) return;
      go(i);
    }
  }));
  backBtn.addEventListener('click', () => go(current - 1));

  form.addEventListener('submit', e => {
    e.preventDefault();
    if (sending || submitted) return;
    if (!validateStep(current)) return;
    if (current < TOTAL - 1) { go(current + 1); return; }
    submitApplication();
  });

  /* ---------- Forminit submission ---------- */
  // Forminit form: inputs are mapped to fi-{type}-{name} names here. Rules: https://forminit.com/setup.md
  const FORMINIT_FORM_ID = 'futrz61c4rq'; // the Form ID from the request
  let forminit = null; // created on first submit
  let sending = false;
  let submitted = false;

  const onlyDigits = v => (v || '').replace(/\D/g, '');
  const toE164 = v => { const d = onlyDigits(v).replace(/^1(?=\d{10}$)/, ''); return d.length === 10 ? '+1' + d : (d ? '+' + d : ''); };
  const deCurly = v => (v || '').replace(/[\u2018\u2019]/g, "'");

  // Build the Forminit payload by hand so files (held in `uploads`) are included — and so the
  // account PASSWORD is never sent (Forminit must not receive passwords; forminit.com/setup.md).
  function buildForminitData() {
    const f = form.elements;
    const fd = new FormData();
    const add = (key, val) => { if (val !== undefined && val !== null && String(val).trim() !== '') fd.append(key, String(val)); };

    // Applicant / account holder — Forminit sender fields (also the identity subject)
    add('fi-sender-firstName', deCurly(f.idFirstName.value || f.firstName.value));
    add('fi-sender-lastName', deCurly(f.idLastName.value || f.lastName.value));
    add('fi-sender-email', f.email.value);
    add('fi-sender-phone', toE164(f.phone.value));
    add('fi-sender-address', f.addr1.value);
    add('fi-sender-address2', f.addr2.value);
    add('fi-sender-city', f.city.value);
    add('fi-sender-postcode', f.zip.value);
    add('fi-sender-country', 'US');
    add('fi-checkbox-marketingOptIn', f.marketingOptIn.checked ? 'yes' : '');

    // Identity
    add('fi-text-residentialState', f.state.value);
    add('fi-date-dateOfBirth', f.dob.value);
    add('fi-text-ssn', digits(f.ssn.value));

    // Payout account
    add('fi-text-accountHolder', f.accountHolder.value);
    add('fi-text-routingNumber', f.routing.value);
    add('fi-select-accountType', f.accountType.value);
    add('fi-text-bankAccountNumber', f.accountNumber.value);
    add('fi-radio-payoutSchedule', f.payoutSchedule.value);

    // Agreements
    ['agreeTerms', 'agreeAccurate'].forEach(n => add('fi-checkbox-' + n, f[n].checked ? 'yes' : ''));
    add('fi-date-submittedDate', new Date().toISOString().slice(0, 10));

    // Documents (held in memory in `uploads`, one file per slot)
    const fileNames = {
      docLicenseFront: 'fi-file-licenseFront', docLicenseBack: 'fi-file-licenseBack',
      docStatement1: 'fi-file-bankStatement1', docStatement2: 'fi-file-bankStatement2', docStatement3: 'fi-file-bankStatement3'
    };
    Object.entries(fileNames).forEach(([k, name]) => { const u = uploads.get(k); if (u && u.file) fd.append(name, u.file); });

    return fd;
  }

  function forminitError(error) {
    const FIELD_ERRORS = {
      'sender.firstName': 'Please check your legal first name — use only letters, spaces, hyphens, apostrophes and periods.',
      'sender.lastName': 'Please check your legal last name — use only letters, spaces, hyphens, apostrophes and periods.',
      'sender.email': 'Please enter a valid email address.',
      'sender.phone': 'Please enter a valid phone number with its country code.',
      'dateOfBirth': 'Please enter a valid date of birth.'
    };
    const field = (error && error.fieldName) || (/['"]([^'"]+)['"]/.exec((error && error.message) || '') || [])[1];
    if (field && FIELD_ERRORS[field]) return FIELD_ERRORS[field];
    const code = error && error.error;
    if (code === 'TOO_MANY_REQUESTS') return 'Please wait a few seconds and submit again.';
    if (code === 'FORM_NOT_FOUND' || code === 'FORM_DISABLED') return 'Applications are temporarily unavailable. Please try again later or email support.';
    if (code === 'PAYLOAD_TOO_LARGE') return 'Your uploaded documents are too large. Please compress them and try again.';
    return 'Something went wrong submitting your application. Please try again.';
  }

  function showSuccess() {
    const f = form.elements;
    const ref = 'ZP-' + Math.random().toString(36).slice(2, 6).toUpperCase() + '-' + Date.now().toString().slice(-4);
    clearTimeout(saveTimer);
    try { localStorage.removeItem(DRAFT_KEY); } catch (_) {}
    $('#ref-id').textContent = ref;
    $('#success-msg').textContent = `Thanks, ${f.firstName.value}. We've received your application. A confirmation and your identity-verification link will be sent to ${f.email.value}.`;
    $('#tl-submitted').textContent = new Date().toLocaleString('en-US', { dateStyle: 'medium', timeStyle: 'short' });
    $$('[data-sensitive]').forEach(i => { i.value = ''; });
    uploads.forEach(u => { if (u.url) URL.revokeObjectURL(u.url); });
    uploads.clear();
    $$('input[type=file]').forEach(i => { i.value = ''; });
    panels.forEach(p => p.classList.remove('active'));
    $('[data-panel="done"]').classList.add('active');
    $('#step-actions').hidden = true;
    stepperItems.forEach(li => { li.classList.remove('active'); li.classList.add('done'); li.querySelector('.num').textContent = '✓'; });
    $('#progress-bar').style.width = '100%';
    $('#progress-step').textContent = 'Submitted';
    $('#progress-pct').textContent = '100% complete';
    $('#save-state').hidden = true;
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  async function submitApplication() {
    if (PREVIEW) { submitted = true; showSuccess(); return; } // preview: show success without posting to Forminit
    const fd = buildForminitData();
    let bytes = 0;
    fd.forEach(v => { if (v instanceof File) bytes += v.size; });
    if (bytes > 24 * 1024 * 1024) { toast('Uploaded documents must total 24 MB or less — please remove or compress a file.'); go(3); return; }

    sending = true;
    const label = nextBtn.innerHTML;
    nextBtn.disabled = true;
    nextBtn.innerHTML = 'Submitting…';
    try {
      if (!forminit) forminit = new Forminit();
      const { data, error } = await forminit.submit(FORMINIT_FORM_ID, fd);
      if (error || typeof (data && data.hashId) !== 'string') {
        console.error('Forminit:', error || data);
        toast(forminitError(error));
        nextBtn.innerHTML = label;
        return;
      }
      submitted = true;
      showSuccess();
    } catch (err) {
      console.error('Forminit:', err);
      toast('We couldn\u2019t reach the submission service. Please check your connection and try again.');
      nextBtn.innerHTML = label;
    } finally {
      sending = false;
      nextBtn.disabled = false;
    }
  }
  $('#print-btn').addEventListener('click', () => window.print());

  /* ---------- Init ---------- */
  if (PREVIEW) {
    const bar = document.createElement('div');
    bar.id = 'preview-bar';
    const samples = [
      ['Licence front', 'sample-license-front.png'],
      ['Licence back', 'sample-license-back.png'],
      ['Statement 1', 'sample-bank-statement-1.png'],
      ['Statement 2', 'sample-bank-statement-2.png'],
      ['Statement 3', 'sample-bank-statement-3.png']
    ];
    bar.innerHTML = '<span class="pv-note">Preview mode — validation is off so you can click through every step. Drop <code>?preview=1</code> from the URL for the live form.</span>'
      + '<span class="pv-files"><b>Sample upload files:</b> '
      + samples.map(([label, file]) => `<a href="assets/sample-docs/${file}" download>${label}</a>`).join('')
      + '</span>';
    document.body.appendChild(bar);
    document.body.classList.add('has-preview-bar');
  }
  restoreDraft();
  render();
})();

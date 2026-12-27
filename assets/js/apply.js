/* Zen Payments — Merchant application wizard
 * On submit, the application is sent to the Forminit form backend (forminit.com)
 * via its SDK, mapped to fi-* field names. The account password is never sent.
 * Draft progress is kept in localStorage, excluding every sensitive field and all uploads.
 */
(function () {
  'use strict';

  const DRAFT_KEY = 'zen.application.draft.v1';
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

  /* ---------- Helpers ---------- */
  const digits = v => (v || '').replace(/\D/g, '');
  const toast = (msg) => {
    const t = $('#toast');
    t.textContent = msg;
    t.classList.add('show');
    clearTimeout(toast._t);
    toast._t = setTimeout(() => t.classList.remove('show'), 2400);
  };
  const money = v => Number(String(v || '').replace(/[^0-9.]/g, '')) || 0;
  const fmtMoney = n => n.toLocaleString('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 2 });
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
    },
    ein(v) {
      const d = digits(v).slice(0, 9);
      return d.length > 2 ? `${d.slice(0, 2)}-${d.slice(2)}` : d;
    },
    money(v) {
      const clean = String(v).replace(/[^0-9.]/g, '');
      const [i, f] = clean.split('.');
      const int = (i || '').replace(/^0+(?=\d)/, '').replace(/\B(?=(\d{3})+(?!\d))/g, ',');
      return f !== undefined ? `${int}.${f.slice(0, 2)}` : int;
    }
  };
  document.addEventListener('input', e => {
    const el = e.target;
    if (el.dataset && el.dataset.mask && masks[el.dataset.mask]) {
      el.value = masks[el.dataset.mask](el.value);
    }
    if (el.id === 'zip' || el.id === 'opZip') {
      const d = digits(el.value).slice(0, 9);
      el.value = d.length > 5 ? `${d.slice(0, 5)}-${d.slice(5)}` : d;
    } else if (['routing', 'accountNumber', 'accountNumber2'].includes(el.id) || el.dataset.name === 'oSsn4') {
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
  function einValid(v) {
    const d = digits(v);
    if (d.length !== 9) return false;
    const invalidPrefixes = ['00', '07', '08', '09', '17', '18', '19', '28', '29', '49', '69', '70', '78', '79', '89', '96', '97'];
    return !invalidPrefixes.includes(d.slice(0, 2));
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
    let required = el.hasAttribute('required');
    const reqIf = el.dataset.reqIf;
    if (reqIf) {
      const neg = reqIf.startsWith('!');
      const ref = form.elements[reqIf.replace('!', '')];
      required = neg ? !ref.checked : ref.checked;
    }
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
        case 'ein': ok = einValid(v); break;
        case 'pastdate': { const d = new Date(v); ok = !isNaN(d) && d <= new Date() && d.getFullYear() > 1800; break; }
        case 'url': try { const u = new URL(v.startsWith('http') ? v : 'https://' + v); ok = /\./.test(u.hostname); } catch { ok = false; } break;
        case 'minlen': ok = v.length >= Number(arg); break;
        case 'nopobox': ok = !/\b(p\.?\s*o\.?\s*box|post\s*office\s*box)\b/i.test(v); break;
        case 'zip': ok = /^\d{5}(-\d{4})?$/.test(v); break;
        case 'descriptor': ok = /^[A-Za-z0-9 .\-]{5,22}$/.test(v) && /[A-Za-z]/.test(v); break;
        case 'money': ok = money(v) > 0; break;
        case 'maxticket': ok = money(v) > 0 && money(v) >= money(form.elements.avgTicket.value); break;
        case 'aba': ok = abaValid(v); break;
        case 'acct': ok = /^\d{4,17}$/.test(v); break;
        case 'pct': ok = Number(v) >= 0 && Number(v) <= 100; break;
        case 'adult': { const a = ageFrom(v); ok = a >= 18 && a < 120; break; }
        case 'ssn4': ok = /^\d{4}$/.test(v); break;
        case 'signature': {
          const norm = s => s.toLowerCase().replace(/[^a-z]/g, '');
          const expected = norm(form.elements.firstName.value + form.elements.lastName.value);
          const given = norm(v);
          ok = expected.length > 0 && given.startsWith(norm(form.elements.firstName.value)) && given.endsWith(norm(form.elements.lastName.value));
          break;
        }
      }
    }
    field.classList.toggle('invalid', !ok);
    field.classList.toggle('valid', ok && !!v);
    return ok;
  }

  function validateGroup(name, panel, errKey) {
    const inputs = $$(`input[name="${name}"]`, panel);
    if (!inputs.length) return true;
    const ok = inputs.some(i => i.checked);
    const err = $(`[data-error-for="${errKey || name}"]`, panel);
    if (err) err.style.display = ok ? 'none' : 'block';
    return ok;
  }

  function validateStep(i) {
    const panel = panels[i];
    let ok = true;
    let firstBad = null;
    $$('input, select, textarea', panel).forEach(el => {
      if (el.type === 'radio' || el.type === 'checkbox' || el.type === 'file' || el.readOnly) return;
      if (!validateField(el)) { ok = false; firstBad = firstBad || el; }
    });

    // Groups
    const groups = { 1: ['entityType'], 4: ['products', 'terminated'], 6: ['plan'] }[i] || [];
    groups.forEach(g => { if (!validateGroup(g, panel)) { ok = false; firstBad = firstBad || $(`[data-group="${g}"]`, panel); } });

    if (i === 3) {
      const r = validateOwners();
      if (!r) { ok = false; firstBad = firstBad || $('#owners'); }
    }
    if (i === 6) {
      const badDoc = validateDocuments(panel);
      if (badDoc) { ok = false; firstBad = firstBad || badDoc; }
    }
    if (i === 4) {
      if (!updateSplit()) { ok = false; firstBad = firstBad || $('#split-total'); }
    }
    if (i === 7) {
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
    if (el.type === 'radio' || el.type === 'checkbox') {
      const err = $(`[data-error-for="${el.name}"]`);
      if (err && el.checked) err.style.display = 'none';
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

  /* ---------- Entity type adjustments ---------- */
  function onEntityChange() {
    const v = (form.elements.entityType.value || '');
    const sole = v === 'Sole proprietorship';
    $('#ein-label').textContent = sole ? 'EIN or SSN' : 'Employer Identification Number (EIN)';
    $('#ein-hint').textContent = sole ? 'Sole proprietors without an EIN may use their SSN.' : '9 digits, issued by the IRS.';
    form.elements.ein.dataset.validate = sole ? 'ninedigits' : 'ein';
    form.elements.ein.dataset.mask = sole ? '' : 'ein';
  }
  // Extra validator for SSN-or-EIN
  const _vf = validateField;
  validateField = function (el) { // eslint-disable-line no-func-assign
    if (el.dataset.validate === 'ninedigits') {
      const f = el.closest('.field');
      const ok = digits(el.value).length === 9;
      f.classList.toggle('invalid', !ok); f.classList.toggle('valid', ok);
      return ok;
    }
    return _vf(el);
  };
  $$('input[name="entityType"]').forEach(r => r.addEventListener('change', onEntityChange));

  /* ---------- Description counter ---------- */
  const desc = form.elements.description;
  const updateCount = () => { $('#desc-count').textContent = desc.value.length; };
  desc.addEventListener('input', updateCount);

  /* ---------- Operating address toggle ---------- */
  const same = $('#sameOperating');
  const opWrap = $('#operating-wrap');
  const syncOp = () => { opWrap.hidden = same.checked; };
  same.addEventListener('change', syncOp);

  /* ---------- Descriptor auto-suggest ---------- */
  form.elements.legalName.addEventListener('change', () => {
    const d = form.elements.descriptor;
    if (!d.value) {
      const base = (form.elements.dba.value || form.elements.legalName.value)
        .replace(/,?\s*(inc|llc|corp|co|ltd|l\.l\.c)\.?$/i, '').replace(/[^A-Za-z0-9 .\-]/g, '').trim().toUpperCase().slice(0, 22);
      d.value = base;
    }
    if (!form.elements.accountHolder.value) form.elements.accountHolder.value = form.elements.legalName.value;
  });

  /* ---------- Routing number feedback ---------- */
  form.elements.routing.addEventListener('input', e => {
    const v = e.target.value;
    const hint = $('#routing-hint');
    if (v.length === 9 && abaValid(v)) { hint.textContent = '✓ Valid routing number format'; hint.style.color = 'var(--jade)'; }
    else { hint.textContent = 'Found at the bottom-left of a check.'; hint.style.color = ''; }
  });

  /* ---------- Processing split ---------- */
  function updateSplit() {
    const vals = $$('[data-split]').map(i => Number(i.value) || 0);
    const total = vals.reduce((a, b) => a + b, 0);
    const box = $('#split-total');
    box.querySelector('b').textContent = total + '%';
    box.classList.toggle('good', total === 100);
    box.classList.toggle('bad', total !== 100);
    box.querySelector('span').textContent = total === 100 ? 'Total' : 'Total must equal 100%';
    return total === 100;
  }
  $$('[data-split]').forEach(i => i.addEventListener('input', updateSplit));

  /* ---------- Owners ---------- */
  const ownersEl = $('#owners');
  const tpl = $('#owner-template');

  function renumberOwners() {
    $$('[data-owner]', ownersEl).forEach((card, idx) => {
      card.querySelector('[data-owner-title]').textContent = idx === 0 ? 'Owner 1 (you)' : `Owner ${idx + 1}`;
      const f = card.querySelector('[data-name="oFirst"]').value, l = card.querySelector('[data-name="oLast"]').value;
      card.querySelector('[data-initials]').textContent = (f[0] || '') + (l[0] || '') || idx + 1;
      card.querySelector('[data-remove-owner]').hidden = idx === 0;
    });
    $('#add-owner').hidden = $$('[data-owner]', ownersEl).length >= 4;
  }
  function addOwner(data) {
    const node = tpl.content.firstElementChild.cloneNode(true);
    if (data) {
      $$('[data-name]', node).forEach(i => {
        const k = i.dataset.name;
        if (k in data) { if (i.type === 'checkbox') i.checked = !!data[k]; else i.value = data[k]; }
      });
    }
    node.querySelector('[data-remove-owner]').addEventListener('click', () => { node.remove(); renumberOwners(); saveDraft(); });
    node.addEventListener('input', () => renumberOwners());
    ownersEl.appendChild(node);
    renumberOwners();
    return node;
  }
  $('#add-owner').addEventListener('click', () => {
    const n = addOwner();
    n.scrollIntoView({ behavior: 'smooth', block: 'center' });
    setTimeout(() => n.querySelector('input').focus({ preventScroll: true }), 300);
  });

  function validateOwners() {
    let ok = true;
    const cards = $$('[data-owner]', ownersEl);
    let pctTotal = 0, control = false;
    cards.forEach(card => {
      $$('.input', card).forEach(i => { if (!validateField(i)) ok = false; });
      pctTotal += Number(card.querySelector('[data-name="oPct"]').value) || 0;
      if (card.querySelector('[data-name="oControl"]').checked) control = true;
    });
    if (pctTotal > 100) { ok = false; toast('Total ownership cannot exceed 100%.'); }
    if (!control) {
      ok = false;
      toast('Mark at least one person with significant management responsibility.');
      cards[0] && cards[0].querySelector('[data-name="oControl"]').closest('.checkline').classList.add('invalid');
    } else {
      $$('[data-name="oControl"]', ownersEl).forEach(c => c.closest('.checkline').classList.remove('invalid'));
    }
    const cert = $('#ownersCertified');
    $('#owners-certify-line').classList.toggle('invalid', !cert.checked);
    if (!cert.checked) ok = false;
    return ok;
  }
  function ownersData(includeSensitive) {
    return $$('[data-owner]', ownersEl).map(card => {
      const o = {};
      $$('[data-name]', card).forEach(i => {
        if (!includeSensitive && i.hasAttribute('data-sensitive')) return;
        o[i.dataset.name] = i.type === 'checkbox' ? i.checked : i.value;
      });
      return o;
    });
  }
  function prefillFirstOwner() {
    const first = $('[data-owner]', ownersEl);
    if (!first) return;
    const set = (k, v) => { const i = first.querySelector(`[data-name="${k}"]`); if (i && !i.value) i.value = v; };
    set('oFirst', form.elements.firstName.value);
    set('oLast', form.elements.lastName.value);
    set('oEmail', form.elements.email.value);
    const role = form.elements.jobTitle.value;
    if (role && !/other/i.test(role)) set('oTitle', role.split(' / ')[0]);
    const entity = form.elements.entityType.value;
    if (/Sole|Single-member/.test(entity)) set('oPct', '100');
    renumberOwners();
  }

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
  // Label the statement slots with the last 3 full calendar months
  $$('[data-month-label]').forEach(el => { el.textContent = monthName(el.dataset.monthLabel); });
  $$('.dropzone[data-month-offset]').forEach(dz => {
    dz.dataset.docLabel = `Bank statement — ${monthName(dz.dataset.monthOffset)}`;
  });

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
      if (files && files.length) {
        if (files.length > 1) toast('One file per slot — we used the first file.');
        accept(files[0]);
      }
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
      if (!el.name || el.type === 'file' || el.closest('[data-owner]')) return;
      if (!includeSensitive && (el.hasAttribute('data-sensitive') || el.type === 'password' || el.name === 'signature')) return;
      if (el.type === 'checkbox') {
        if ($$(`input[name="${el.name}"]`, form).length > 1) {
          data[el.name] = data[el.name] || [];
          if (el.checked) data[el.name].push(el.value);
        } else data[el.name] = el.checked;
      } else if (el.type === 'radio') {
        if (el.checked) data[el.name] = el.value;
      } else data[el.name] = el.value;
    });
    data.owners = ownersData(includeSensitive);
    return data;
  }
  let saveTimer;
  function saveDraft() {
    if (submitted) return; // never re-save a draft once the application is submitted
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
    const d = raw.data;
    Object.entries(d).forEach(([k, v]) => {
      if (k === 'owners') return;
      const els = $$(`[name="${k}"]`, form);
      els.forEach(el => {
        if (el.closest('[data-owner]')) return;
        if (el.type === 'checkbox') el.checked = Array.isArray(v) ? v.includes(el.value) : !!v;
        else if (el.type === 'radio') el.checked = el.value === v;
        else el.value = v;
      });
    });
    (d.owners || []).forEach(o => addOwner(o));
    maxReached = Math.min(raw.maxReached || 0, TOTAL - 1);
    // Sensitive fields (password, tax ID, bank numbers) aren't stored, so the user resumes at step 1
    current = 0;
    toast('Welcome back — we restored your saved progress. Sensitive fields need to be re-entered.');
    return true;
  }

  /* ---------- Review ---------- */
  function mask(v, keep = 4) { const s = String(v || ''); return s ? '•••• ' + s.slice(-keep) : '—'; }
  function renderReview() {
    const f = form.elements;
    const val = n => (f[n] && f[n].value) ? f[n].value : '—';
    const products = $$('input[name="products"]:checked').map(i => i.value).join(', ') || '—';
    const owners = ownersData(true);
    const addr = [val('addr1'), f.addr2.value, `${val('city')}, ${val('state')} ${val('zip')}`].filter(Boolean).join(', ');
    const industryText = f.industry.selectedOptions[0] ? f.industry.selectedOptions[0].textContent : '—';
    const sec = (title, step, rows) => `
      <div class="review-section">
        <div class="rhead"><h4>${esc(title)}</h4><button type="button" class="link-btn" data-goto="${step}">Edit</button></div>
        <dl class="review-dl">${rows.map(([k, v]) => `<div><dt>${esc(k)}</dt><dd>${esc(v)}</dd></div>`).join('')}</dl>
      </div>`;
    const html = [
      sec('Account', 0, [['Applicant', `${val('firstName')} ${val('lastName')}`], ['Role', val('jobTitle')], ['Email', val('email')], ['Phone', val('phone')]]),
      sec('Business', 1, [['Legal name', val('legalName')], ['DBA', f.dba.value || '—'], ['Structure', f.entityType.value || '—'], ['Tax ID', mask(digits(f.ein.value))], ['Established', val('incDate')], ['State of formation', val('incState')], ['Industry', industryText], ['Website', val('website')]]),
      sec('Address & contact', 2, [['Registered address', addr], ['Operating address', same.checked ? 'Same as registered' : [val('opAddr1'), val('opCity'), val('opState'), val('opZip')].join(', ')], ['Support email', val('supportEmail')], ['Statement descriptor', val('descriptor').toUpperCase()]]),
      sec('Owners', 3, owners.flatMap((o, i) => [[`Owner ${i + 1}`, `${o.oFirst} ${o.oLast} · ${o.oTitle}`], ['Ownership / SSN', `${o.oPct || 0}% · SSN ${mask(o.oSsn4)}${o.oControl ? ' · Control person' : ''}`]])),
      sec('Processing', 4, [['Products', products], ['Monthly volume', fmtMoney(money(f.monthlyVolume.value))], ['Average / largest ticket', `${fmtMoney(money(f.avgTicket.value))} / ${fmtMoney(money(f.maxTicket.value))}`], ['Channel split', `${f.pctOnline.value}% online · ${f.pctInPerson.value}% in person · ${f.pctKeyed.value}% keyed`], ['Fulfillment', val('fulfillment')], ['Refund policy', val('refundPolicy')]]),
      sec('Payouts', 5, [['Account holder', val('accountHolder')], ['Account type', val('accountType')], ['Routing number', val('routing')], ['Account number', mask(f.accountNumber.value)], ['Schedule', f.payoutSchedule.value || 'Daily']]),
      sec('Plan', 6, [['Selected plan', f.plan.value || '—'], ['Referral', f.referral.value || '—']]),
      sec('Documents', 6, $$('.dropzone').filter(dz => uploads.has(dz.querySelector('input').name) || dz.hasAttribute('data-required'))
        .map(dz => { const u = uploads.get(dz.querySelector('input').name); return [dz.dataset.docLabel, u ? `✓ ${u.file.name}` : 'Missing']; }))
    ].join('');
    $('#review').innerHTML = html;
    $$('#review [data-goto]').forEach(b => b.addEventListener('click', () => go(Number(b.dataset.goto))));
    $('#signDate').value = new Date().toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric' });
  }

  /* ---------- Navigation ---------- */
  function render() {
    panels.forEach((p, i) => p.classList.toggle('active', i === current));
    stepperItems.forEach((li, i) => {
      li.classList.toggle('active', i === current);
      li.classList.toggle('done', i < maxReached && i !== current || (i < current));
      li.classList.toggle('clickable', i <= maxReached);
      li.querySelector('.num').textContent = (li.classList.contains('done') && i !== current) ? '✓' : i + 1;
    });
    const pct = Math.round((current / TOTAL) * 100);
    $('#progress-bar').style.width = Math.max(4, pct) + '%';
    $('#progress-step').textContent = `Step ${current + 1} of ${TOTAL}`;
    $('#progress-pct').textContent = `${pct}% complete`;
    backBtn.style.visibility = current === 0 ? 'hidden' : 'visible';
    nextBtn.innerHTML = current === TOTAL - 1 ? 'Submit application <span class="arrow">→</span>' : 'Continue <span class="arrow">→</span>';
    if (current === 3) prefillFirstOwner();
    if (current === 6) {
      const n = `${form.elements.firstName.value} ${form.elements.lastName.value}`.trim();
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
  const FORMINIT_FORM_ID = 'jp8e5p3qzlx'; // the Form ID from the request
  let forminit = null; // created on first submit
  let sending = false;
  let submitted = false;

  const onlyDigits = v => (v || '').replace(/\D/g, '');
  // US numbers to E.164 (+1XXXXXXXXXX); Forminit requires a + and country code on phone fields.
  const toE164 = v => { const d = onlyDigits(v).replace(/^1(?=\d{10}$)/, ''); return d.length === 10 ? '+1' + d : (d ? '+' + d : ''); };
  const deCurly = v => (v || '').replace(/[\u2018\u2019]/g, "'"); // curly apostrophes reject sender names

  // Build the Forminit payload by hand so files (held in `uploads`) and the repeatable owner
  // cards (which use data-name, not name) are included — and so the account PASSWORD is never
  // sent (Forminit must not receive passwords; https://forminit.com/setup.md, Ground rules).
  function buildForminitData() {
    const f = form.elements;
    const fd = new FormData();
    const add = (key, val) => { if (val !== undefined && val !== null && String(val).trim() !== '') fd.append(key, String(val)); };

    // Applicant (the person submitting) — Forminit sender fields
    add('fi-sender-firstName', deCurly(f.firstName.value));
    add('fi-sender-lastName', deCurly(f.lastName.value));
    add('fi-sender-email', f.email.value);
    add('fi-sender-phone', toE164(f.phone.value));
    add('fi-sender-country', 'US');
    add('fi-sender-position', f.jobTitle.value);
    add('fi-checkbox-marketingOptIn', f.marketingOptIn.checked ? 'yes' : '');

    // Business
    add('fi-radio-entityType', f.entityType.value);
    add('fi-text-legalName', f.legalName.value);
    add('fi-text-dba', f.dba.value);
    add('fi-text-taxId', f.ein.value);
    add('fi-date-establishedDate', f.incDate.value);
    add('fi-text-stateOfFormation', f.incState.value);
    add('fi-select-employees', f.employees.value);
    add('fi-select-industry', f.industry.selectedOptions[0] ? f.industry.selectedOptions[0].textContent : f.industry.value);
    add('fi-text-industryMcc', f.industry.value);
    add('fi-url-website', f.website.value);
    add('fi-text-businessDescription', f.description.value);

    // Address & contact
    add('fi-text-registeredAddress', [f.addr1.value, f.addr2.value].filter(Boolean).join(', '));
    add('fi-text-city', f.city.value);
    add('fi-text-state', f.state.value);
    add('fi-text-zip', f.zip.value);
    add('fi-checkbox-operatingSameAsRegistered', f.sameOperating.checked ? 'yes' : '');
    if (!f.sameOperating.checked) {
      add('fi-text-operatingAddress', [f.opAddr1.value, f.opAddr2.value, f.opCity.value, f.opState.value, f.opZip.value].filter(Boolean).join(', '));
    }
    add('fi-email-supportEmail', f.supportEmail.value);
    add('fi-phone-supportPhone', toE164(f.supportPhone.value));
    add('fi-text-statementDescriptor', (f.descriptor.value || '').toUpperCase());

    // Beneficial owners (1–4) — numbered so each fi-* name is unique
    const owners = $$('[data-owner]', ownersEl);
    add('fi-number-ownerCount', String(owners.length));
    owners.forEach((card, idx) => {
      const i = idx + 1;
      const g = n => { const el = card.querySelector(`[data-name="${n}"]`); return el ? el.value : ''; };
      const ctrl = card.querySelector('[data-name="oControl"]');
      add(`fi-text-owner${i}_firstName`, deCurly(g('oFirst')));
      add(`fi-text-owner${i}_lastName`, deCurly(g('oLast')));
      add(`fi-text-owner${i}_title`, g('oTitle'));
      add(`fi-number-owner${i}_ownershipPct`, onlyDigits(g('oPct')));
      add(`fi-date-owner${i}_dob`, g('oDob'));
      add(`fi-text-owner${i}_ssnLast4`, g('oSsn4'));
      add(`fi-email-owner${i}_email`, g('oEmail'));
      add(`fi-text-owner${i}_homeAddress`, g('oAddr'));
      add(`fi-checkbox-owner${i}_controlPerson`, ctrl && ctrl.checked ? 'yes' : '');
    });
    add('fi-checkbox-ownersCertified', f.ownersCertified.checked ? 'yes' : '');

    // Processing
    $$('input[name="products"]:checked').forEach(cb => fd.append('fi-checkbox-products[]', cb.value));
    add('fi-text-monthlyVolume', f.monthlyVolume.value);
    add('fi-text-avgTicket', f.avgTicket.value);
    add('fi-text-maxTicket', f.maxTicket.value);
    add('fi-number-pctOnline', f.pctOnline.value);
    add('fi-number-pctInPerson', f.pctInPerson.value);
    add('fi-number-pctKeyed', f.pctKeyed.value);
    add('fi-select-fulfillment', f.fulfillment.value);
    add('fi-select-refundPolicy', f.refundPolicy.value);
    add('fi-select-refundRate', f.refundRate.value);
    add('fi-text-previousProcessor', f.prevProcessor.value);
    add('fi-radio-priorTermination', f.terminated.value);

    // Payouts
    add('fi-text-accountHolder', f.accountHolder.value);
    add('fi-text-routingNumber', f.routing.value);
    add('fi-select-accountType', f.accountType.value);
    add('fi-text-bankAccountNumber', f.accountNumber.value);
    add('fi-radio-payoutSchedule', f.payoutSchedule.value);

    // Plan & referral
    add('fi-radio-plan', f.plan.value);
    add('fi-select-referral', f.referral.value);
    add('fi-text-promoCode', f.promo.value);

    // Agreements & signature
    ['agreeTerms', 'agreeVerify', 'agreeAccurate', 'agreeProhibited'].forEach(n => add('fi-checkbox-' + n, f[n].checked ? 'yes' : ''));
    add('fi-text-signature', deCurly(f.signature.value));
    add('fi-date-signedDate', new Date().toISOString().slice(0, 10));

    // Documents (held in memory in `uploads`, one file per slot)
    const fileNames = {
      docStatement1: 'fi-file-bankStatement1', docStatement2: 'fi-file-bankStatement2', docStatement3: 'fi-file-bankStatement3',
      docLicenseFront: 'fi-file-licenseFront', docLicenseBack: 'fi-file-licenseBack', docEin: 'fi-file-einLetter'
    };
    Object.entries(fileNames).forEach(([k, name]) => { const u = uploads.get(k); if (u && u.file) fd.append(name, u.file); });

    return fd;
  }

  function forminitError(error) {
    const FIELD_ERRORS = {
      'sender.firstName': 'Please check the applicant first name — use only letters, spaces, hyphens, apostrophes and periods.',
      'sender.lastName': 'Please check the applicant last name — use only letters, spaces, hyphens, apostrophes and periods.',
      'sender.email': 'Please enter a valid applicant email address.',
      'sender.phone': 'Please enter a valid applicant phone number with its country code.',
      'supportEmail': 'Please enter a valid support email address.',
      'supportPhone': 'Please enter a valid support phone number with its country code.',
      'website': 'Please enter a full website address, like https://example.com.'
    };
    const field = (error && error.fieldName) || (/['"]([^'"]+)['"]/.exec((error && error.message) || '') || [])[1];
    if (field && FIELD_ERRORS[field]) return FIELD_ERRORS[field];
    if (error && error.error === 'TOO_MANY_REQUESTS') return 'Please wait a few seconds and submit again.';
    return 'Something went wrong submitting your application. Please try again.';
  }

  function showSuccess() {
    const f = form.elements;
    const ref = 'ZP-' + Math.random().toString(36).slice(2, 6).toUpperCase() + '-' + Date.now().toString().slice(-4);
    clearTimeout(saveTimer);
    try { localStorage.removeItem(DRAFT_KEY); } catch (_) {}
    $('#ref-id').textContent = ref;
    $('#success-msg').textContent = `Thanks, ${f.firstName.value}. We've received the application for ${f.dba.value || f.legalName.value}. A confirmation will be sent to ${f.email.value}.`;
    $('#tl-submitted').textContent = new Date().toLocaleString('en-US', { dateStyle: 'medium', timeStyle: 'short' });
    // Clear sensitive values and uploaded files from memory after submission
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
    const fd = buildForminitData();
    // Forminit caps a request at 25 MB including fields; stop above 24 MB of files.
    let bytes = 0;
    fd.forEach(v => { if (v instanceof File) bytes += v.size; });
    if (bytes > 24 * 1024 * 1024) { toast('Uploaded documents must total 24 MB or less — please remove or compress a file.'); go(6); return; }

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
  const restored = restoreDraft();
  if (!$('[data-owner]', ownersEl)) addOwner();
  const planParam = new URLSearchParams(location.search).get('plan');
  if (planParam) {
    const r = $(`input[name="plan"][value="${planParam.charAt(0).toUpperCase() + planParam.slice(1).toLowerCase()}"]`);
    if (r) r.checked = true;
  }
  onEntityChange(); syncOp(); updateSplit(); updateCount();
  if (!restored) current = 0;
  render();
})();

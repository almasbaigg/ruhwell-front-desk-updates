if (/Mac/i.test(navigator.platform)) { const m = () => document.body.classList.add('mac'); if (document.body) m(); else document.addEventListener('DOMContentLoaded', m); }
/* Ruhwell Front Desk — shared helpers, state, templates, patients index and statuses.
   Loaded first; every other screen file builds on these. */
const $ = (id) => document.getElementById(id);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const digits = (s) => String(s || '').replace(/\D/g, '').replace(/^1(?=\d{10}$)/, '');
const fmtPhone = (s) => { const d = digits(s); return d.length === 10 ? `(${d.slice(0, 3)}) ${d.slice(3, 6)}-${d.slice(6)}` : (s || ''); };
const initials = (p) => (((p.first || p.last || '?')[0]) + (((p.first && p.last) ? p.last[0] : '') || '')).toUpperCase();
// RxNT sometimes stores names in ALL CAPS: show them in normal case (McDonald, O'Brien, Smith-Jones kept right).
function niceCase(s) {
  s = String(s || '').trim(); if (!s || s !== s.toUpperCase() || !/[A-Z]{2}/.test(s)) return s;
  return s.toLowerCase().replace(/(^|[\s\-'’])([a-z])/g, (m, a, b) => a + b.toUpperCase()).replace(/\bMc([a-z])/g, (m, c) => 'Mc' + c.toUpperCase());
}
const fullName = (p) => `${niceCase(p.first)} ${niceCase(p.last)}`.trim() || fmtPhone(p.phone) || 'Unknown';
const fmtTime = (iso) => { const d = new Date(iso); return isNaN(d) ? '' : d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }); };
const shortWhen = (iso) => { const d = new Date(iso); return d.toDateString() === new Date().toDateString() ? fmtTime(d) : d.toLocaleDateString([], { month: 'short', day: 'numeric' }); };
const fmtDateShort = (iso) => { const d = new Date(iso); return isNaN(d) ? '' : d.toLocaleDateString([], { weekday: 'short', month: 'short', day: 'numeric' }); };
const ymd = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const parseYmd = (s) => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
const addDays = (s, n) => { const d = parseYmd(s); d.setDate(d.getDate() + n); return ymd(d); };
const hoursSince = (iso) => (Date.now() - new Date(iso)) / 36e5;
const dayLabel = (iso) => { const d = new Date(iso), t = new Date(); t.setHours(0, 0, 0, 0); const diff = Math.round((t - new Date(d.getFullYear(), d.getMonth(), d.getDate())) / 864e5); return diff <= 0 ? 'Today' : diff === 1 ? 'Yesterday' : diff < 7 ? d.toLocaleDateString([], { weekday: 'long' }) : d.toLocaleDateString([], { month: 'short', day: 'numeric' }); };
const waitLabel = (iso) => { const m = Math.max(0, Math.round((Date.now() - new Date(iso)) / 60000)); return m < 60 ? `${m} min` : m < 1440 ? `${Math.floor(m / 60)} h${m % 60 && m < 600 ? ` ${m % 60} m` : ''}` : `${Math.floor(m / 1440)} d`; };
const ago = (iso) => { if (!iso) return 'never'; const m = Math.round((Date.now() - new Date(iso)) / 60000); return m < 1 ? 'just now' : m < 60 ? `${m}m ago` : m < 1440 ? `${Math.round(m / 60)}h ago` : `${Math.round(m / 1440)}d ago`; };
const isMac = navigator.platform.toLowerCase().includes('mac');
// Small remembered choices (filters), kept on this computer only.
const remember = (k, v) => { try { localStorage.setItem('rfd-' + k, v); } catch {} };
const recall = (k, d) => { try { return localStorage.getItem('rfd-' + k) || d; } catch { return d; } };
const I = {
  send: '<svg viewBox="0 0 24 24"><path d="M4 12l16-8-6 16-2-7z"/></svg>',
  msg: '<svg viewBox="0 0 24 24"><path d="M4 20l1.2-4A8 8 0 1 1 8 19z"/></svg>',
  plus: '<svg viewBox="0 0 24 24"><path d="M12 5v14M5 12h14"/></svg>',
  x: '<svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6L6 18"/></svg>',
  check: '<svg viewBox="0 0 24 24"><path d="M5 12l5 5L20 7"/></svg>',
  phone: '<svg viewBox="0 0 24 24"><path d="M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2"/></svg>',
  edit: '<svg viewBox="0 0 24 24"><path d="M4 20h4L19 9l-4-4L4 16z"/></svg>',
  bell: '<svg viewBox="0 0 24 24"><path d="M6 8a6 6 0 1 1 12 0c0 7 3 9 3 9H3s3-2 3-9"/><path d="M10.3 21a1.9 1.9 0 0 0 3.4 0"/></svg>',
  user: '<svg viewBox="0 0 24 24"><circle cx="12" cy="8" r="4"/><path d="M4 21c1-4 4-6 8-6s7 2 8 6"/></svg>',
  newp: '<svg viewBox="0 0 24 24"><circle cx="10" cy="8" r="4"/><path d="M3 21c1-4 3.6-6 7-6 1.4 0 2.6.3 3.6.9M18 14v6M15 17h6"/></svg>',
  follow: '<svg viewBox="0 0 24 24"><path d="M20 11a8 8 0 1 0-2.3 5.7M20 4v7h-7"/></svg>',
  clock: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg>',
  printer: '<svg viewBox="0 0 24 24"><path d="M7 9V3h10v6"/><rect x="3" y="9" width="18" height="8" rx="2"/><path d="M7 14h10v7H7z"/></svg>',
  clockd: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="9" stroke-dasharray="3 3"/><path d="M12 7v5l3 2"/></svg>',
  okc: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/><path d="M8 12l3 3 5-6"/></svg>',
  xc: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/><path d="M9 9l6 6M15 9l-6 6"/></svg>',
  noshow: '<svg viewBox="0 0 24 24"><circle cx="12" cy="8" r="4"/><path d="M4 21c1-4 4-6 8-6s7 2 8 6M3 3l18 18"/></svg>',
  chatok: '<svg viewBox="0 0 24 24"><path d="M4 20l1.2-4A8 8 0 1 1 8 19z"/><path d="M9 12l2 2 4-4"/></svg>',
  suitcase: '<svg viewBox="0 0 24 24"><rect x="3" y="7" width="18" height="13" rx="2"/><path d="M9 7V5a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2M3 13h18"/></svg>',
  lock: '<svg viewBox="0 0 24 24"><rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/></svg>',
  moon: '<svg viewBox="0 0 24 24"><path d="M20 14.5A8 8 0 1 1 9.5 4a6.5 6.5 0 0 0 10.5 10.5z"/></svg>',
  move: '<svg viewBox="0 0 24 24"><path d="M4 12h14M14 7l5 5-5 5"/></svg>',
  down: '<svg viewBox="0 0 24 24"><path d="M6 9l6 6 6-6"/></svg>',
  inbox: '<svg viewBox="0 0 24 24"><path d="M20 12H4M10 6l-6 6 6 6"/></svg>',
  cal: '<svg viewBox="0 0 24 24"><rect x="3" y="5" width="18" height="16" rx="3"/><path d="M3 10h18M8 3v4M16 3v4"/></svg>',
  pill: '<svg viewBox="0 0 24 24"><rect x="3.5" y="8.5" width="17" height="7" rx="3.5" transform="rotate(-45 12 12)"/><path d="M9.5 9.5l5 5"/></svg>',
  mail: '<svg viewBox="0 0 24 24"><rect x="3" y="5" width="18" height="14" rx="2"/><path d="M3 7l9 6 9-6"/></svg>',
};

let settings = null, accounts = { rxnt: {}, ringrx: {} }, info = null, sendFrom = '';
let visits = [], history = [], patients = [], confirmed = {}, idx = { byPhone: {}, byPid: {}, byChart: {}, phoneN: {}, nameN: {} };
let currentDate = ymd(), weekStart = null, weekData = {}, activePatient = null, pTab = 'contacts', pFilter = 'all', lastSync = null, busy = { high: 0, low: 0 }, localLoading = 0;

// Texts, Emails, Calls and Faxes share one set of filters: To do · All · Sent (Done for faxes) · Spam.
// Unread shows in the list itself (dot + bold), not as a separate filter.
const FILTER_LABEL = { needs: 'To Do' };
function filterCounts(id, counts) { for (const [k, n] of Object.entries(counts)) { const b = document.querySelector(`#${id} [data-f="${k}"]`); if (!b) continue; const c = b.querySelector('b'), was = c ? c.textContent : '';
  b.innerHTML = `${FILTER_LABEL[k] || b.textContent.replace(/\d+$/, '')}${n ? `<b>${n}</b>` : ''}`; if (n && was && was !== String(n)) lookPlay(b.querySelector('b'), 'count-up', 360); } }
const fixFilter = (v, allowed) => (allowed.includes(v) ? v : v === 'inbox' || v === 'unanswered' || v === 'in' ? 'all' : v === 'out' ? 'sent' : 'needs');
// Read and Done carry a time everywhere ("Read 9:42 PM", "Done 9:50 PM").
const stamp = (label, at) => (at ? `<span class="stamp">${esc(label)} ${esc(shortWhen(new Date(typeof at === 'number' ? at : at).toISOString()))}</span>` : '');

document.addEventListener('click', () => document.querySelectorAll('.more-menu').forEach((m) => m.classList.add('hidden')));
// Toasts. With an undo function they get an Undo button and stay a little longer (misclicks happen when rushing).
// Toasts say clearly whether something worked: a green tick for done, a red mark for didn't work (tone is
// given, or read from the words: "Couldn't…", "Failed…", "didn't…" are problems).
function toast(msg, undo, tone) {
  tone = tone || (/^(couldn'?t|could not|failed|not sent|error)|didn'?t work|didn'?t |can'?t /i.test(String(msg)) ? 'bad' : /\b(sent|saved|filed|exported|backed up|done|added|removed|moved|restored|copied|deleted|updated|marked|scheduled|archived|dismissed|cancel+ed|connected|signed)\b/i.test(String(msg)) ? 'ok' : '');
  if (typeof fbCard === 'function') return fbCard(String(msg), { undo, tone });
}
// Windows open with a spring and close by shrinking and fading (instant with Reduce Motion).
function openModal(html) { const M = $('modal'), o = $('overlay'), was = !o.classList.contains('hidden') && !o.classList.contains('ov-closing'); clearTimeout(closeModal.t); o.classList.remove('ov-closing'); M.innerHTML = html; o.classList.remove('hidden');
  M.classList.remove('m-open', 'm-swap'); aimModal(M, was); void M.offsetWidth; M.classList.add(was ? 'm-swap' : 'm-open'); }
// Where the last press was: a window grows out of it and folds back into it (movement in looks/new/motion.css).
let pressAt = null;
document.addEventListener('pointerdown', (e) => { if (e.target.closest && e.target.closest('#overlay, .pick-pop, .sub-overlay, .ask-overlay')) return; const b = e.target.closest && e.target.closest('button, .btn, a, [role=button], .ev, .item') || null; if (!b) return; const r = b.getBoundingClientRect(); pressAt = { x: r.left + r.width / 2, y: r.top + r.height / 2, at: Date.now() }; }, true);
function aimModal(M, keep) { if (keep) return; const r = M.getBoundingClientRect(), p = pressAt && Date.now() - pressAt.at < 2500 ? pressAt : null, x = p ? p.x - (r.left + r.width / 2) : 0, y = p ? p.y - (r.top + r.height / 2) : 24; M.style.setProperty('--dx', Math.round(x) + 'px'); M.style.setProperty('--dy', Math.round(y) + 'px'); M.style.setProperty('--ds', p ? '.16' : '.94'); }
// Scrolling to something glides, except with Reduce Motion (asked each time, so changing the setting counts at once).
const glide = () => (matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth');
function closeModal() {
  const o = $('overlay'); if (o.classList.contains('hidden')) return;
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) { o.classList.add('hidden'); return; }
  if (o.classList.contains('ov-closing')) return;
  // Closed while still opening: it folds back from where it is now, not from fully open.
  { const M = $('modal'), c = getComputedStyle(M), v = getComputedStyle(o); M.style.setProperty('--ct', c.transform || 'none'); M.style.setProperty('--co', c.opacity || '1'); o.style.setProperty('--co', v.opacity || '1'); }
  $('modal').classList.remove('m-open', 'm-swap'); o.classList.add('ov-closing'); clearTimeout(closeModal.t); closeModal.t = setTimeout(() => { o.classList.add('hidden'); o.classList.remove('ov-closing'); }, 235);
}
const modalLocked = () => !!$('modal').querySelector('.ring.counting, .send-list.live, .em-compose') || !!document.querySelector('.sub-overlay, .ec-prev-wrap');
$('overlay').addEventListener('mousedown', (e) => { if (e.target === $('overlay') && !modalLocked()) closeModal(); });
function paintTopbar() { $('topbar').classList.toggle('on', busy.high > 0 || localLoading > 0); }
window.api.onBusy((b) => { busy = b; if (typeof paintTopbar === 'function') paintTopbar(); if (typeof paintSync === 'function') paintSync(); });
const loading = async (fn) => { localLoading++; paintTopbar(); try { return await fn(); } finally { localLoading--; paintTopbar(); } };

/* ---------- Templates & messages ---------- */
// audience: after (checked-in) · upcoming (booked, not yet seen) · cancelled · any
const audienceOf = (t) => t.audience || (t.seenOnly || t.id === 'review' ? 'after' : 'any');
const tplById = (id) => (settings.templates || []).find((t) => t.id === id);
const ctxFor = (p) => p.cat === 'seen' ? 'after' : p.cat === 'cancelled' ? 'cancelled' : p.cat === 'pending' ? 'upcoming' : (p.lastVisit ? 'patient-seen' : 'patient');
function templatesFor(ctx) {
  return (settings.templates || []).filter((t) => {
    const a = audienceOf(t);
    if (a === 'any') return true;
    if (ctx === 'patient-seen' || ctx === 'patient') return true; // free compose from Patients: every template
    return a === ctx;
  });
}
function fill(text, p) {
  const when = p.start ? new Date(p.start) : null;
  return String(text || '')
    .replace(/\{first\}|\[First Name\]/gi, p.greet || p.first || '')
    .replace(/\{last\}|\[Last Name\]/gi, p.last || '')
    .replace(/\{date\}/gi, when ? when.toLocaleDateString([], { weekday: 'long', month: 'long', day: 'numeric' }) : '')
    .replace(/\{time\}/gi, when ? fmtTime(when) : '')
    .replace(/\{slots\}/gi, p.slots || '')
    .replace(/\{review_link\}|\[Review Link\]/gi, settings.reviewLink || '')
    .trim();
}
const withSig = (m) => { const sig = (settings.signature || '').trim(); return !m || !settings.signatureOn || !sig || /ruhwell\s?med(\.com)?\s*$/i.test(m) || /[—-]\s*Ruhwell Med/i.test(m) ? m : `${m}\n\n${sig}`; };
const finalMessage = (p) => withSig(String(p.text || '').trim());
function segments(msg) {
  const gsm = /^[\n\r @£$¥èéùìòÇØøÅåΔ_ΦΓΛΩΠΨΣΘΞÆæßÉ!"#¤%&'()*+,\-./0-9:;<=>?¡A-ZÄÖÑÜ§¿a-zäöñüà^{}\\[~\]|€]*$/.test(msg);
  const n = msg.length, per = gsm ? (n > 160 ? 153 : 160) : (n > 70 ? 67 : 70), parts = Math.max(1, Math.ceil(n / per));
  return `${n} characters · ${parts} text${parts > 1 ? 's' : ''}${settings.signatureOn && n ? ' · sign-off included' : ''}`;
}
const templateName = (p) => { const t = tplById(p.templateId); if (!t) return 'Custom message'; return t.name + (String(p.text || '').trim() !== fill(t.text, p) ? ' (edited)' : ''); };
const greetName = (p, rec) => (rec && rec.contactType === 'parent' && rec.contactName) ? rec.contactName : p.first;

/* Clinic hours and open slots, learned from the RxNT calendar itself (blocks + visits). No setup. */
const minsOf = (iso) => { const d = new Date(iso); return isNaN(d) ? NaN : d.getHours() * 60 + d.getMinutes(); };
const dayStore = {};   // every day the app has seen from RxNT
function inferHours() {
  let lo = Infinity, hi = -Infinity; const durs = {}, days = new Set();
  Object.entries(dayStore).forEach(([d, w]) => {
    if (!w || w.closed) return;
    const xs = [...(w.items || []), ...(w.blocks || [])];
    if (xs.length) days.add(parseYmd(d).getDay());
    xs.forEach((x) => { const a = minsOf(x.start), z = minsOf(x.end); if (isFinite(a)) lo = Math.min(lo, a); if (isFinite(z)) hi = Math.max(hi, z); });
    (w.items || []).forEach((v) => { const m = Math.round((new Date(v.end) - new Date(v.start)) / 60000); if (m >= 10 && m <= 120) durs[m] = (durs[m] || 0) + 1; });
  });
  const slot = +(Object.entries(durs).sort((a, b) => b[1] - a[1])[0] || [20])[0] || 20;
  if (!isFinite(lo) || !isFinite(hi) || hi - lo < 120) { lo = 600; hi = 1020; }
  return { start: lo, end: hi, slot: Math.max(15, Math.min(slot, 60)), days: days.size ? [...days] : [1, 2, 3, 4, 5] };
}
function freeRanges(d, w, H) {
  if (!w || w.closed || !H.days.includes(parseYmd(d).getDay())) return [];
  const taken = [...(w.items || []).filter((v) => category(v) !== 'cancelled'), ...(w.blocks || [])].map((x) => [minsOf(x.start), minsOf(x.end || x.start)]);
  const nowM = d === ymd() ? new Date().getHours() * 60 + new Date().getMinutes() : -1;
  if (d < ymd()) return [];
  const out = []; let runA = null, m = H.start;
  for (; m + H.slot <= H.end; m += H.slot) {
    const free = m > nowM && !taken.some(([a, b]) => m < b && m + H.slot > a);
    if (free) { if (runA == null) runA = m; } else if (runA != null) { out.push([runA, m]); runA = null; }
  }
  if (runA != null) out.push([runA, m]);
  return out;
}
async function openSlots(limit = 3) {
  const from = addDays(ymd(), 1), data = { ...(await window.api.rxntRange(from, 7)) };
  Object.assign(dayStore, data);
  const H = inferHours(), out = [];
  for (let i = 0; i < 7 && out.length < limit; i++) {
    const d = addDays(from, i); let perDay = 0;
    for (const [a, z] of freeRanges(d, data[d], H)) {
      for (let m = a; m + H.slot <= z && out.length < limit && perDay < 2; m += H.slot * 3) {
        const dt = parseYmd(d); dt.setHours(Math.floor(m / 60), m % 60);
        out.push(`${dt.toLocaleDateString([], { weekday: 'short' })} ${dt.getMonth() + 1}/${dt.getDate()} at ${fmtTime(dt)}`); perDay++;
      }
      if (out.length >= limit || perDay >= 2) break;
    }
  }
  return out.length > 1 ? out.slice(0, -1).join(', ') + ' or ' + out[out.length - 1] : (out[0] || 'later this week');
}
const hm = (m) => fmtTime(new Date(2000, 0, 1, Math.floor(m / 60), m % 60));

// Composer: template chips + editable message box.
// Templates in the composer: the 3 most likely for this situation, then "More" for the rest (not all at once).
// Likely = fits what just happened (missed call or voicemail, visit today, upcoming visit, cancellation), then the
// ones used most on this computer.
function tplUse() { try { return JSON.parse(localStorage.getItem('tplUse') || '{}'); } catch { return {}; } }
function tplUsed(id) { try { const u = tplUse(); u[id] = (u[id] || 0) + 1; localStorage.setItem('tplUse', JSON.stringify(u)); } catch {} }
function rankTemplates(tpls, p) {
  const want = [];
  const c = typeof lastCall === 'function' && p.phone ? lastCall(p.phone) : null;
  if (c && (c.missed || c.voicemail) && Date.now() - new Date(c.at) < 3 * 864e5) want.push(c.voicemail ? 'missed-vm' : 'missed');
  const ctx = ctxFor(p); if (ctx === 'after' || ctx === 'cancelled' || ctx === 'upcoming') want.push(ctx);
  if (p.nextVisit && new Date(p.nextVisit) > Date.now()) want.push('upcoming');
  const u = tplUse(), dflt = settings.defaultByType || {};
  const score = (t) => { const a = audienceOf(t); let sc = u[t.id] || 0;
    want.forEach((w, k) => { const hit = w === 'missed-vm' ? (a === 'missed' && t.forVoicemail) : a === w && !(w === 'missed' && t.forVoicemail); if (hit) sc += 1000 - k * 100 + (dflt[a] === t.id ? 50 : 0); });
    return sc; };
  return tpls.map((t, n) => [score(t), -n, t]).sort((a, b) => b[0] - a[0] || b[1] - a[1]).map((x) => x[2]);
}
function composerHTML(p, { rows = 6, placeholder = 'Write a message…' } = {}) {
  const tpls = rankTemplates(templatesFor(ctxFor(p)), p), top = tpls.slice(0, 3), rest = tpls.slice(3);
  return `<div class="composer">
    ${tpls.length || p.text ? `<div class="tpl-bar"><span>Templates</span>${top.map((t) => `<button type="button" class="tpl-chip" data-tpl="${esc(t.id)}">${I.plus}${esc(t.name)}</button>`).join('')}${rest.length ? `<button type="button" class="tpl-chip more" data-more="1">All Templates<svg viewBox="0 0 24 24"><path d="M6 9l6 6 6-6"/></svg></button>` : ''}${p.text ? `<button type="button" class="tpl-chip clear" data-clear="1">${I.x || '×'}Clear</button>` : ''}</div>` : ''}
    <textarea rows="${rows}" placeholder="${esc(placeholder)}">${esc(p.text || '')}</textarea>
    <div class="seg">${segments(finalMessage(p))}</div></div>`;
}
function bindComposer(root, p, rerender) {
  const ta = root.querySelector('.composer textarea'), seg = root.querySelector('.composer .seg');
  const apply = async (id, btn) => {
    const t = tplById(id); if (!t) return;
    p.templateId = t.id; tplUsed(t.id);
    if (/\{slots\}/i.test(t.text)) { if (btn) btn.disabled = true; p.slots = await loading(() => openSlots()); }
    p.text = fill(t.text, p); rerender();
  };
  root.querySelectorAll('.tpl-chip[data-tpl]').forEach((b) => (b.onclick = () => apply(b.dataset.tpl, b)));
  const more = root.querySelector('.tpl-chip[data-more]');
  if (more) more.onclick = (e) => {
    const all = rankTemplates(templatesFor(ctxFor(p)), p).slice(3), P = $('popover'), r = e.currentTarget.getBoundingClientRect();
    P.innerHTML = `<div class="menu tpl-menu"><div class="menu-title">More Templates</div>${all.map((t) => `<button data-t="${esc(t.id)}"><span class="tm-name">${esc(t.name)}</span><i class="tm-aud">${esc((typeof AUD_LABEL !== 'undefined' && AUD_LABEL[audienceOf(t)]) || '')}</i></button>`).join('')}</div>`;
    P.style.left = `${Math.max(12, Math.min(r.left, innerWidth - 376))}px`; P.style.top = `${r.bottom + 6}px`; P.style.width = '360px'; P.classList.remove('hidden');
    P.querySelectorAll('[data-t]').forEach((b) => (b.onclick = () => { hidePopover(); P.style.width = ''; apply(b.dataset.t); }));
  };
  const c = root.querySelector('.tpl-chip[data-clear]'); if (c) c.onclick = () => { p.text = ''; p.templateId = null; rerender(); };
  ta.oninput = () => { p.text = ta.value; if (!p.text) p.templateId = null; seg.textContent = segments(finalMessage(p)); };
}

/* ---------- Patients index, categories, history checks ---------- */
function indexPatients(list) {
  idx = { byPhone: {}, byPid: {}, byChart: {}, phoneN: {}, nameN: {} };
  list.forEach((p) => { [p.phone, ...(p.otherPhones || [])].forEach((ph) => { if (ph) { idx.byPhone[ph] = p; idx.phoneN[ph] = (idx.phoneN[ph] || 0) + 1; } }); if (p.patientId) idx.byPid[p.patientId] = p; if (p.chart) idx.byChart[p.chart] = p;
    const nm = `${p.first || ''} ${p.last || ''}`.trim().toLowerCase(); if (nm) idx.nameN[nm] = (idx.nameN[nm] || 0) + 1; });
}
const recordFor = (v) => { const r = idx.byPid[v.patientId] || idx.byChart[v.chart]; if (r) return r;
  // By phone only for a contact that isn't someone else in RxNT (a number shared with another patient is never borrowed).
  const p = idx.byPhone[digits(v.phone)]; if (!p) return null;
  if ((v.patientId && p.patientId && String(p.patientId) !== String(v.patientId)) || (v.chart && p.chart && String(p.chart) !== String(v.chart))) return null;
  return p; };
// What an RxNT status means: one shared definition (js/visit-status.js), the same as the back end uses.
const statusOf = (v) => VisitStatus.statusOf(v);
// Cancelled + booked again (same patient: same chart, or same name and DOB; within 14 days) = moved.
// Marks the old visit with movedTo and the new one with movedFrom. A no-show is never a move.
const normNm = (v) => `${String(v.last || '').toLowerCase().replace(/[^a-z]/g, '')}|${String(v.first || '').toLowerCase().replace(/[^a-z]/g, '')}`;
const samePatient = (a, b) => (a.patientId && b.patientId && String(a.patientId) === String(b.patientId)) || (!!a.dob && !!b.dob && String(a.dob).slice(0, 10) === String(b.dob).slice(0, 10) && normNm(a) === normNm(b));
function linkMoves(items, pool) {
  pool = pool || items;
  for (const v of pool) { delete v.movedTo; delete v.movedFrom; }
  for (const c of items) {
    if (category(c) !== 'cancelled' || statusOf(c) === 'noshow') continue;
    const t = new Date(c.start).getTime();
    const other = pool.filter((v) => v !== c && category(v) !== 'cancelled' && samePatient(v, c) && Math.abs(new Date(v.start) - t) <= 14 * 864e5 && !v.movedFrom)
      .sort((a, b) => Math.abs(new Date(a.start) - t) - Math.abs(new Date(b.start) - t))[0];
    if (other) { c.movedTo = other.start; other.movedFrom = c.start; }
  }
  return items;
}
const movedLabel = (to, from) => { const d = new Date(to), same = new Date(from).toDateString() === d.toDateString(); return `Cancelled · moved to ${same ? fmtTime(d) : d.toLocaleDateString([], { weekday: 'short', month: 'short', day: 'numeric' })}`; };
function category(v) { const s = statusOf(v); return s === 'seen' ? 'seen' : (s === 'noshow' || s === 'cancelled' || s === 'moved') ? 'cancelled' : 'pending'; }
// What a visit looks like right now. Time passed and RxNT still says Booked: the app can't know if they came, so it says
// exactly that (3.14; "Not Checked In" read as if they weren't seen).
function stateOf(v) {
  const s = statusOf(v);
  if (s === 'booked' || s === 'confirmed') { const end = new Date(v.end || v.start); if (!isNaN(end) && end < new Date()) return 'notin'; }
  return s;
}
const STATE = {
  seen: { label: 'Checked In', icon: 'okc' }, came: { label: 'Seen', icon: 'okc' },   /* came = seen, though RxNT still says Booked */ booked: { label: 'Booked', icon: 'clock' }, confirmed: { label: 'Confirmed', icon: 'chatok' },
  notin: { label: 'Still Booked in RxNT', icon: 'clockd' }, cancelled: { label: 'Cancelled', icon: 'xc' }, noshow: { label: 'No-show', icon: 'noshow' }, moved: { label: 'Rescheduled', icon: 'move' },
};
const stateTag = (st, extra = '') => `<span class="st-tag st-${st === 'came' ? 'seen' : st}">${pic({ okc: 'done', clock: 'clock', clockd: 'clock', chatok: 'text', xc: 'block', noshow: 'noshow', move: 'schedule' }[STATE[st].icon])}${STATE[st].label}${extra}</span>`;
const typeTag = (t) => !t ? '' : `<span class="type-tag">${/new/i.test(t) ? pic('sprout') : I.follow}${esc(t)}</span>`;
const blockIcon = (label) => /out of office|vacation|leave/i.test(label) ? I.suitcase : /closed/i.test(label) ? I.lock : I.moon;
const CAT = { seen: 'Checked In', pending: 'Booked', cancelled: 'Cancelled / no-show' };
const isReview = (h) => h.templateId === 'review' || /^review/i.test(h.template || '') || (h.direction !== 'in' && settings.reviewLink && String(h.message || '').includes(settings.reviewLink));
const lastReview = (phone) => { const d = digits(phone); const h = history.find((x) => x.ok && x.direction !== 'in' && isReview(x) && digits(x.phone) === d); return h && Date.now() - new Date(h.at) < 90 * 864e5 ? new Date(h.at) : null; };
const sentSince = (phone, since) => { const t = parseYmd(since).getTime() - 864e5; return history.filter((h) => h.ok && h.direction !== 'in' && digits(h.phone) === digits(phone) && new Date(h.at).getTime() >= t); };
// "C" confirmations: tied to the person who was texted (older entries are just a time). On a shared family
// number only that person's visit shows Confirmed.
// A reply confirms the visit the reminder was about: when it carries an appointment, only that one (review 3 #27).
const isConfirmed = (phone, who, apptId) => {
  const c = confirmed[digits(phone)]; if (!c) return false;
  const at = typeof c === 'string' ? c : c.at; if (Date.now() - new Date(at) >= 4 * 864e5) return false;
  if (c.apptId && apptId) return String(c.apptId) === String(apptId);
  return typeof c === 'string' || !c.name || !who || c.name.toLowerCase() === String(who).toLowerCase();
};

// Phone status badges: no phone · not a cell · edited in app
function phoneBadge(p, rec) {
  const r = rec || p, ph = digits(p.phone);
  if (ph.length !== 10) return `<span class="pill red">${I.phone}No phone</span>`;
  if (r.phoneSource === 'Typed') return `<span class="pill blue" title="${r.rxPhone ? 'RxNT has ' + esc(fmtPhone(r.rxPhone)) : 'Not in RxNT'}">${I.edit}Edited in app</span>`;
  if (/home|listed|saved/i.test(r.phoneSource || '')) return `<span class="pill amber" title="From the RxNT ${esc(r.phoneSource)} number">${I.phone}${r.phoneSource === 'Home' ? 'Home · may be landline' : 'Not marked cell'}</span>`;
  return '';
}
function minorBadge(p, rec, clickable = true) {
  if (!(p.age != null && p.age < 18)) return rec && rec.contactType === 'parent' ? `<span class="pill">Parent: ${esc(rec.contactName || '')}</span>` : '';
  if (rec && rec.contactType === 'parent' && rec.contactName) return `<span class="pill amber">Minor · parent: ${esc(rec.contactName)}</span>`;
  return `<span class="pill amber ${clickable ? 'click act-parent' : ''}">${I.user}Minor · add parent</span>`;
}
function parentModal(rec, after) {
  if (!rec) return toast('This patient isn\'t loaded from RxNT yet. Try again in a minute.');
  openModal(`<h2>Parent or guardian</h2><p class="muted small">${esc(fullName(rec))} · ${esc(fmtPhone(rec.phone) || 'No phone')}</p>
    <label class="field"><span>Name used in the greeting</span><input id="pm-name" value="${esc(rec.contactName || '')}" placeholder="e.g. Sarah"></label>
    <label class="check"><input type="checkbox" id="pm-to" ${rec.contactType !== 'patient' ? 'checked' : ''}><span></span>This number belongs to the parent</label>
    <div class="actions"><button class="btn" id="pm-cancel">Cancel</button><button class="btn primary" id="pm-save">Save</button></div>`);
  $('pm-cancel').onclick = closeModal;
  $('pm-save').onclick = async () => {
    const f = { contactName: $('pm-name').value.trim(), contactType: $('pm-to').checked ? 'parent' : 'patient', contactSetInApp: true, contactSource: 'app' };
    if (f.contactType === 'parent' && !f.contactName) return toast('Enter the parent\'s name.');
    await window.api.updatePatient(rec.key, f); Object.assign(rec, f); closeModal(); toast('Saved'); after && after();
  };
  setTimeout(() => $('pm-name').focus(), 50);
}

// Placeholders a template uses that came out blank for this person (e.g. no visit time), or leftover {braces}.
function missingFields(tplText, p, msg) {
  const out = [], t = String(tplText || '');
  if (/\{first\}|\[First Name\]/i.test(t) && !(p.greet || p.first)) out.push('the first name');
  if (/\{date\}|\{time\}/i.test(t) && !p.start) out.push('the visit date and time');
  if (/\{slots\}/i.test(t) && !p.slots) out.push('the open times');
  if (/\{review_link\}|\[Review Link\]/i.test(t) && !settings.reviewLink) out.push('the review link');
  if (/\{(first|last|date|time|slots|review_link)\}/i.test(msg || '')) out.push('a placeholder that was never filled in');
  return [...new Set(out)];
}
function itemFor(p) {
  const warn = [], t = tplById(p.templateId) || {}, aud = audienceOf(t);
  if (p.cat === 'pending' && aud === 'after') warn.push('Still Booked in RxNT');
  if (p.cat === 'cancelled' && aud !== 'cancelled' && aud !== 'any') warn.push('Cancelled / no-show');
  if (p.templateId && aud === 'after') { const rv = lastReview(p.phone); if (rv) warn.push(`Review already asked ${rv.toLocaleDateString([], { month: 'short', day: 'numeric' })}`); }
  const rec = p.rec || (p.key ? p : null);
  if (p.age != null && p.age < 18 && !(rec && rec.contactType === 'parent')) warn.push('Minor · parent not set');
  if (rec && /home|listed/i.test(rec.phoneSource || '')) warn.push('Not a cell number');
  if (rec && rec.phoneSource === 'Typed') warn.push('Number edited in app');
  const d = digits(p.phone), sharers = patients.filter((x) => x.phone === d || (x.otherPhones || []).includes(d));
  if (sharers.length > 1) warn.push(`Shared number: ${sharers.map((x) => x.first || x.last).filter(Boolean).slice(0, 3).join(', ')}`);
  const msg = finalMessage(p), gaps = missingFields(t.text, p, msg);
  return { name: fullName(p), phone: d, message: msg, templateName: templateName(p), templateId: p.templateId || 'custom', apptId: p.appointmentId || null, key: (rec && rec.key) || null, patientId: p.patientId || (rec && rec.patientId) || null, warn, blocked: gaps.length ? `This text is missing ${gaps.join(' and ')}. Fix it before sending.` : '' };
}


// Recent calls (from RingRx), for "Called today" on visits and "Last contact" on patients.
let callsCache = { at: 0, items: [] };
async function refreshCallsCache() { if (Date.now() - callsCache.at < 60000) return; callsCache = { at: Date.now(), items: await window.api.callList(30) }; }
function lastCall(phone) { const d = digits(phone); return callsCache.items.find((c) => c.phone === d) || null; }

// "Scheduled emails" in Emails, "Scheduled texts" in Texts; each opens only its own kind.
function paintSchedCount(d) { document.querySelectorAll('.sched-count').forEach((b) => { const k = b.dataset.kind, n = (d && d[k]) || 0, w = k === 'email' ? 'Scheduled emails' : 'Scheduled texts'; b.textContent = n ? `${w} · ${n}` : w; }); }

/* ---------- Diagnostics from the screens (no patient details: only names of parts, sizes, counts) ---------- */
const uiLog = (what, info) => { try { window.api.diagUi(what, info); } catch {} };
// Errors say where (file:line), on which screen and after which button (ids only), so they can be found.
let lastBtn = '';
document.addEventListener('click', (e) => { const b = e.target.closest && e.target.closest('button[id], [data-view], [data-f], [data-t]'); if (b) lastBtn = (b.id || (b.dataset.view && 'nav:' + b.dataset.view) || (b.dataset.f && 'filter:' + b.dataset.f) || (b.dataset.t && 'tab:' + b.dataset.t) || '').slice(0, 40); }, true);
const errWhere = (err) => { const m = String((err && err.stack) || '').split('\n').map((l) => l.match(/([\w.-]+\.js):(\d+)/)).find(Boolean); return m ? `${m[1]}:${m[2]}` : ''; };
const ctx = () => ({ screen: typeof view === 'string' ? view : '', last: lastBtn });
window.addEventListener('error', (e) => { if (e.message && /^ResizeObserver loop/.test(e.message)) return; uiLog('error', { msg: String(e.message || '').slice(0, 100), at: `${String(e.filename || '').split('/').pop()}:${e.lineno}`, ...ctx() }); });
window.addEventListener('unhandledrejection', (e) => { if (e.reason && e.reason.quiet) return; uiLog('error', { msg: String((e.reason && e.reason.message) || e.reason || '').slice(0, 100), kind: 'promise', at: errWhere(e.reason), ...ctx() }); });
// The screen and the real state disagree (sent but still shown, counts that don't add up): logged, ids and counts only.
const uiMismatch = (where, what) => uiLog('mismatch', { where, what: String(what).slice(0, 90) });
try {
  const mq = (q) => window.matchMedia(q).matches;
  uiLog('display', { w: innerWidth, h: innerHeight, dpr: devicePixelRatio, reduceMotion: mq('(prefers-reduced-motion: reduce)'), dark: mq('(prefers-color-scheme: dark)') });
} catch {}
// Layout checker: after a screen settles, note anything spilling out of the window or squeezed so tightly that
// text breaks letter by letter. Logged by part name (CSS class), never by content.
const partName = (el) => { const bits = []; for (let n = el, i = 0; n && i < 3 && n !== document.body; n = n.parentElement, i++) { const c = (n.id ? '#' + n.id : '') || (typeof n.className === 'string' ? '.' + n.className.trim().split(/\s+/)[0] : n.tagName.toLowerCase()); bits.unshift(c); } return bits.join('>'); };
function layoutCheck(screenName) {
  try {
    const issues = [];
    const doc = document.scrollingElement || document.documentElement;
    if (doc.scrollHeight > innerHeight + 2) {
      // Name what sticks out below the window (class or id only), so the cause shows in the log.
      const below = [...document.querySelectorAll('body *')].filter((e) => { const r = e.getBoundingClientRect(); return r.height > 0 && r.bottom > innerHeight + 2 && getComputedStyle(e).position !== 'fixed'; }).slice(0, 3).map((e) => String(e.id || (typeof e.className === 'string' ? e.className.split(' ')[0] : '') || e.tagName).toLowerCase().slice(0, 24));
      issues.push(`page scrolls ${doc.scrollHeight - innerHeight}px (${below.join(',')}) scrollTop ${doc.scrollTop}`);
    }
    const root = document.querySelector('.view:not(.hidden)') || document.body;
    for (const el of root.querySelectorAll('*')) {
      if (issues.length > 6) break;
      const r = el.getBoundingClientRect(); if (!r.width || !r.height) continue;
      if (el.checkVisibility && !el.checkVisibility({ opacityProperty: true, visibilityProperty: true })) continue;   // closed slide-in panels sit off screen on purpose
      if (r.right > innerWidth + 2 && getComputedStyle(el).position !== 'fixed') { issues.push(`off right ${partName(el)}`); continue; }
      // Letter-by-letter wrapping: a narrow element with text taking 3+ lines.
      if (el.children.length === 0 && (el.textContent || '').trim().length > 6 && r.width < 70) { const lh = parseFloat(getComputedStyle(el).lineHeight) || 18; if (r.height > lh * 2.6) issues.push(`squeezed ${partName(el)}`); }
    }
    if (issues.length) uiLog('layout', { screen: screenName, w: innerWidth, h: innerHeight, issues: issues.join(' | ') });
  } catch {}
}
let layoutT = null;
window.addEventListener('resize', () => { clearTimeout(layoutT); layoutT = setTimeout(() => layoutCheck((typeof view !== 'undefined' && view) || '?'), 1200); });

// ---- Background work: a small spinning Ruhwell mark in the corner while anything long runs, and an Activity list
// (like a downloads list) with each job's step, result and what to do next. Kept for this session. ----
const JOBS = [];
function jobStart(kind, label, open) { jobStart.at = Date.now(); const j = { id: 'j' + Date.now() + Math.random().toString(36).slice(2, 5), kind, label, step: 'Starting…', state: 'running', at: Date.now(), open }; JOBS.unshift(j); if (JOBS.length > 30) JOBS.length = 30; paintJobs(true); return j; }
function jobStep(j, step) { if (!j || j.state !== 'running') return; j.step = step; paintJobs(); }
function jobEnd(j, state, msg, action) { if (!j) return; j.state = state; j.step = msg || (state === 'ok' ? 'Done' : 'Stopped'); j.end = Date.now(); j.action = action || null; paintJobs(true); }
// The activity mark sits in the top bar next to Timer and appears only while something is working (spinning, with
// what it's doing), then shows the result for a few seconds (longer if something failed) and goes away.
// The activity pill (top-right) is always there: idle it shows the sync status; while anything runs it widens to
// say what, with the Ruhwell mark filling; then it shows the result for a few seconds and settles back.
function paintJobs(pop) {
  const dot = $('jobs-dot'); if (!dot) return;
  if (!dot.dataset.m && typeof MARK !== 'undefined') { dot.dataset.m = 1; dot.querySelector('.jd-mark').innerHTML = `<svg viewBox="-4 -4 142.5 138.5" aria-hidden="true"><defs><clipPath id="jd-clip">${MARK}</clipPath></defs><g class="jd-base">${MARK}</g><g clip-path="url(#jd-clip)"><rect class="jd-fill" x="-10" y="0" width="160" height="150"/></g></svg>`; dot.onclick = (e) => { e.stopPropagation(); toggleJobs(); }; }
  const bad = (j) => ['failed', 'uncertain', 'needs'].includes(j.state);
  const run = JOBS.filter((j) => j.state === 'running'), last = JOBS.find((j) => j.state !== 'running' && Date.now() - (j.end || 0) < (bad(j) ? 15000 : 4500));
  dot.classList.add('show'); dot.classList.toggle('busy', run.length > 0);
  dot.classList.toggle('bad', !run.length && !!last && bad(last));
  dot.classList.toggle('ok', !run.length && !!last && last.state === 'ok');
  dot.classList.toggle('job', run.length > 0 || !!last);
  dot.querySelector('.jd-t').textContent = run.length ? `${run[0].step && run[0].step !== 'Starting…' ? run[0].step : run[0].label + '…'}${run.length > 1 ? ` · +${run.length - 1} more` : ''}` : last ? last.step : '';
  if (pop && !run.length) { dot.classList.remove('bump'); void dot.offsetWidth; dot.classList.add('bump'); }
  clearTimeout(paintJobs.t); if (last && !run.length) paintJobs.t = setTimeout(() => paintJobs(), 4600);
  if ($('jobs-pane')) renderJobsPane();
}
function toggleJobs() {
  let p = $('jobs-pane'); if (p) { p.remove(); return; }
  p = document.createElement('div'); p.id = 'jobs-pane'; document.body.appendChild(p); renderJobsPane();
  setTimeout(() => document.addEventListener('click', function off(e) { if (!p.contains(e.target)) { p.remove(); document.removeEventListener('click', off); } }), 0);
}
// The four accounts, one line each: what it is, how fresh, and Sign In or Details only when it needs a look (3.16).
function accLines() {
  const A = (window.__lastSync || {}).accounts || {}, N = { rxnt: 'RxNT', ringrx: 'RingRx', gmail: 'Gmail', doximity: 'Doximity' };
  const rows = Object.keys(N).filter((k) => A[k]).map((k) => { const a = A[k], bad = a.state === 'needs', late = a.state === 'unconfirmed', ok = a.state === 'ok';
    return `<div class="jp-acc ${bad ? 'bad' : late ? 'late' : ok ? 'ok' : ''}"><i></i><b>${N[k]}</b><span>${esc(ok ? (a.at ? `Checked ${fmtTime(new Date(a.at))}` : 'Checked') : (a.why || a.short || 'Checking…').replace(/^./, (c) => c.toUpperCase()))}</span>${bad || late ? `<button class="btn small">${bad ? 'Sign In' : 'Details'}</button>` : ''}</div>`; });
  return rows.length ? `<div class="jp-accs">${rows.join('')}</div>` : '';
}
function renderJobsPane() {
  const p = $('jobs-pane'); if (!p) return;
  const ic = { running: '<span class="spin"></span>', ok: I.check, failed: I.x || '×', uncertain: I.bell, needs: I.bell };
  p.innerHTML = `${accLines()}<div class="jp-head"><b>Activity</b><span class="muted small">${JOBS.filter((j) => j.state === 'running').length} running</span></div>
    <div class="jp-list">${JOBS.length ? JOBS.map((j) => `<div class="jp-item s-${j.state}" data-id="${j.id}"><span class="jp-ic">${ic[j.state] || ''}</span><div class="jp-t"><b>${esc(j.label)}</b><span>${esc(j.step)}</span></div><span class="jp-time">${esc(fmtTime(new Date(j.end || j.at)))}</span>${j.action ? `<button class="btn small jp-act">${esc(j.action[0])}</button>` : j.open ? '<button class="btn small link jp-open">Open</button>' : ''}</div>`).join('') : '<p class="muted small jp-empty">Nothing yet. Everything you send, file or save shows up here.</p>'}</div>
    <div class="jp-foot"><button class="btn small" id="jp-sync">Sync Now</button><button class="btn small link" id="jp-log">Open Activity Log</button><span class="jp-ver">${esc(($('app-version') || {}).textContent || '')}</span></div>`;
  p.querySelectorAll('.jp-acc .btn').forEach((b) => (b.onclick = () => { p.remove(); go('settings'); if (typeof showSettingsTab === 'function') showSettingsTab('connections'); }));
  $('jp-sync').onclick = () => { p.remove(); $('side-sync').click(); }; $('jp-log').onclick = () => { p.remove(); go('history'); };
  p.querySelectorAll('.jp-item').forEach((el) => { const j = JOBS.find((x) => x.id === el.dataset.id); const a = el.querySelector('.jp-act'), o = el.querySelector('.jp-open'); if (a) a.onclick = () => { p.remove(); j.action[1](); }; if (o) o.onclick = () => { p.remove(); j.open(); }; });
  JOBS.forEach((j) => { if (j.state !== 'running') j.seen = true; });
}

// Run anything slow in the background with a line in Activity: bg('Saving diagnostics', () => window.api.x()).
async function bg(label, fn, okMsg, open) {
  const j = jobStart('task', label, open || null);
  // Every background action ends with a clear word on screen: what happened, and when.
  try { const r = await fn((step) => jobStep(j, step)); const bad = r && (r.error || r.ok === false); const msg = bad ? String(r.error || 'Didn\'t work') : (typeof okMsg === 'function' ? okMsg(r) : okMsg || 'Done');
    jobEnd(j, bad ? 'failed' : 'ok', msg); toast(bad ? `${label}: didn't work. ${msg}` : `${msg} · ${fmtTime(new Date())}`, null, bad ? 'bad' : 'ok'); return r; }
  catch (e) { const m = String((e && e.message) || e || 'Error').slice(0, 120); jobEnd(j, 'failed', m); toast(`${label}: didn't work. ${m}`, null, 'bad'); return { error: true }; }
}

// Usage counts (for improving the app): screens opened, time on each, and buttons pressed by id or role,
// never their text (it can contain names).
(() => {
  const keyOf = (b) => b.id || (b.dataset && (b.dataset.view ? 'nav:' + b.dataset.view : b.dataset.t ? 'tab:' + b.dataset.t : b.dataset.f ? 'filter:' + b.dataset.f : b.dataset.s ? 'sort:' + b.dataset.s : b.dataset.c ? 'cat:' + b.dataset.c.replace(/[^\w -]/g, '') : b.dataset.go ? 'chip:' + b.dataset.go : b.dataset.a ? 'menu:' + b.dataset.a : '')) || (typeof b.className === 'string' && b.className.split(' ').find((c) => /^(act|later|done|t-|mb-|nb-|jp-|hi-|ec-|fx-|tx-|ws-|attn|missed)/.test(c))) || '';
  document.addEventListener('click', (e) => { const b = e.target.closest('button, .nav, label.al-tg'); if (!b) return; const k = keyOf(b); if (k && /^[\w:.\- ]{1,60}$/.test(k)) window.api.usage && window.api.usage(k); }, true);
  let cur = null, since = Date.now();
  setInterval(() => { if (typeof view === 'undefined') return; if (document.hidden) { since = Date.now(); return; } if (view !== cur) { if (cur) window.api.usage && window.api.usage('screen:' + view); cur = view; } const s = Math.round((Date.now() - since) / 1000); since = Date.now(); if (cur && s > 0 && s < 120) for (let i = 0; i < Math.min(s, 60); i += 30) window.api.usage && window.api.usage('time:' + cur); }, 30000);
  setTimeout(() => { try { const ids = [...document.querySelectorAll('button[id], .nav[data-view], #set-tabs [data-t]')].map(keyOf).filter(Boolean); window.api.usageInventory && window.api.usageInventory([...new Set(ids)]); } catch {} }, 8000);
})();

// The app's own confirm and text boxes (never the system ones): a small window on top of anything, in the app's look.
// askConfirm(message, { ok: 'Delete', danger: true }) → Promise<boolean>; askText(label, value) → Promise<string|null>.
function askBox(inner, onReady) {
  return new Promise((resolve) => {
    const o = document.createElement('div'); o.className = 'ask-overlay';
    o.innerHTML = `<div class="ask-box" role="dialog" aria-modal="true">${inner}</div>`;
    document.body.appendChild(o);
    const done = (v) => { o.classList.add('out'); setTimeout(() => o.remove(), 180); removeEventListener('keydown', key, true); resolve(v); };
    const key = (e) => { if (e.key === 'Escape') { e.stopPropagation(); done(null); } if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); e.stopPropagation(); const f = document.activeElement; (f && o.contains(f) && f.tagName === 'BUTTON' ? f : o.querySelector('.ask-in') ? o.querySelector('.ask-ok') : o.querySelector('.ask-no')).click(); } };
    addEventListener('keydown', key, true);
    o.addEventListener('mousedown', (e) => { if (e.target === o) done(null); });
    onReady(o, done);
  });
}
function askConfirm(message, opts = {}) {
  return askBox(`<p class="ask-msg">${esc(message)}</p><div class="ask-acts"><button class="btn ask-no">${esc(opts.cancel || 'Cancel')}</button><button class="btn ${opts.danger ? 'danger-solid' : 'primary'} ask-ok">${esc(opts.ok || 'OK')}</button></div>`,
    (o, done) => { o.querySelector('.ask-no').onclick = () => done(false); o.querySelector('.ask-ok').onclick = () => done(true); setTimeout(() => o.querySelector(opts.danger || opts.safe ? '.ask-no' : '.ask-ok').focus(), 30); }).then((v) => !!v);   // risky ones start on Cancel
}
function askText(label, value = '', opts = {}) {
  return askBox(`<label class="ask-msg">${esc(label)}<input class="ask-in" value="${esc(value)}" placeholder="${esc(opts.placeholder || '')}"></label><div class="ask-acts"><button class="btn ask-no">Cancel</button><button class="btn primary ask-ok">${esc(opts.ok || 'OK')}</button></div>`,
    (o, done) => { const i = o.querySelector('.ask-in'); o.querySelector('.ask-no').onclick = () => done(null); o.querySelector('.ask-ok').onclick = () => done(i.value); setTimeout(() => { i.focus(); i.select(); }, 30); });
}
// Exact date and time for bookkeeping lines: "Dec 1, 1:14 AM" (today: "today 1:14 AM").
function stampOf(t) { const d = new Date(t); if (isNaN(d)) return ''; return (d.toDateString() === new Date().toDateString() ? 'today ' : d.toLocaleDateString([], { month: 'short', day: 'numeric' }) + ', ') + fmtTime(d); }
function lsMark(k) { try { localStorage.setItem(k, new Date().toISOString()); } catch {} }
function lsStamp(k) { try { const v = localStorage.getItem(k); return v ? stampOf(v) : ''; } catch { return ''; } }
// Every menu stays inside the window: if it would run past the bottom (or right) edge, it moves up (or left).
(() => {
  const P = document.getElementById('popover'); if (!P) return;
  const fit = () => { if (P.classList.contains('hidden')) return; const r = { left: P.offsetLeft, right: P.offsetLeft + P.offsetWidth, bottom: P.offsetTop + P.offsetHeight, width: P.offsetWidth, height: P.offsetHeight };   // its full size, also while it's still opening
    if (r.bottom > innerHeight - 8) { const above = parseFloat(P.style.top) - r.height - 44; P.style.top = `${Math.max(8, above > 8 ? above : innerHeight - r.height - 10)}px`; }
    if (r.right > innerWidth - 8) P.style.left = `${Math.max(8, innerWidth - r.width - 10)}px`; };
  new MutationObserver(() => requestAnimationFrame(fit)).observe(P, { attributes: true, attributeFilter: ['class', 'style'], childList: true });
})();
// Escape closes any open ⋯ menu too (not only the shared popover and windows).
addEventListener('keydown', (e) => { if (e.key === 'Escape') document.querySelectorAll('.more-menu:not(.hidden)').forEach((m) => m.classList.add('hidden')); });
// A ⋯ menu closes as soon as one of its items is picked, and when clicking anywhere else, so an open menu can
// never sit over the next row and catch a click meant for something else.
document.addEventListener('click', (e) => {
  const inMenuBtn = e.target.closest('.more-menu button');
  document.querySelectorAll('.more-menu:not(.hidden)').forEach((m) => { if (inMenuBtn ? m.contains(inMenuBtn) : !m.contains(e.target) && !e.target.closest('.row-more')) m.classList.add('hidden'); });
}, true);
// Anything that looks like a password, key or token is hidden in previews (Today's Emails lane, email list).
function hideSecrets(t) { return String(t || '').replace(/\b(?:github_pat_|ghp_|gho_|sk-|xox[bp]-|AKIA|AIza)[A-Za-z0-9_\-]{6,}/g, '[hidden key]').replace(/\b[A-Za-z0-9_\-]{32,}\b/g, '[hidden]'); }

// Sending progress: a thin bar across the top of the window while texts or emails go out (fills with each one sent,
// glides while waiting for a single one), then turns sage for sent or terracotta for "didn't send" and fades.
const sendBar = (() => {
  let el = null, t = null;
  const mk = () => { if (!el) { el = document.createElement('div'); el.id = 'send-bar'; el.innerHTML = '<i></i><span></span>'; document.body.appendChild(el); } return el; };
  return {
    start(label, total = 1) { const b = mk(); clearTimeout(t); b.className = 'show' + (total > 1 ? '' : ' wait'); b.querySelector('i').style.width = total > 1 ? '2%' : ''; b.querySelector('span').textContent = label; },
    step(done, total, label) { const b = mk(); b.classList.remove('wait'); b.querySelector('i').style.width = `${Math.max(2, (done / total) * 100)}%`; if (label) b.querySelector('span').textContent = label; },
    end(ok, label) { const b = mk(); b.classList.remove('wait'); b.classList.add(ok ? 'ok' : 'bad'); b.querySelector('i').style.width = '100%'; b.querySelector('span').textContent = label || (ok ? 'Sent' : "Didn't send"); clearTimeout(t); t = setTimeout(() => b.classList.remove('show'), ok ? 1400 : 3500); },
  };
})();

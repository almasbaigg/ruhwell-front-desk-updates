// Faxes (Doximity): reads Maria's Doximity fax inbox in a hidden, signed-in window (Doximity has no API for
// this), downloads each new fax as a PDF and keeps it encrypted on this computer. Nothing is changed in
// Doximity. Filing a fax into a patient's RxNT chart happens only after Maria picks the patient and confirms
// (see main.js and rxnt-reader.uploadToChart). Filed faxes are cleared from the app after 30 days.
const { BrowserWindow, session } = require('electron');
const fs = require('fs');
const path = require('path');
const store = require('./store');

const PART = 'persist:doximity';
const INBOX = 'https://www.doximity.com/inbox/faxes';
const SIGNIN = 'https://www.doximity.com/signin';
const AUTH_OK = /^https:\/\/([\w-]+\.)*doximity\.com(\/|$)/i;   // only Doximity's own pages ever see the saved sign-in
const INDEX = 'faxes.bin', DIR = 'Faxes', CRED = 'doximity-login.bin';
const KEEP_FILED_DAYS = 30, FIRST_RUN_DAYS = 3;
const { sleep } = require('./shared');
const argCode = (args) => args.map((a) => (a === undefined ? 'undefined' : JSON.stringify(a))).join(',');
const call = (win, fn, ...args) => win.webContents.executeJavaScript(`(${fn.toString()})(${argCode(args)})`, true).catch(() => ({ state: 'loading' }));

let last = { connected: false, error: null, at: null, account: '', lastNewAt: null };
const status = () => ({ ...last, count: list().filter((f) => f.status === 'new').length, missing: list().filter((f) => f.status === 'new' && f.download === 'failed').length });

function makeWindow(show, parent) {
  const win = new BrowserWindow({
    show, parent, modal: require('./winbits').modalFor(parent), width: 1200, height: 860, title: 'Sign in to Doximity', autoHideMenuBar: true,
    webPreferences: { partition: PART, contextIsolation: true, sandbox: true, backgroundThrottling: false },
  });
  require('./winbits').addControls(win);
  win.webContents.setWindowOpenHandler(({ url }) => { if (AUTH_OK.test(url)) win.loadURL(url).catch(() => {}); return { action: 'deny' }; });
  return win;
}

/* ---------- Stored faxes (encrypted) ---------- */
const index = () => store.raw.readSecure(INDEX, { items: [], seeded: null });
const saveIndex = (v) => store.raw.writeSecure(INDEX, v);
const list = () => (index().items || []).filter((f) => !f.pruned).sort((a, b) => String(b.at || '').localeCompare(String(a.at || '')));
function pdf(id) { const r = store.raw.readSecure(path.join(DIR, `${safe(id)}.bin`), null); if (!r || !r.data) return null; const mime = sniff(r.data); return mime ? { data: r.data, mime } : null; }
const safe = (id) => String(id).replace(/[^\w-]/g, '_').slice(0, 80);
function update(id, patch) { const ix = index(); const i = (ix.items || []).findIndex((f) => f.id === id); if (i < 0) return null; ix.items[i] = { ...ix.items[i], ...patch }; saveIndex(ix); return ix.items[i]; }
function prune() {
  const ix = index(), cutoff = Date.now() - KEEP_FILED_DAYS * 864e5;
  const keep = [], drop = [];
  // The PDF goes after 30 days; a small record (id, what was done, when) stays so Doximity still
  // listing the fax can never bring it back as new.
  for (const f of ix.items || []) (['filed', 'notpatient', 'spam', 'done'].includes(f.status) && !['saving', 'uncertain'].includes(f.attempt?.state) && !f.pruned && new Date(f.doneAt || f.at || 0) < cutoff ? drop : keep).push(f);
  const tomb = drop.map((f) => ({ id: f.id, status: f.status, doneAt: f.doneAt || null, at: f.at, pruned: true, filed: f.filed ? { chart: f.filed.chart, at: f.filed.at } : undefined }));
  // Handled records are tiny and kept (newest 20,000), so a fax Doximity keeps listing can never come back.
  const all = keep.concat(tomb), extra = all.filter((f) => f.pruned && !f.filed && f.status !== 'filed').length - 20000;
  const items = extra > 0 ? all.filter((f, i, a) => !f.pruned || f.filed || f.status === 'filed' || a.slice(0, i + 1).filter((x) => x.pruned && !x.filed && x.status !== 'filed').length > extra) : all;
  if (!drop.length && items.length === keep.length) return;
  saveIndex({ ...ix, items });
  for (const f of drop) try { fs.rmSync(store.raw.file(path.join(DIR, `${safe(f.id)}.bin`)), { force: true }); } catch {}
}

/* ---------- Saved sign-in (same rules as RxNT) ---------- */
const savedLogin = () => { const c = store.raw.readSecure(CRED, null); return c && c.u && c.p ? c : null; };
const saveLogin = (u, p) => { if (!u || !p) return; try { store.raw.writeSecure(CRED, { u, p, at: new Date().toISOString() }); } catch {} };
const markLoginBad = () => { const c = savedLogin(); if (c) try { store.raw.writeSecure(CRED, { ...c, bad: new Date().toISOString() }); } catch {} };
function forgetLogin() { const f = store.raw.file(CRED); try { fs.rmSync(f, { force: true }); } catch {} return !fs.existsSync(f); }
const loginState = () => { const c = store.raw.readSecure(CRED, null); return c && c.u ? (c.bad ? 'bad' : 'ok') : ''; };

function readLoginBoxes() {
  const u = document.querySelector('input[type=email], input[autocomplete=username], input[name*=email i], input[id*=email i], input[name*=login i]');
  const p = document.querySelector('input[type=password]');
  return { u: u && u.value ? u.value : '', p: p && p.value ? p.value : '' };
}
function autofillStep(u, pw, submit) {
  const vis = (el) => el && el.offsetParent !== null;
  const text = (document.body && document.body.innerText || '').toLowerCase();
  if (/inbox\/faxes/.test(location.pathname) && document.querySelector('a[href*="/inbox/faxes/"]')) return { step: 'in' };
  // Signed in with an empty inbox counts as signed in (the same check the inbox reader uses).
  if (/inbox\/faxes/.test(location.pathname) && /no faxes|inbox is empty|you have no faxes/.test(text) && !/access|denied|not authori[sz]ed|sign in|log in/.test(text)) return { step: 'in' };
  const pass = [...document.querySelectorAll('input[type=password]')].find(vis);
  // A code step first: "incorrect verification code" is about the code, never the saved password.
  if (!pass && /verification code|one-time|authenticator|enter the code|security code|we sent a code/.test(text)) return { step: 'code' };
  if (/incorrect|invalid (email|pass|login|cred)|wrong password|not recognized|locked/.test(text)) return { step: 'bad' };
  const user = [...document.querySelectorAll('input[type=email], input[autocomplete=username], input[name*=email i], input[id*=email i], input[name*=login i]')].find(vis);
  if (!pass && /verification code|one-time|authenticator|enter the code|security code|we sent a code/.test(text)) return { step: 'code' };
  const step = pass ? 'password' : user ? 'username' : 'wait';
  if (!submit || step === 'wait') return { step };
  const set = (el, v) => { const d = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value'); d.set.call(el, v); el.dispatchEvent(new Event('input', { bubbles: true })); el.dispatchEvent(new Event('change', { bubbles: true })); };
  if (user && user.value !== u) set(user, u);
  if (pass) set(pass, pw);
  const btn = [...document.querySelectorAll('button, input[type=submit]')].filter(vis).find((b) => /sign in|log ?in|continue|next|submit/i.test(b.innerText || b.value || '') || b.type === 'submit');
  if (btn) btn.click(); else { const f = (pass || user).form; if (f) f.requestSubmit ? f.requestSubmit() : f.submit(); }
  return { step, submitted: true };
}
// Session cookies are thrown away on restart; keep them like RxNT's so the app stays signed in.
async function keepSignedIn(signal) {
  const ses = session.fromPartition(PART);
  try {
    const cookies = await ses.cookies.get({});
    const until = Math.floor(Date.now() / 1000) + 30 * 86400;
    for (const c of cookies.filter((x) => x.session && /doximity\.com$/.test(x.domain.replace(/^\./, '')))) {
      signal?.throwIfAborted();
      await ses.cookies.set({ url: `https://${c.domain.replace(/^\./, '')}${c.path || '/'}`, name: c.name, value: c.value, path: c.path, domain: c.hostOnly ? undefined : c.domain, secure: c.secure, httpOnly: c.httpOnly, sameSite: c.sameSite, expirationDate: until }).catch(() => {});
    }
    await ses.cookies.flushStore();
  } catch {}
}
// Quiet re-sign-in with the saved sign-in: each step submitted at most once; a wrong password stops it.
async function autoSignIn(signal) {
  const c = savedLogin(); if (!c || c.bad) return 'failed';
  const win = makeWindow(false);
  const detach = signal ? watchFaxWindow(win, signal) : () => {};
  try {
    await win.loadURL(SIGNIN).catch(() => {});
    const end = Date.now() + 60000, done = new Set();
    while (Date.now() < end && !win.isDestroyed()) {
      await sleep(1500);
      const url = win.webContents.getURL();
      signal?.throwIfAborted();
      if (!AUTH_OK.test(url)) return 'failed';
      if (!/signin|sign_in|login|session|auth/i.test(url) && /doximity\.com/.test(url)) { await win.loadURL(INBOX).catch(() => {}); await sleep(2500); const ok = await call(win, autofillStep, '', '', false); if (ok.step === 'in') { await keepSignedIn(signal); return 'ok'; } }
      const look = await call(win, autofillStep, '', '', false);
      signal?.throwIfAborted();
      if (look.step === 'in') { await keepSignedIn(signal); return 'ok'; }
      if (look.step === 'bad') { markLoginBad(); return 'bad'; }
      if (look.step === 'code') return 'code';
      if ((look.step === 'username' || look.step === 'password') && !done.has(look.step)) { done.add(look.step); await call(win, autofillStep, c.u, c.p, true); }
      else if (look.step === 'password' && done.has('password')) { await sleep(3000); const again = await call(win, autofillStep, '', '', false); if (again.step === 'bad') { markLoginBad(); return 'bad'; } /* still on the password page: slow, not wrong; keep waiting */ }
    }
    return 'failed';
  } finally { detach(); if (!win.isDestroyed()) win.destroy(); }
}
// Visible sign-in. What's typed is remembered in memory and saved (encrypted) only once Doximity lets you in.
let signGen = 0, closeManual = null;   // 3.9.9 (review 6): a sign-out cancels a visible sign-in that is still finishing
function signIn(parent) {
  abort(); const g = ++signGen;   // a background read or quiet sign-in stops first: only one Doximity sign-in at a time (3.9.8)
  faxManual = true;
  return new Promise((resolve) => {
    const win = makeWindow(true, parent);
    let done = false; const typed = { u: '', p: '' };
    closeManual = () => { if (!done) { done = true; faxManual = false; clearInterval(peek); try { if (!win.isDestroyed()) win.destroy(); } catch {} resolve(false); } };
    const finish = async (ok) => { if (done) return; done = true; faxManual = false; clearInterval(peek); if (ok && g !== signGen) ok = false; if (ok) { if (typed.u && typed.p) saveLogin(typed.u, typed.p); await keepSignedIn(); if (g !== signGen) { if (!win.isDestroyed()) win.destroy(); resolve(false); return; } last = { ...last, connected: true, error: null }; } if (!win.isDestroyed()) win.destroy(); resolve(ok); };
    win.on('closed', () => finish(false));
    const peek = setInterval(async () => {
      if (done || win.isDestroyed() || !AUTH_OK.test(win.webContents.getURL())) return;
      const v = await call(win, readLoginBoxes); if (v && v.u) typed.u = v.u; if (v && v.p) typed.p = v.p;
      const url = win.webContents.getURL();
      if (/doximity\.com/.test(url) && !/signin|sign_in|login|session|auth|verify/i.test(url)) {
        if (!/inbox\/faxes/.test(url)) win.loadURL(INBOX).catch(() => {});
        else { const s = await call(win, autofillStep, '', '', false); if (s.step === 'in') finish(true); }
      }
    }, 600);
    win.loadURL(SIGNIN).catch(() => {});
    setTimeout(() => finish(false), 15 * 60000);
  });
}
async function signOut() { signGen++; if (closeManual) { try { closeManual(); } catch {} closeManual = null; } abort(); await session.fromPartition(PART).clearStorageData(); last = { connected: false, error: null, at: null, account: '', lastNewAt: last.lastNewAt }; }

/* ---------- Reading the inbox ---------- */
// The sidebar list: day headings, then one link per fax (sender, fax number, pages, time).
function readInbox() {
  const text = (document.body && document.body.innerText || '').toLowerCase();
  if (/signin|sign_in|login/.test(location.pathname) || document.querySelector('input[type=password]')) return { state: 'login' };
  if (!/inbox\/faxes/.test(location.pathname)) return { state: 'elsewhere', url: location.href };
  const links = [...document.querySelectorAll('a[href*="/inbox/faxes/Fax::"]')];
  if (!links.length) return /no faxes|inbox is empty|you have no faxes/.test(text) && !/access|denied|not authori[sz]ed/.test(text) ? { state: 'ok', items: [] } : { state: 'wait' };
  const items = [];
  // Walk the page in order so each fax gets the nearest day heading above it.
  const all = [...document.querySelectorAll('.sidebar-list-section-title, a[href*="/inbox/faxes/Fax::"]')];
  let day = '';   // no heading seen yet: the date is unknown, never assumed to be today
  for (const el of all) {
    if (el.matches('.sidebar-list-section-title')) { day = el.textContent.trim(); continue; }
    const href = el.getAttribute('href') || '';
    const id = decodeURIComponent(href.split('/inbox/faxes/')[1] || '').replace(/^Fax::InboundFax\//, '');
    if (!id || !/InboundFax/.test(decodeURIComponent(href))) continue;
    const li = el.closest('li') || el.parentElement;
    const q = (sel) => { const x = el.querySelector(sel) || (li && li.querySelector(sel)); return x ? x.textContent.trim() : ''; };
    const time = [...(li || el).querySelectorAll('span')].map((s) => s.textContent.trim()).find((t) => /^\d{1,2}:\d{2}\s?(AM|PM)$/i.test(t)) || '';
    items.push({ id, href, from: q('.dox-side-nav-item-title-text').replace(/\s+/g, ' '), number: q('.fax-sidebar-item-number'), pages: parseInt(q('.fax-sidebar-item-pages'), 10) || null, day, time });
  }
  return { state: 'ok', items };
}
// "Today" / "Yesterday" / "Thursday" / "Nov 12" + "11:46 AM" → ISO time, or null when the heading can't be read.
// (Doximity shows no year; a date ahead of today means last year. Weekdays mean the most recent past one.)
function whenOf(day, time) {
  const now = new Date(), t = String(day || '').trim(); let d = null;
  const WD = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'].indexOf(t.toLowerCase());
  const MON = /^(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.? (\d{1,2})(,? (\d{4}))?$/i.exec(t);
  if (/^today$/i.test(t)) d = new Date(now);
  else if (/^yesterday$/i.test(t)) { d = new Date(now); d.setDate(d.getDate() - 1); }
  else if (WD >= 0) { d = new Date(now); const back = (d.getDay() - WD + 7) % 7 || 7; d.setDate(d.getDate() - back); }
  else if (MON) {
    const mi = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'].indexOf(MON[1].toLowerCase().slice(0, 3));
    d = new Date(MON[4] ? Number(MON[4]) : now.getFullYear(), mi, Number(MON[2]));
    if (!MON[4] && d - now > 2 * 864e5) d.setFullYear(d.getFullYear() - 1);
  }
  if (!d) return null;
  const m = /^(\d{1,2}):(\d{2})\s?(AM|PM)$/i.exec(time || '');
  if (m) { let h = Number(m[1]) % 12; if (/pm/i.test(m[3])) h += 12; d.setHours(h, Number(m[2]), 0, 0); } else d.setHours(12, 0, 0, 0);
  return d.toISOString();
}
// What a file really is, from its first bytes (never from the type the server claims).
function sniff(b64) {
  const head = Buffer.from(String(b64 || '').slice(0, 16), 'base64');
  if (head.slice(0, 4).toString('latin1') === '%PDF') return 'application/pdf';
  if ((head[0] === 0x49 && head[1] === 0x49 && head[2] === 0x2a && head[3] === 0) || (head[0] === 0x4d && head[1] === 0x4d && head[2] === 0 && head[3] === 0x2a)) return 'image/tiff';
  return null;
}
// Download one fax: open it and press Doximity's own "Download PDF"; the file is caught in memory.
// Only downloads started by this window count, and the file must really be a PDF or TIFF.
// Returns the file, or { fail: which step it stopped at }.
async function downloadPdf(win, href, signal) {
  const ses = win.webContents.session;
  const wcOwner = win.webContents;
  let resolveFile; const got = new Promise((r) => { resolveFile = r; });
  const tmp = path.join(store.raw.file(''), `tmp-fax-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`);
  const onDl = (_e, item, wc) => {
    if (wc !== wcOwner || signal?.aborted) return;   // someone else's download: not this fax
    item.setSavePath(tmp);
    item.once('done', (_e2, st) => {
      try { if (st === 'completed') resolveFile({ data: fs.readFileSync(tmp).toString('base64') }); else resolveFile(null); }
      catch { resolveFile(null); } finally { try { fs.rmSync(tmp, { force: true }); } catch {} }
    });
  };
  ses.on('will-download', onDl);
  const stop = () => { ses.removeListener('will-download', onDl); resolveFile(null); };
  signal?.addEventListener('abort', stop, { once: true });
  const bounded = () => signal ? AbortSignal.any([signal, AbortSignal.timeout(60000)]) : AbortSignal.timeout(60000);
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https:\/\//.test(url)) ses.fetch(url, { signal: bounded() }).then(async (r) => { if (r.ok) resolveFile({ data: Buffer.from(await r.arrayBuffer()).toString('base64') }); }).catch(() => {});
    return { action: 'deny' };
  });
  const checked = (f) => { if (!f) return null; const mime = sniff(f.data); return mime ? { data: f.data, mime } : null; };
  try {
    await win.loadURL('https://www.doximity.com' + href).catch(() => {});
    const where = () => (win.isDestroyed() ? '' : win.webContents.getURL());
    if (/signin|login|auth\./i.test(where())) return { fail: 'signin' };
    let clicked = false;
    for (let i = 0; i < 25 && !clicked && !win.isDestroyed(); i++) {
      await sleep(700);
      clicked = (await call(win, () => { const b = document.querySelector('button[aria-label="Download PDF"]') || [...document.querySelectorAll('button, a[role="button"]')].find((x) => /^download( as)?( pdf)?$/i.test((x.getAttribute('aria-label') || x.textContent || '').trim())); if (b && !b.disabled) { b.click(); return true; } return false; })) === true;
    }
    let raw = clicked ? await Promise.race([got, sleep(45000).then(() => null)]) : null, file = checked(raw);
    if (!file && !win.isDestroyed()) {   // fallback: the TIF link Doximity puts on the page
      const tif = await call(win, () => { const a = document.querySelector('a[aria-label="Download TIF"]'); return a ? a.href : ''; });
      if (typeof tif === 'string' && /^https:\/\//.test(tif)) { const r = await ses.fetch(tif, { signal: bounded() }).catch(() => null); if (r && r.ok) { raw = { data: Buffer.from(await r.arrayBuffer()).toString('base64') }; file = checked(raw); } }
    }
    if (file) return file;
    if (raw) return { fail: 'type' }; if (clicked) return { fail: 'timeout' };
    const u = where(); if (/signin|login|auth\./i.test(u)) return { fail: 'signin' }; if (!u.includes('/inbox/faxes/')) return { fail: 'page' };
    const gone = win.isDestroyed() ? false : await call(win, () => /no longer available|not found|has been deleted|doesn.t exist/i.test(document.body.innerText.slice(0, 4000)));
    return { fail: gone === true ? 'gone' : 'button' };
  } finally { stop(); signal?.removeEventListener('abort', stop); }
}
// Scroll the inbox list until it stops growing (Doximity loads older faxes as you scroll), then read it.
function scrollInbox() {
  const a = document.querySelector('a[href*="/inbox/faxes/Fax::"]'); if (!a) return { n: 0 };
  let el = a.parentElement;
  while (el && el !== document.body) { const cs = getComputedStyle(el); if (/(auto|scroll)/.test(cs.overflowY) && el.scrollHeight > el.clientHeight + 4) break; el = el.parentElement; }
  (el && el !== document.body ? el : document.scrollingElement).scrollTop = 1e9;
  return { n: document.querySelectorAll('a[href*="/inbox/faxes/Fax::"]').length };
}

function countInbox() { return document.querySelectorAll('a[href*="/inbox/faxes/Fax::"]').length; }
const fetching = new Set();   // one download per fax at a time (the reader and Retry never overlap)

let faxOwner = null;
function abort() { faxOwner?.abort(); }

function watchFaxWindow(win, signal) {
  const wc = win.webContents;
  const destroy = () => { if (!win.isDestroyed()) win.destroy(); };
  const lost = () => { if (faxOwner?.signal === signal) abort(); };
  win.once('closed', lost);
  wc.once('render-process-gone', lost);
  signal.addEventListener('abort', destroy, { once: true });
  return () => {
    win.removeListener('closed', lost);
    wc.removeListener('render-process-gone', lost);
    signal.removeEventListener('abort', destroy);
  };
}

let faxManual = false;   // the person is signing in: no background read meanwhile
async function sync() {
  if (faxOwner || faxManual) return { busy: true };
  if ((store.settings.get().faxes || {}).enabled === false) return { off: true };
  const owner = faxOwner = new AbortController();
  let finish;
  const cancelled = new Promise(resolve => { finish = () => resolve({ error: 'cancelled' }); });
  owner.signal.addEventListener('abort', finish, { once: true });
  try {
    return await Promise.race([readFaxInbox(owner.signal), cancelled]);
  } finally {
    owner.signal.removeEventListener('abort', finish);
    if (faxOwner === owner) faxOwner = null;
  }
}

async function readFaxInbox(signal) {
  let win, detach = () => {};
  try {
    win = makeWindow(false);
    detach = watchFaxWindow(win, signal);
    await win.loadURL(INBOX).catch(() => {});
    const readAll = async () => {
      let r = { state: 'wait' };
      for (let i = 0; i < 30 && !win.isDestroyed(); i++) {
        await sleep(800);
        r = await call(win, readInbox);
        if (r.state === 'ok') break;
        if (r.state === 'login') return r;
        if (r.state === 'elsewhere' && i % 5 === 4) win.loadURL(INBOX).catch(() => {});
      }
      if (r.state !== 'ok') return r;
      // Load the whole list: scroll until the count stops growing (twice), at most ~40 rounds.
      let last = -1, same = 0;
      for (let k = 0; k < 80 && same < 2 && !win.isDestroyed(); k++) {
        const s2 = await call(win, scrollInbox);
        // Older faxes usually arrive sooner than the full wait; the end of the list still gets it, twice.
        for (let w = 0; w < 6; w++) { await sleep(200); if (((await call(win, countInbox)) || 0) > ((s2 && s2.n) || 0)) break; }
        const n = (s2 && s2.n) || 0; same = n === last ? same + 1 : 0; last = n;
      }
      return await call(win, readInbox);
    };
    const signedOut = (x) => x.state === 'login' || (x.state === 'elsewhere' && /signin|login|auth/i.test(x.url || ''));
    let r = await readAll();
    signal.throwIfAborted();
    if (signedOut(r)) {
      const a = await autoSignIn(signal);
      signal.throwIfAborted();
      if (a !== 'ok') { last = { ...last, connected: false, error: a === 'code' ? 'code' : 'signin', at: new Date().toISOString() }; return { error: last.error, needsLogin: true }; }
      await win.loadURL(INBOX).catch(() => {});
      r = await readAll();
    }
    signal.throwIfAborted();
    if (r.state !== 'ok') { last = { ...last, error: 'failed', at: new Date().toISOString() }; return { error: 'failed' }; }

    // Everything new goes into the list right away (with or without its file yet), so nothing can vanish.
    // Default: everything in the Doximity inbox. (Settings can limit the first check to today / 3 / 7 days.)
    const backDays = Number((store.settings.get().faxes || {}).backDays) || 0;
    let ix = index();
    const known = new Set((ix.items || []).map((f) => f.id));
    // "Last 7 days" means whole days: from midnight 7 days ago, so a fax from that morning still counts.
    const firstRun = !ix.seeded, cutoff = (() => { const d = new Date(); d.setHours(0, 0, 0, 0); d.setDate(d.getDate() - backDays); return d.getTime(); })();
    const found = [];
    for (const it of r.items) {
      if (known.has(it.id) || (ix.ignored || []).includes(it.id)) continue;
      const at = whenOf(it.day, it.time);
      if (firstRun && backDays > 0 && at && new Date(at) < cutoff) { (ix.ignored = ix.ignored || []).push(it.id); continue; }   // unknown dates are never treated as old
      found.push({ id: it.id, href: it.href, from: it.from, number: it.number, pages: it.pages, at: at || new Date().toISOString(), dateUnknown: !at, status: 'new', download: 'pending', tries: 0, receivedAt: new Date().toISOString() });
    }
    ix.items = [...(ix.items || []), ...found];
    ix.seeded = ix.seeded || new Date().toISOString();
    ix.ignored = (ix.ignored || []).slice(-2000);
    saveIndex(ix);

    // Download up to 25 per run, fewest tries first, so a few stubborn ones can't block the rest.
    // After 10 failed tries a file is retried only every 6 hours (it stays in the list with Retry download).
    const due = (f) => (f.tries || 0) < 10 || !f.lastTry || Date.now() - Date.parse(f.lastTry) > 6 * 3600e3;
    const todo = list().filter((f) => f.download && f.download !== 'done' && f.status === 'new' && f.href && due(f)).sort((a, b) => (a.tries || 0) - (b.tries || 0) || String(b.at).localeCompare(String(a.at))).slice(0, 25);
    let added = 0, failed = 0; const why = {};
    for (const f of todo) {
      if (fetching.has(f.id) || (list().find((x) => x.id === f.id) || {}).download === 'done') continue;
      fetching.add(f.id); let file; try { file = await downloadPdf(win, f.href, signal); } finally { fetching.delete(f.id); }
      signal.throwIfAborted();
      if (file && !file.fail) { fs.mkdirSync(store.raw.file(DIR), { recursive: true }); store.raw.writeSecure(path.join(DIR, `${safe(f.id)}.bin`), file); update(f.id, { download: 'done', mime: file.mime, dlWhy: '' }); added++; }
      else { failed++; const w = (file && file.fail) || 'timeout'; why[w] = (why[w] || 0) + 1; update(f.id, { download: 'failed', dlWhy: w, tries: (f.tries || 0) + 1, lastTry: new Date().toISOString() }); }
    }
    await keepSignedIn(signal);
    signal.throwIfAborted();
    last = { ...last, connected: true, error: null, at: new Date().toISOString(), lastNewAt: found.length ? new Date().toISOString() : last.lastNewAt };
    prune();
    return { ok: true, added: found.length, downloaded: added, failed, why, fresh: found, firstRun };
  } catch (e) {
    if (signal.aborted) return { error: 'cancelled' };
    last = { ...last, error: 'failed', at: new Date().toISOString() };
    return { error: 'failed' };
  } finally { detach(); if (win && !win.isDestroyed()) win.destroy(); }
}
// One retry right now (the "Retry download" button).
async function retryDownload(id) {
  const f = list().find((x) => x.id === id); if (!f || !f.href) return false;
  if (f.download === 'done') return true;
  for (let i = 0; fetching.has(id) && i < 120; i++) await sleep(1000);   // the reader has it right now
  if ((list().find((x) => x.id === id) || {}).download === 'done') return true; if (fetching.has(id)) return false;
  fetching.add(id); const win = makeWindow(false);
  try {
    const file = await downloadPdf(win, f.href);
    if (!file || file.fail) { update(id, { download: 'failed', dlWhy: (file && file.fail) || 'timeout', tries: (f.tries || 0) + 1, lastTry: new Date().toISOString() }); return false; }
    fs.mkdirSync(store.raw.file(DIR), { recursive: true }); store.raw.writeSecure(path.join(DIR, `${safe(id)}.bin`), file);
    update(id, { download: 'done', mime: file.mime, dlWhy: '' }); return true;
  } finally { fetching.delete(id); if (!win.isDestroyed()) win.destroy(); }
}
// The fax's own page on Doximity (for the in-app window). Older records rebuild it from the id.
const faxUrl = (f) => 'https://www.doximity.com' + (f.href || `/inbox/faxes/Fax::InboundFax%2F${encodeURIComponent(f.id)}`);
// 1.6.1 misread weekday headings as Jan 1 and put recent faxes on the ignore list on the first run:
// forget that list once, so they're picked up again with the right dates.
function repairOnce() {
  const ix = index(); if (ix.v >= 4) return;
  saveIndex({ ...ix, ignored: [], seeded: null, v: 4 });   // bring in the whole inbox once
}

function setMeta(id, meta) { const allowed = ['category', 'suggest', 'ocrAt', 'ocrError', 'textHint', 'found', 'senderName', 'ocrV', 'referral', 'sentAt']; const m = Object.fromEntries(Object.entries(meta || {}).filter(([k]) => allowed.includes(k))); return update(id, m); }
// A download cut off by a crash or power loss can leave a temporary copy: removed at every start.
function cleanTmp() { try { const d = store.raw.file(''); for (const f of fs.readdirSync(d)) if (/^tmp-fax-/.test(f)) fs.rmSync(path.join(d, f), { force: true }); } catch {} }
module.exports = { abort, cleanTmp, setMeta, sniff, retryDownload, faxUrl, repairOnce, PART, sync, status, list, pdf, update, signIn, signOut, autoSignIn, forgetLogin, loginState, savedLogin, prune, whenOf };

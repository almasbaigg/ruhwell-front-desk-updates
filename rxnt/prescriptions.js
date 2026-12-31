// RxNT: Pending prescriptions and refill requests (read-only).
// Split out of rxnt-reader.js in 3.9.9 (no change in behaviour). h is what it shares with rxnt-reader.js.
module.exports = function (h) {
  const sleep = (...a) => h.sleep(...a);
  const call = (...a) => h.call(...a);
  const readEhrExtras = (...a) => h.readEhrExtras(...a);
  const openReader = (...a) => h.openReader(...a);

  /* ---------- Pending prescriptions (read-only) ----------
     RxNT's EHR dashboard has the counts; its prescriber dashboard lists Pending and Pharmacy Requests (refills).
     It's a grid inside an iframe on the same site, so we read the rows straight from the page. */
  const RX_DASH = 'https://app2.rxnt.com/ehrv9/legacy/prescriberDashboard#/dashboard/rx/pending';
  const RX_TABS = [['Pending', 'pending'], ['Pharmacy Requests', 'refill'], ['Recent', 'sent'], ['Voided', 'voided']];
  const EHR_DASH = 'https://app2.rxnt.com/ehrv9/dashboard';
  // Counts from the EHR dashboard tiles (number above its label).
  const DASH_LABELS = { 'Sent': 'sent', 'Voided': 'voided', 'Failed': 'failed', 'Pending': 'pending', 'Pharmacy Request': 'refill', 'Labs': 'labs', 'Unsigned Encounters': 'unsigned', 'Patient Tasks': 'tasks', 'Documents': 'documents', 'Referrals': 'referrals', 'Awaiting Billing': 'awaiting' };
  function readDashCounts(labels, anchor, required) {
    if (/auth\.rxnt\.com/.test(location.href)) return { state: 'login' };
    const lines = (document.body.innerText || '').split('\n').map((x) => x.trim()).filter(Boolean);
    if (!lines.includes(anchor || 'Pharmacy Request')) return { state: 'wait' };
    const out = {};
    lines.forEach((l, i) => { if (labels[l] && /^\d+$/.test(lines[i - 1] || '')) out[labels[l]] = Number(lines[i - 1]); });
    // Only accept the counts once every tile we rely on has loaded (a missing tile must not read as zero).
    if (required && required.some((k) => !(k in out))) return { state: 'wait' };
    return Object.keys(out).length >= Math.min(3, Object.keys(labels).length) ? { state: 'ready', counts: out } : { state: 'wait' };
  }

  // Runs in the EHR page. Clicks a tab in the dashboard iframe and reads its grid.
  function rxReadTab(label) {
    const f = [...document.querySelectorAll('iframe')].find((x) => /PrescriberDashboardV2/.test(x.src));
    if (/auth\.rxnt\.com|\/logout/i.test(location.href)) return { state: 'login' };
    const d = f && f.contentDocument; if (!d || !d.body) return { state: 'loading' };
    const tab = [...d.querySelectorAll('a')].find((a) => a.innerText.trim().startsWith(label + ' ('));
    if (!tab) return { state: 'loading' };
    const count = Number((tab.innerText.match(/\((\d+)\)/) || [])[1] || 0);
    const clicked = (window.__rxClicked = window.__rxClicked || {});
    if (!clicked[label]) { clicked[label] = Date.now(); tab.click(); return { state: 'loading' }; }
    if (Date.now() - clicked[label] < 1500) return { state: 'loading' };   // let the grid switch tabs
    if (!count) return { state: 'ok', count, rows: [] };
    const heads = [...d.querySelectorAll('.ag-header-cell')].map((h) => ({ id: h.getAttribute('col-id'), name: (h.innerText || '').trim() }));
    const rows = [...d.querySelectorAll('.ag-center-cols-container [role=row]')].map((r) => {
      const o = {};
      r.querySelectorAll('[role=gridcell]').forEach((c) => { const h = heads.find((x) => x.id === c.getAttribute('col-id')); o[(h && h.name) || c.getAttribute('col-id')] = (c.innerText || '').trim(); });
      return o;
    });
    if (!rows.length) return { state: 'loading', count };
    return { state: 'ok', count, rows: rows.slice(0, count) };
  }

  function rxItem(kind, row) {
    const get = (re) => { const k = Object.keys(row).find((x) => re.test(x)); return k ? row[k] : ''; };
    const lines = (v) => String(v || '').split('\n').map((x) => x.trim()).filter(Boolean);
    const name = lines(get(/patient/i))[0] || '';
    const [last, first] = name.split(',').map((x) => (x || '').trim());
    const when = lines(get(/date|time|received|created/i))[0] || '';
    const at = when ? new Date(when.replace(/\s(CST|CDT|EST|EDT|MST|MDT|PST|PDT)$/, '')) : null;
    return {
      kind, patient: first ? `${first} ${last}` : name,
      med: lines(get(/drug|medication|med\b|rx\b|prescription/i))[0] || '',
      pharmacy: lines(get(/pharmacy/i))[0] || '', provider: lines(get(/provider|prescriber/i)).join(' '),
      detail: lines(get(/status|note|message|task|subject/i)).join(' · '), at: at && !isNaN(at) ? at.toISOString() : null,
    };
  }

  // The EHR side needs RxNT's own "Electronic Health Records" card clicked once per sign-in; it sets the
  // EHR session and lands on the EHR. The card is a button inside the dashboard's iframe.
  function clickCard(label) {
    const f = [...document.querySelectorAll('iframe')].find((x) => /CorporateDashboardSite/.test(x.src));
    const d = f && f.contentDocument;
    const b = d && [...d.querySelectorAll('button')].find((x) => (x.textContent || '').includes(label));
    if (b) { b.click(); return true; }
    return /auth\.rxnt\.com/.test(location.href) ? 'login' : false;
  }
  async function openEhr(win) {   // lands on the EHR dashboard
    await win.loadURL('https://app2.rxnt.com/dashboard/').catch(() => {});
    for (let i = 0; i < 25 && !win.isDestroyed(); i++) {
      await sleep(600);
      const r = await call(win, clickCard, 'Electronic Health Records');
      if (r === 'login') return 'login';
      if (r === true) break;
    }
    for (let i = 0; i < 25 && !win.isDestroyed(); i++) { await sleep(600); if (/\/ehrv9\/dashboard/.test(win.webContents.getURL())) break; }
    return !win.isDestroyed();
  }

  // Waits until the dashboard's Rx grid is there (or RxNT shows sign-in / something else).
  async function waitRxGrid(win, ms) {
    const until = Date.now() + ms;
    while (Date.now() < until && !win.isDestroyed()) {
      await sleep(600);
      const r = await call(win, () => {
        if (/auth\.rxnt\.com/.test(location.href)) return 'login';
        const f = [...document.querySelectorAll('iframe')].find((x) => /PrescriberDashboardV2/.test(x.src));
        const d = f && f.contentDocument;
        return d && [...d.querySelectorAll('a')].some((a) => /^Pending \(\d+\)/.test(a.innerText.trim())) ? 'ready' : 'wait';
      });
      if (r === 'login' || r === 'ready') return r;
    }
    return 'timeout';
  }

  async function dashCounts(win, ms, labels = DASH_LABELS, anchor, required) {
    const until = Date.now() + ms;
    while (Date.now() < until && !win.isDestroyed()) {
      await sleep(700);
      const r = await call(win, readDashCounts, labels, anchor, required);
      if (r.state === 'login' || r.state === 'ready') return r;
    }
    return { state: 'timeout' };
  }

  // 1) Counts from the EHR dashboard (opening the EHR from RxNT's home page if needed).
  // 2) Names from the prescriber dashboard tabs that have anything: Pending, Pharmacy Requests, Recent (sent) and Voided.
  let billingVia = 'link', billingLast = null;   // how Billing opened last time, and its last result
  async function readPending(win) {
    await win.loadURL(EHR_DASH).catch(() => {});
    const REQ = ['pending', 'refill', 'failed'];
    let d = await dashCounts(win, 15000, DASH_LABELS, undefined, REQ);
    if (d.state === 'timeout') { const o = await openEhr(win); if (o === 'login') return { needsLogin: true }; if (!o) return { error: 'unavailable' }; await win.loadURL(EHR_DASH).catch(() => {}); d = await dashCounts(win, 20000, DASH_LABELS, undefined, REQ); }
    if (d.state === 'login') return { needsLogin: true };
    if (d.state !== 'ready') return { error: 'unavailable' };
    const counts = d.counts, items = [];
    if (['pending', 'refill', 'sent', 'voided'].some((k) => counts[k] > 0)) {
      await win.loadURL(RX_DASH).catch(() => {});
      if ((await waitRxGrid(win, 20000)) === 'ready') {
        await call(win, () => { window.__rxClicked = {}; });
        for (const [label, kind] of RX_TABS) {
          if (!counts[kind]) continue;
          let r = { state: 'loading' };
          for (let i = 0; i < 20 && r.state === 'loading' && !win.isDestroyed(); i++) { await sleep(600); r = await call(win, rxReadTab, label); }
          if (r.state === 'ok') r.rows.forEach((row) => items.push(rxItem(kind, row)));
        }
      }
    }
    // Billing: the biller's unbilled queue (information) and patient payments not yet posted to a visit (Maria's part).
    // Billing changes slowly: read it at most every 25 minutes (reuse the last result in between), and go the way
    // that worked last time (the direct link often bounces, which used to cost 15 s every read).
    let payments = billingLast ? billingLast.payments : null;
    if (billingLast && Date.now() - billingLast.at < 25 * 60000) Object.assign(counts, billingLast.counts);
    else try {
      const B = { 'Unbilled Encounters': 'unbilled', 'Unposted Patient Payments': 'unposted', 'Pending Statements': 'statements' };
      const viaCard = async () => {
        await win.loadURL('https://app2.rxnt.com/dashboard/').catch(() => {});
        for (let i = 0; i < 20 && !win.isDestroyed(); i++) { await sleep(600); if ((await call(win, clickCard, 'Billing')) === true) break; }
        return dashCounts(win, 20000, B, 'Unbilled Encounters');
      };
      let b;
      if (billingVia === 'card') b = await viaCard();
      else {
        await win.loadURL('https://app2.rxnt.com/BillingV2/#/').catch(() => {});
        b = await dashCounts(win, 15000, B, 'Unbilled Encounters');
        if (b.state === 'timeout' && !win.isDestroyed()) { b = await viaCard(); if (b.state === 'ready') billingVia = 'card'; }
      }
      if (b.state === 'ready') {
        Object.assign(counts, b.counts);
        payments = counts.unposted > 0 ? await readPayments(win) : null;
        billingLast = { at: Date.now(), counts: b.counts, payments };
      }
    } catch {}
    let extras = {};
    try { extras = await readEhrExtras(win, counts); } catch {}
    return { items, counts, payments, ...extras };
  }

  // Unposted patient payments (card charged, not yet applied to a visit). Read from RxNT Billing's grid.
  // Deep links bounce to the dashboard, so we go there first and then switch the page in place.
  function readPaymentRows() {
    const rows = [...document.querySelectorAll('tr.dx-data-row')];
    if (!rows.length) return null;
    const head = [...document.querySelectorAll('.dx-header-row td')].map((t) => t.innerText.trim());
    const col = (n) => head.indexOf(n);
    return rows.map((r) => { const c = [...r.cells].map((x) => x.innerText.trim()); return { id: c[col('Payment #')], patient: c[col('Patient')], date: c[col('Payment Date')], method: c[col('Method')], amount: Number(String(c[col('Payment Amount')] || '').replace(/[^0-9.]/g, '')) || 0 }; });
  }
  async function readPayments(win) {
    await call(win, () => { location.hash = '#/searchpatientpayments'; });
    for (let i = 0; i < 20 && !win.isDestroyed(); i++) {
      await sleep(700);
      const rows = await call(win, readPaymentRows);
      if (rows && rows.length) return rows.map((p) => { const t = p.date ? new Date(p.date) : null; return { ...p, at: t && !isNaN(t) ? t.toISOString() : null }; });
    }
    return null;
  }

  // One read in a throwaway hidden window, capped at 210 seconds.
  let rxBusy = false, rxWin = null, rxAbort = null;
  async function readPendingOnce(pid) {
    if (rxBusy) return { error: 'busy' };
    rxBusy = true;
    let win, timer;
    try {
      win = rxWin = openReader(pid);   // inside try, so a failure here can't leave rxBusy stuck
      return await Promise.race([readPending(win), new Promise((r) => { rxAbort = r; timer = setTimeout(() => r({ error: 'timeout' }), 210000); })]);
    } finally { clearTimeout(timer); rxBusy = false; rxAbort = null; rxWin = null; if (win && !win.isDestroyed()) win.destroy(); }
  }
  // Called when the app gives up on a prescriptions read (time limit, wake): end it now and free the reader.
  function abortPending() { if (rxAbort) rxAbort({ error: 'cancelled' }); if (rxWin && !rxWin.isDestroyed()) rxWin.destroy(); }

  return { EHR_DASH, openEhr, readPending, readPendingOnce, abortPending };
};

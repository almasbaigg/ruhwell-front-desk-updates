// Diagnostics: screen notes, usage counts, findings, problem reports and the daily upload to the private diagnostics repo.
// Moved out of main.js in 3.9.4 (no behaviour change). main.js passes in what this part uses; names that
// main.js changes later (or sets up after this part) are read through $ so they are always current.
module.exports = function setup($) {
  const { accountHealth, activity, app, diag, diagLines, dialog, fs, ipcMain, path, rxtasks, scrub, sendsScheduledTexts, store, syncStatus, updater, ymd } = $;
  // Notes from the screens (errors, which screen is open, layout problems). Only short plain values go in, and
  // the log's own scrubber hides anything that could be a name or a number.
  ipcMain.on('diag:ui', (_e, what, info) => {
    const safe = {};
    for (const [k, v] of Object.entries(info || {}).slice(0, 8)) {
      if (typeof v === 'number' || typeof v === 'boolean') safe[String(k).slice(0, 20)] = v;
      else if (typeof v === 'string') safe[String(k).slice(0, 20)] = v.replace(/[^\w .:#>\-\/×,()]/g, '').slice(0, 160);
    }
    diag('ui', String(what).replace(/[^\w .:-]/g, '').slice(0, 40), safe);
  });
  // Usage counts for improving the app: which screens and buttons are used (ids only, never names or text),
  // per day, kept 60 days; plus a snapshot of settings choices (on/off and option values, no numbers or keys).
  const USAGE_FILE = 'usage.json';
  let usage = null, usageT = null;
  const recentSteps = [];   // the last 40 clicks/screens with times (button ids only), for Problem or Idea reports
  const usageLoad = () => usage || (usage = (() => { try { return store.raw.readPlain(USAGE_FILE, {}) || {}; } catch { return {}; } })());
  ipcMain.on('usage', (_e, k) => {
    if (typeof k !== 'string' || !/^[\w:.\- ]{1,60}$/.test(k)) return;
    recentSteps.push([Date.now(), k]); if (recentSteps.length > 40) recentSteps.shift();
    if (!/^(time|screen):/.test(k)) diag('ui', 'click', { id: k });   // 3.13: button ids only
    const u = usageLoad(), d = ymd(new Date()); (u.days = u.days || {})[d] = u.days[d] || {}; u.days[d][k] = (u.days[d][k] || 0) + 1;
    clearTimeout(usageT); usageT = setTimeout(() => { try { const cut = ymd(new Date(Date.now() - 60 * 864e5)); for (const x of Object.keys(u.days)) if (x < cut) delete u.days[x]; store.raw.writePlain(USAGE_FILE, u); } catch {} }, 5000);
  });
  ipcMain.on('usage-inventory', (_e, ids) => { if (!Array.isArray(ids)) return; const u = usageLoad(); u.inventory = ids.filter((x) => typeof x === 'string' && /^[\w:.\- ]{1,60}$/.test(x)).slice(0, 600); });
  function usageSummary() {
    const u = usageLoad(), cut = ymd(new Date(Date.now() - 7 * 864e5)), tot = {};
    for (const [d, m] of Object.entries(u.days || {})) if (d >= cut) for (const [k, n] of Object.entries(m)) tot[k] = (tot[k] || 0) + n;
    const top = Object.entries(tot).sort((a, b) => b[1] - a[1]);
    const screens = top.filter(([k]) => k.startsWith('screen:')).map(([k, n]) => `${k.slice(7)} ${n}`).join(', ');
    const buttons = top.filter(([k]) => !k.startsWith('screen:') && !k.startsWith('time:')).slice(0, 40).map(([k, n]) => `${k} ${n}`).join(', ');
    const time = top.filter(([k]) => k.startsWith('time:')).map(([k, n]) => `${k.slice(5)} ${Math.round(n / 2)}m`).join(', ');
    const used = new Set(Object.values(u.days || {}).flatMap((m) => Object.keys(m)));
    const never = (u.inventory || []).filter((k) => !used.has(k)).slice(0, 80).join(', ');
    const st = store.settings.get(), on = (v) => (v ? 'on' : 'off');
    const snap = [`sending hours ${(st.quietHours || {}).start || '?'}-${(st.quietHours || {}).end || '?'}`, `office hours ${(st.sync || {}).busyStart || '?'}-${(st.sync || {}).busyEnd || '?'}`, `signature ${on(st.signatureOn)}`, `morning summary ${on((st.summary || {}).on)}`, `wrap-up nudge ${on((st.nudge || {}).on)}`, `start at login ${on(st.openAtLogin)}`, `keep running ${on(st.closeToTray)}`, `sound ${on(st.sound)}`, `daily backup ${on(st.autoBackup)}`, `templates ${(st.templates || []).length}`, `greetings ${on(st.greetings !== false)}`, `alerts ${Object.entries(st.alertPrefs || {}).map(([k, v]) => `${k}:${v && v.desk ? 'P' : ''}${v && v.text ? 'T' : ''}`).join(' ')}`, `mac zoom ${st.macZoom || 'default'}`].join(' · ');
    return `Usage (last 7 days):\n  screens: ${screens || '—'}\n  time on screens: ${time || '—'}\n  buttons: ${buttons || '—'}\n  never used (60 days): ${never || '—'}\nSettings: ${snap}\n\n`;
  }
  // Findings: what went wrong this week, counted and dated, instead of a raw log. Sign-in problems, failed reads,
  // failed or uncertain sends and faxes, slow reads, layout problems, and data that looks wrong. No patient details.
  function findings(quiet = []) {
    // Two weeks of log, so this week can be compared with the week before.
    const L = diagLines(14), groups = new Map(), slow = {}, slowPrev = {}, out = [], wk = Date.now() - 7 * 864e5;
    const lastOk = {}, mem = [], cpu = [], sleeps = [], settingsChanged = new Set(); let top = { mb: 0, during: '' };
    const stamp = (d, t) => new Date(`${d}T${t}:00`).getTime();
    // kind: 'person' (someone needs to do something) or 'self' (it recovered by itself); decided below.
    const add = (k, d, t, kind = 'person', part = '') => { const at = stamp(d, t), g = groups.get(k) || { n: 0, prev: 0, first: '', last: '', lastAt: 0, kind, part };
      if (at < wk) { g.prev++; groups.set(k, g); return; }
      g.n++; if (!g.first) g.first = `${d} ${t}`; g.last = `${d} ${t}`; g.lastAt = at; groups.set(k, g); };
    for (const { day: d, line } of L) {
      const m = line.replace(/\r$/, '').match(/^(\d\d:\d\d):\d\d (\S+)\s+(.*)$/); if (!m) continue; const [, t, part, rest] = m;
      const at = stamp(d, t), recent = at >= wk;
      const why = ((rest.match(/why=(.*?)(?: tries=|$)/) || [])[1] || '').replace(/\s*ms=\d+/g, '').trim();
      if (/^ok /.test(rest) && recent) lastOk[part] = Math.max(lastOk[part] || 0, at);
      if (/^msg call /.test(rest)) add(`RxNT message call · ${rest.replace(/^msg call\s*/, '').slice(0, 220)}`, d, t, 'self');
      else if (/quiet sign-in steps result=(failed|step)/.test(rest)) add(`Sign-in detail · ${part}: ${((rest.match(/steps=(.*)$/) || [])[1] || '').split(' > ').slice(-3).join(' > ').slice(0, 120)}`, d, t, 'self', part);
      else if (/quiet sign-in result=(code|failed|step|bad)/.test(rest)) add(`Sign-in · ${part}: quiet sign-in stopped (${rest.match(/result=(\w+)/)[1] === 'code' ? 'needs a verification code' : rest.match(/result=(\w+)/)[1]})`, d, t, 'person', part);
      else if (/^failed /.test(rest) && !/cancelled/.test(why)) add(`Read failed · ${part}: ${why.trim() || 'no reason given'}`, d, t, 'person', part);
      else if (/^skipped /.test(rest) && /not connected/.test(why)) add(`Paused · ${part}: ${why.trim()}`, d, t, 'person', part);
      else if (/file stopped|file uncertain|upload.*(failed|uncertain)/.test(rest)) add(`Fax not filed · ${rest.replace(/\s+/g, ' ').slice(0, 90)}`, d, t);
      else if (/(send|sent|text|email).*(failed|uncertain)/.test(rest) && part !== 'ui') add(`Send problem · ${part}: ${rest.replace(/\s+/g, ' ').slice(0, 90)}`, d, t);
      else if (part === 'ui' && /^mismatch /.test(rest)) add(`Screen didn't match · ${(rest.match(/where=(\S+)/) || [])[1] || '?'}: ${((rest.match(/what=(.*?)(?: \w+=|$)/) || [])[1] || '').slice(0, 90)}`, d, t);
      else if (part === 'ui' && /^layout /.test(rest)) add(`Layout problem · ${(rest.match(/screen=(\S+)/) || [])[1] || '?'}: ${(rest.match(/issues=(.*)$/) || [])[1] || ''}`.slice(0, 160), d, t);
      else if (part === 'app' && /^peak /.test(rest)) { if (recent) { const v = +((rest.match(/peakMB=(\d+)/) || [])[1] || 0); if (v > top.mb) top = { mb: v, during: (rest.match(/during=(\S+)/) || [])[1] || '' }; } }
      else if (/^(usage|sleep|woke|unlocked|locked) ?/.test(rest) && part === 'app') {
        if (recent && /^usage /.test(rest)) { const mm = +((rest.match(/memMB=(\d+)/) || [])[1] || 0), cc = +((rest.match(/cpu=(\d+)/) || [])[1] || 0); if (mm) mem.push(mm); cpu.push(cc); }
        if (recent && /^woke /.test(rest)) sleeps.push(+((rest.match(/mins=(\d+)/) || [])[1] || 0));
      }
      else if (part === 'settings' && /^changed /.test(rest)) { if (recent) ((rest.match(/keys=(\S+)/) || [])[1] || '').split(',').filter(Boolean).forEach((k) => settingsChanged.add(k)); }
      else if (/reader rebuilt|crash|uncaught|error/i.test(rest)) {
        // Errors say where (file:line) and on which screen, so they can be found.
        const msg = ((rest.match(/msg=(.*?)(?: at=| kind=| screen=| last=|$)/) || [])[1] || rest).replace(/\s+/g, ' ').slice(0, 80);
        const loc = [(rest.match(/at=(\S+)/) || [])[1], (rest.match(/screen=(\S+)/) || [])[1] && `on ${(rest.match(/screen=(\S+)/) || [])[1]}`, (rest.match(/last=(\S+)/) || [])[1] && `after ${(rest.match(/last=(\S+)/) || [])[1]}`].filter(Boolean).join(', ');
        add(`Technical · ${part}: ${msg}${loc ? ` (${loc})` : ''}`, d, t);
      }
      const ok = rest.match(/^ok .*ms=(\d+)/); if (ok) { const ms = +ok[1], bucket = recent ? slow : slowPrev; bucket[part] = Math.max(bucket[part] || 0, ms); }
    }
    // A read or sign-in problem counts as "fixed itself" when that part read fine afterwards.
    for (const g of groups.values()) if (g.kind === 'person' && g.part && lastOk[g.part] > g.lastAt) g.kind = 'self';
    const line = ([k, g]) => `  ${k} — ${g.n}× (first ${g.first}, last ${g.last})${g.prev ? ` · week before: ${g.prev}×` : ' · new this week'}`;
    const rows = [...groups.entries()].filter(([, g]) => g.n).sort((a, b) => b[1].n - a[1].n);
    const person = rows.filter(([, g]) => g.kind === 'person'), self = rows.filter(([, g]) => g.kind === 'self');
    const gone = [...groups.entries()].filter(([, g]) => !g.n && g.prev).map(([k, g]) => `  ${k} — ${g.prev}× the week before, none this week`);
    out.push('Needs a person:');
    out.push([...quiet.map((q) => `  Computer gone quiet · ${q}`), ...person.slice(0, 20).map(line)].join('\n') || '  Nothing.');
    out.push('Fixed itself (no action needed):');
    out.push(self.slice(0, 15).map(line).join('\n') || '  Nothing.');
    if (gone.length) { out.push('Better than the week before:'); out.push(gone.slice(0, 10).join('\n')); }
    out.push('This computer:');
    if (mem.length) out.push(`  App memory: typical ${mem.sort((a, b) => a - b)[Math.floor(mem.length / 2)]} MB, highest ${Math.max(...mem)} MB · CPU highest ${Math.max(...cpu)}%`);
    if (top.mb) out.push(`  Memory peak: ${top.mb} MB while ${top.during === 'idle' ? 'no read was running' : `reading ${top.during}`}`);
    if (sleeps.length) out.push(`  Computer asleep: ${sleeps.length}× this week, longest ${Math.round(Math.max(...sleeps) / 6) / 10} h`);
    if (settingsChanged.size) out.push(`  Settings changed this week: ${[...settingsChanged].slice(0, 15).join(', ')}`);
    const sl = Object.entries(slow).filter(([, ms]) => ms > 20000).map(([k, ms]) => `${k} ${Math.round(ms / 1000)}s${slowPrev[k] ? ` (week before ${Math.round(slowPrev[k] / 1000)}s)` : ''}`);
    if (sl.length) out.push(`  Slow reads (slowest this week): ${sl.join(', ')}`);
    // Faxes that never came down from Doximity, and the step they stop at (counts only).
    try { const miss = $.faxes.list().filter((f) => f.status === 'new' && f.download === 'failed'), by = {}; miss.forEach((f) => { const w = f.dlWhy || 'before 3.14.3'; by[w] = (by[w] || 0) + 1; }); if (miss.length) out.push(`  Faxes not downloaded: ${miss.length} (${Object.entries(by).map(([k, n]) => `${k} ${n}`).join(', ')}) · oldest ${miss.map((f) => String(f.at).slice(0, 10)).sort()[0]}`); } catch {}
    // Data that looks wrong (counts only).
    try {
      const P = Object.values(store.patients.all()), d10 = (x) => String(x || '').replace(/\D/g, '');
      const byPhone = {}; P.forEach((p) => { const ph = d10(p.phone); if (ph) byPhone[ph] = (byPhone[ph] || 0) + 1; });
      const data = [[P.filter((p) => !d10(p.phone)).length, 'patients with no phone'], [P.filter((p) => d10(p.phone) && d10(p.phone).length !== 10).length, 'phones that are not 10 digits'],
        [P.filter((p) => p.age != null && p.age < 18 && p.contactType !== 'parent').length, 'minors with no parent set'], [Object.values(byPhone).filter((n) => n > 1).length, 'phone numbers shared by 2+ patients'],
        [P.filter((p) => (p.emailTyped || p.email) && !/^[^\s@]+@[^\s@]+\.[a-z]{2,}$/i.test((p.emailTyped || p.email).trim())).length, 'emails that look wrong']].filter(([n]) => n);
      if (data.length) out.push('  Data to check: ' + data.map(([n, l]) => `${n} ${l}`).join(', '));
    } catch {}
    try { const rx = rxtasks.list(); const f = (rx.items || []).filter((i) => i.kind === 'failed').length; if (f) out.push(`  Prescriptions that failed to send (in RxNT): ${f}`); } catch {}
    return `===== Findings (last 7 days) =====\n${out.join('\n')}\n`;
  }
  function diagText(quiet = []) {
    // Header from safe fields only (state + scrubbed reason), never raw text.
    const acc = Object.entries(accountHealth()).map(([k, a]) => `  ${k}: ${a.state || a.level}${a.action ? ' (' + a.action + ')' : ''}${a.why ? ' · ' + scrub(a.why) : ''}${a.at ? ' · last confirmed ' + a.at : ''}`).join('\n');
    const size = (d) => { let n = 0; try { for (const f of fs.readdirSync(d, { withFileTypes: true })) { const p = path.join(d, f.name); n += f.isDirectory() ? size(p) : fs.statSync(p).size; } } catch {} return n; };
    const mb = (b) => (b / 1048576).toFixed(1) + ' MB', ud = app.getPath('userData');
    // The biggest top-level folders (app folder names only), to see what fills the data folder.
    let big = ''; try { big = fs.readdirSync(ud, { withFileTypes: true }).filter((f) => f.isDirectory()).map((f) => [f.name, size(path.join(ud, f.name))]).sort((a, b) => b[1] - a[1]).slice(0, 5).map(([n, b]) => `${n.replace(/[^\w .-]/g, '').slice(0, 24)} ${mb(b)}`).join(', '); } catch {}
    // 3.11.1: the website data folders by owner (this RxNT login, an older RxNT login, Doximity, other) and, for the big
    // ones, which kind of storage is big. Folder kinds only, no names from inside.
    let parts = ''; try { const pd = path.join(ud, 'Partitions'), cur = (() => { try { return String($.pid() || ''); } catch { return ''; } })();
      const who = (n) => (n === 'doximity' ? 'Doximity' : /^rxnt-/i.test(n) ? (cur && n.toLowerCase() === `rxnt-${cur}`.toLowerCase() ? 'RxNT (this login)' : 'RxNT (older login)') : 'other');
      parts = fs.readdirSync(pd, { withFileTypes: true }).filter((f) => f.isDirectory()).map((f) => { const p = path.join(pd, f.name), b = size(p);
        const kinds = b > 50 * 1048576 ? fs.readdirSync(p, { withFileTypes: true }).filter((k) => k.isDirectory()).map((k) => [k.name, size(path.join(p, k.name))]).sort((a, c) => c[1] - a[1]).slice(0, 3).map(([k, kb]) => `${k.replace(/[^\w .-]/g, '').slice(0, 20)} ${mb(kb)}`).join(', ') : '';
        return [who(f.name), b, kinds]; }).sort((a, c) => c[1] - a[1]).slice(0, 6).map(([w, b, k]) => `${w} ${mb(b)}${k ? ` (${k})` : ''}`).join('; ');
      const tr = store.settings.get().siteCacheTrimAt; if (tr) parts += ` · caches last cleared ${String(tr).slice(0, 10)}`; } catch {}
    const head = `Ruhwell Front Desk ${app.getVersion()} · ${process.platform} ${process.arch} · saved ${new Date().toISOString()}\nData folder: ${mb(size(ud))} (cache ${mb(size(path.join(ud, 'Cache')) + size(path.join(ud, 'Code Cache')))})${big ? `\nBiggest: ${big}` : ''}${parts ? `\nWebsite data: ${parts}` : ''}\nAccounts:\n${acc}\n\n`;
    const st = store.settings.get(), up = (() => { try { return updater.status(); } catch { return {}; } })();
    const ver = `Version ${app.getVersion()}${st.versionAt ? ` since ${String(st.versionAt).slice(0, 10)}` : ''}${st.prevVersion ? ` (was ${st.prevVersion})` : ''} · update check: ${up.status || '?'}${up.version ? ` ${up.version}` : ''} · sends scheduled texts: ${sendsScheduledTexts() ? 'yes' : 'no'}\n`;
    return head + ver + findings(quiet) + '\n' + usageSummary() + '\n===== What was done (last 3 days, newest last) =====\n' + diagLines(3).filter((x) => /^\S+ (do|chat|daytext|followups|send|settings|reviews|fax|notify) |^\S+ app +(start|website|cache|timers|error)/.test(x.line)).slice(-250).map((x) => `${x.day.slice(5)} ${x.line.replace(/\r$/, '')}`).join('\n') + '\n\n===== Last 100 log lines (for detail) =====\n' + diagLines(1).slice(-100).map((x) => x.line).join('\n') + '\n';
  }
  ipcMain.handle('diag:save', async () => {
    const r = await dialog.showSaveDialog($.win, { defaultPath: path.join(app.getPath('downloads'), `Ruhwell Front Desk diagnostics ${ymd(new Date())}.txt`), filters: [{ name: 'Text', extensions: ['txt'] }] });
    if (r.canceled || !r.filePath) return { canceled: true };
    fs.writeFileSync(r.filePath, diagText()); return { ok: true, path: r.filePath };
  });
  // Diagnostics to GitHub: weekly (if on) and on demand, into a PRIVATE repository Almas owns, with an access key he
  // creates and enters himself (stored encrypted). The file is the same scrubbed text as Save Diagnostics (no
  // patient details). The repository is checked to be private before anything is sent.
  const GH_REPO = 'almasbaigg/ruhwell-diagnostics';   // the private diagnostics repository (changeable in Settings)
  const ghCfg = () => { const c = store.settings.get().ghDiag || {}; return { ...c, repo: c.repo || GH_REPO }; };
  const ghToken = () => { try { return (store.raw.readSecure('gh-diag.bin', {}) || {}).token || ''; } catch { return ''; } };
  async function gh(pathname, opts = {}) {
    const t = ghToken(); if (!t) throw new Error('no key');
    const r = await fetch(`https://api.github.com${pathname}`, { ...opts, headers: { Authorization: `Bearer ${t}`, Accept: 'application/vnd.github+json', 'User-Agent': 'Ruhwell-Front-Desk', ...(opts.headers || {}) }, signal: AbortSignal.timeout(30000) });
    const body = await r.json().catch(() => ({})); return { status: r.status, body };
  }
  async function ghCheck() {
    const repo = ghCfg().repo; if (!repo || !/^[\w.-]+\/[\w.-]+$/.test(repo)) return { error: 'Enter the repository as owner/name.' };
    if (!ghToken()) return { error: 'Add the access key first.' };
    let r; try { r = await gh(`/repos/${repo}`); } catch { return { error: "Couldn't reach GitHub." }; }
    if (r.status === 401) return { error: 'GitHub refused the key (expired or mistyped).' };
    if (r.status === 404) return { error: "Repository not found, or the key can't see it." };
    if (r.status !== 200) return { error: `GitHub answered ${r.status}.` };
    if (!r.body.private) return { error: 'That repository is public. Diagnostics only go to a private repository.' };
    return { ok: true };
  }
  // A problem report typed by the user: known patient names, long numbers and email addresses are removed before upload.
  // 3.9.7: short names too (2 letters), names in any alphabet, any run of 4+ digits (codes, dates of birth, numbers); and if
  // the patient list can't be read, the typed text stays on this computer (only "[description kept on this computer]" goes).
  function scrubNote(t) {
    let s = String(t || '').slice(0, 4000);
    try {
      const all = store.patients.all(); if (store.raw.lockedFiles().includes('patients.bin')) throw new Error('locked');
      const names = new Set(); for (const p of Object.values(all)) for (const n of [p.first, p.last]) for (const part of String(n || '').trim().split(/[\s-]+/)) if (part.length >= 2) names.add(part.toLowerCase());
      s = s.replace(/\p{L}[\p{L}']+/gu, (w) => (names.has(w.toLowerCase()) ? '[name]' : w));
    } catch { return '[description kept on this computer: the patient list could not be checked]'; }
    return s.replace(/[\w.+-]+@[\w-]+\.[\w.]+/g, '[email]').replace(/\d[\d\s().\/-]{2,}\d/g, '[number]');
  }
  // Each computer keeps only its last 3 Diagnostics files in the repo; older ones go when a new one is sent.
  // Problem or Idea reports are never removed here (they're removed once a release addresses them).
  async function ghTidy(who, dev) {
    const repo = ghCfg().repo, r = await gh(`/repos/${repo}/contents/Diagnostics`); if (r.status !== 200 || !Array.isArray(r.body)) return;
    const mine = r.body.filter((f) => f.type === 'file' && f.name.endsWith(` – ${who} ${dev}.txt`)).map((f) => {
      const m = f.name.match(/^(\d{4}-\d\d-\d\d) (\d{1,2})\.(\d\d) (AM|PM)/); if (!m) return null;
      const h = (+m[2] % 12) + (m[4] === 'PM' ? 12 : 0); return { f, t: Date.parse(`${m[1]}T${String(h).padStart(2, '0')}:${m[3]}:00`) };
    }).filter(Boolean).sort((a, b) => b.t - a.t);
    for (const { f } of mine.slice(3)) {
      try { await gh(`/repos/${repo}/contents/${['Diagnostics', f.name].map(encodeURIComponent).join('/')}`, { method: 'DELETE', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ message: `Tidy: older diagnostics (${who} ${dev})`, sha: f.sha }) }); } catch {}
    }
    if (mine.length > 3) diag('diag', 'github tidied', { removed: mine.length - 3 });
  }
  // Problem or Idea: the note (scrubbed) plus context that helps fix it without patient details: what was on screen,
  // the last steps (button names only), recent errors from the log, account states, window size.
  function reportText(note, screen, extra) {
    // One box (Almas, Dec 2): no problem/idea label.
    const t0 = Date.now() - 30 * 60000, fmt = (t) => new Date(t).toTimeString().slice(0, 8);
    const steps = recentSteps.filter(([t]) => t >= t0).slice(-25).map(([t, k]) => `  ${fmt(t)} ${k}`).join('\n') || '  (none)';
    let logs = ''; try { const now = new Date(), hm = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`, from = new Date(t0), fhm = `${String(from.getHours()).padStart(2, '0')}:${String(from.getMinutes()).padStart(2, '0')}`;
      logs = diagLines(1).map((x) => x.line.replace(/\r$/, '')).filter((l) => l.slice(0, 5) >= fhm && l.slice(0, 5) <= hm && !/^\S+ ui +(screen|display)/.test(l)).slice(-40).join('\n'); } catch {}
    let accts = ''; try { const st = syncStatus(); accts = Object.entries(st.accounts || {}).map(([k, a]) => `  ${k}: ${a && a.state}`).join('\n'); } catch {}
    const ctx = String(extra.context || '').replace(/[^\w :=,.\-|/]/g, '').slice(0, 300);
    return [`PROBLEM OR IDEA`, `Screen: ${String(screen).replace(/[^\w -]/g, '').slice(0, 30)}${ctx ? ` · ${ctx}` : ''}`,
      `What happened / idea:\n${scrubNote(note)}`, extra.expected ? `What was expected:\n${scrubNote(extra.expected)}` : '',
      `Version ${app.getVersion()} · ${process.platform === 'darwin' ? 'Mac' : 'PC'} ${require('os').release()} · window ${$.win && !$.win.isDestroyed() ? $.win.getSize().join('x') : '?'} · zoom ${$.win && !$.win.isDestroyed() ? $.win.webContents.getZoomFactor() : '?'}`,
      `\nLast steps (30 min):\n${steps}`, `\nAccounts:\n${accts}`, `\nLog (30 min, no screen changes):\n${logs || '  (nothing)'}`].filter(Boolean).join('\n') + '\n';
  }
  // Every try is recorded (when, and why it failed), so Settings can say exactly what happened and when.
  async function ghSend(why = 'manual', note = '', screen = '', extra = {}) {
    const r = await ghSendOnce(why, note, screen, extra), at = new Date().toISOString();
    store.settings.set({ ...store.settings.get(), ghDiag: { ...ghCfg(), ...(r && r.ok ? { lastAt: at, lastFail: null } : { lastFail: { at, error: String((r && r.error) || 'Not sent').slice(0, 160) } }) } });
    return { ...r, at };
  }
  // Other computers whose daily check is 2+ days late (from the file names in the private diagnostics folder only).
  async function quietComputers(me, dev) {
    const r = await gh(`/repos/${ghCfg().repo}/contents/Diagnostics`); if (r.status !== 200 || !Array.isArray(r.body)) return [];
    const last = {};
    for (const f of r.body) { const m = String(f.name).match(/^(\d{4}-\d\d-\d\d) .* – (?:Daily check|Diagnostics) – (.+)\.txt$/); if (m && (!last[m[2]] || m[1] > last[m[2]])) last[m[2]] = m[1]; }
    const today = new Date(), out = [];
    for (const [who, day] of Object.entries(last)) { if (who === `${me} ${dev}`) continue; const days = Math.floor((today - new Date(`${day}T12:00:00`)) / 864e5); if (days >= 2) out.push(`${who}: last daily check ${day} (${days} days ago). Is the app open there?`); }
    return out;
  }
  async function ghSendOnce(why = 'manual', note = '', screen = '', extra = {}) {
    const c = await ghCheck(); if (!c.ok) { diag('diag', 'github not sent', { why: c.error }); return c; }
    const who = String(store.settings.get().userName || process.platform).replace(/[^\w-]/g, '').slice(0, 20) || 'computer';
    const d = new Date(), stamp = `${ymd(d)}-${String(d.getHours()).padStart(2, '0')}${String(d.getMinutes()).padStart(2, '0')}`;
    // Two folders, no subfolders; plain file names that sort by date: "Reports/2026-12-01 9.19 AM – Problem report – Almas PC.txt".
    const h12 = d.getHours() % 12 || 12, ampm = d.getHours() < 12 ? 'AM' : 'PM', dev = process.platform === 'darwin' ? 'Mac' : 'PC';
    const nice = `${ymd(d)} ${h12}.${String(d.getMinutes()).padStart(2, '0')} ${ampm} – ${note ? 'Feedback' : why === 'daily' || why === 'weekly' ? 'Daily check' : 'Diagnostics'} – ${who} ${dev}.txt`;
    const file = `${note ? 'Reports' : 'Diagnostics'}/${nice}`;
    const body = note ? reportText(note, screen, extra) : diagText(note ? [] : await quietComputers(who, dev).catch(() => []));   // never screenshots (they can show patients)
    let r; try { r = await gh(`/repos/${ghCfg().repo}/contents/${file.split('/').map(encodeURIComponent).join('/')}`, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ message: `${note ? 'Problem report' : 'Diagnostics'} ${stamp} (${who}, ${app.getVersion()}, ${why})`, content: Buffer.from(body, 'utf8').toString('base64') }) }); }
    catch { r = { status: 0 }; }
    // GitHub sometimes saves the file but times out answering (522 seen Dec 2): look before calling it failed,
    // and try once more if it really isn't there.
    if (r.status !== 201 && r.status !== 200) {
      const url = `/repos/${ghCfg().repo}/contents/${file.split('/').map(encodeURIComponent).join('/')}`;
      const there = async () => { try { return (await gh(url)).status === 200; } catch { return false; } };
      await new Promise((res) => setTimeout(res, 3000));
      if (!(await there())) {
        diag('diag', 'github retry', { status: r.status });
        try { r = await gh(url, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ message: `${note ? 'Problem report' : 'Diagnostics'} ${stamp} (${who}, ${app.getVersion()}, ${why})`, content: Buffer.from(body).toString('base64') }) }); } catch { r = { status: 0 }; }
        if (r.status !== 201 && r.status !== 200) { await new Promise((res) => setTimeout(res, 3000)); if (!(await there())) { diag('diag', 'github not sent', { status: r.status }); return { error: r.status ? `GitHub answered ${r.status}. Try again in a minute.` : "Couldn't reach GitHub." }; } }
      }
    }
    if (!note) ghTidy(who, dev).catch(() => {});
    store.settings.set({ ...store.settings.get(), ghDiag: { ...ghCfg(), lastAt: d.toISOString() } });
    diag('diag', 'github sent', { why }); activity.add('App', 'diagnostics-sent', { to: 'GitHub', why });
    return { ok: true, file };
  }
  ipcMain.handle('diag:gh:status', () => ({ repo: ghCfg().repo || 'almasbaigg/ruhwell-diagnostics', weekly: ghCfg().weekly !== false, hasKey: !!ghToken(), lastAt: ghCfg().lastAt || null, lastFail: ghCfg().lastFail || null }));
  ipcMain.handle('diag:gh:set', async (_e, { repo, token, weekly }) => {
    if (typeof token === 'string' && token.trim()) store.raw.writeSecure('gh-diag.bin', { token: token.trim() });
    store.settings.set({ ...store.settings.get(), ghDiag: { ...ghCfg(), ...(repo != null ? { repo: String(repo).trim().replace(/^https:\/\/github\.com\//, '').replace(/\/$/, '') } : {}), ...(weekly != null ? { weekly: !!weekly } : {}) } });
    return ghCheck();
  });
  ipcMain.handle('diag:gh:forget', () => { try { store.raw.writeSecure('gh-diag.bin', {}); } catch {} store.settings.set({ ...store.settings.get(), ghDiag: { ...ghCfg(), weekly: false } }); return true; });
  ipcMain.handle('diag:gh:send', () => ghSend('manual'));
  // 3.11.1 (Almas, Dec 21: Maria's ideas weren't arriving, none since Dec 8): every report is logged (sent or why not),
  // and one that couldn't be sent is kept (encrypted) and sent again with the next daily check, so nothing is lost.
  const PENDING = 'reports-pending.bin';
  async function sendReport(o) {
    const r = await ghSend('report', String(o.note || '').trim() || '(no description)', o.screen, { kind: o.kind, expected: String(o.expected || '').trim(), context: o.context }).catch((e) => ({ error: String((e && e.message) || e).slice(0, 120) }));
    diag('diag', r && r.ok ? 'report sent' : 'report not sent', r && r.ok ? {} : { why: String((r && r.error) || 'unknown').slice(0, 80) });
    return r;
  }
  ipcMain.handle('diag:gh:report', async (_e, o = {}) => {
    const r = await sendReport(o);
    if (!(r && r.ok)) { try { const q = store.raw.readSecure(PENDING, []) || []; q.push({ ...o, at: new Date().toISOString() }); store.raw.writeSecure(PENDING, q.slice(-20)); } catch {} return { ...r, kept: true }; }
    return r;
  });
  async function sendPendingReports() {
    let q = []; try { q = store.raw.readSecure(PENDING, []) || []; } catch { return; } if (!q.length) return;
    const left = []; for (const o of q) { const r = await sendReport({ ...o, note: `${o.note}\n\n(written ${String(o.at || '').slice(0, 16).replace('T', ' ')}, sent later)` }); if (!(r && r.ok)) left.push(o); }
    try { store.raw.writeSecure(PENDING, left); } catch {}
  }
  // "Capture the App": a picture of the main window (behind the report box) for Problem or Idea.
  // (diag:capture removed: problem reports carry no screenshots.)
  // Daily (Almas, Dec 1): checked every 2 hours; sends when the last upload is 20+ hours old (key + repo set). Turned on
  // once for computers set up before (the setting keeps its old name "weekly" = automatic). Old ones are tidied (last 3 kept).
  setInterval(() => { const c = ghCfg(); if (!c.repo || !ghToken()) return; sendPendingReports().catch(() => {}); if (c.weekly === false) return; if (c.lastAt && Date.now() - new Date(c.lastAt) < 20 * 3600e3) return; ghSend('daily').catch(() => {}); }, 2 * 3600e3);
};

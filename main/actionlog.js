// The action log (3.13, Almas: "aggressively log pretty much everything"): every request a screen makes to the app goes
// into the diagnostics log: its name, how long it took and whether it worked. Never what was in it (no names, numbers,
// message text or keys): only the request's own name, a time, and an error reason that goes through the log's scrubber.
// Reading and polling requests are logged only when they fail or are slow, and repeats are counted, so the log stays readable.
const ROUTINE = /[:-](get|list|status|state|info|all|days?|range|count|counts|thread|threads|check|checks|summary|report|patients|url|viewing|sender|quiet|nextAllowed|parse|usage|audio|pdf|has\w*|progress)$/i;
const SLOW = 3000, SAME = 60000;
module.exports = function wrap(ipcMain, diag, now = () => Date.now()) {
  const handle = ipcMain.handle.bind(ipcMain), seen = new Map();
  const note = (what, info) => {
    const k = `${what}|${info.why || ''}`, s = seen.get(k), t = now();
    if (s && t - s.t < SAME) { s.n++; return; }
    if (seen.size > 500) seen.clear();
    seen.set(k, { t, n: 0 }); diag('do', what, s && s.n ? { ...info, alsoSince: s.n } : info);
  };
  ipcMain.handle = (ch, fn) => handle(ch, async (...a) => {
    const t0 = now();
    try {
      const r = await fn(...a), ms = now() - t0, no = r && typeof r === 'object' && !Array.isArray(r) && r.error;
      if (no) note(ch, { ms, result: 'no', why: String((r.code || (typeof r.error === 'string' ? r.error : 'yes'))).slice(0, 90) });
      else if (ms >= SLOW) note(ch, { ms, result: 'ok-slow' });
      else if (!ROUTINE.test(ch)) note(ch, { ms, result: 'ok' });
      return r;
    } catch (e) { note(ch, { ms: now() - t0, result: 'error', msg: String((e && e.message) || e).slice(0, 120) }); throw e; }
  });
};
module.exports.ROUTINE = ROUTINE;

// The day's schedule by text (3.13, Maria's idea, Dec 23: "can i get a text in the morning with my schedule for the day so i
// dont have to open up my laptop"). Goes to the "Alert texts go to" number. Times and counts only, never a patient's name.
// Sent once per day by the computer that sends scheduled texts (Maria's Mac). In the morning at the Morning Summary time,
// or the night before at 8 PM: a sleeping Mac can't send anything in the morning, so the night before is the sure one.
const EVENING = '20:00', LATE = 3 * 36e5, RETRY = 10 * 60000;
const live = (v) => !/cancel|delet|no.?show|missed|resched/i.test(v.statusText || '');
const tm = (iso) => new Date(iso).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
function message(items, when) {
  const v = (items || []).filter(live).slice().sort((a, b) => String(a.start).localeCompare(String(b.start)));
  const day = when === 'evening' ? 'tomorrow' : 'today', hi = when === 'evening' ? 'Good evening!' : 'Good morning!';
  if (!v.length) return `${hi} No visits ${day}.`;
  const last = v[v.length - 1], times = v.map((x) => tm(x.start)).join(', ');
  return `${hi} ${v.length} visit${v.length > 1 ? 's' : ''} ${day}, first at ${tm(v[0].start)}.${v.length > 1 ? `\n${times}` : ''}${last.end ? `\nDone around ${tm(last.end)}.` : ''}`;
}
// Which text is due now: { key, date, when } or null. sent = the last keys sent.
function due(now, summary, sent = []) {
  const mode = (summary && summary.text) || 'morning'; if (mode === 'off') return null;
  const at = (hm) => { const [h, m] = String(hm).split(':').map(Number), d = new Date(now); d.setHours(h, m || 0, 0, 0); return d.getTime(); };
  const ymd = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  const opts = [];
  if (mode === 'morning' || mode === 'both') opts.push(['morning', at((summary && summary.time) || '07:30'), new Date(now)]);
  if (mode === 'evening' || mode === 'both') { const d = new Date(now); d.setDate(d.getDate() + 1); opts.push(['evening', at(EVENING), d]); }
  for (const [when, t, d] of opts) { const date = ymd(d), key = `${when}:${date}`; if (now >= t && now - t < LATE && !sent.includes(key)) return { key, date, when }; }
  return null;
}
module.exports = function setup($) {
  const { diag, loadDay, pid, ringrx, sendsScheduledTexts, store } = $;
  let busy = false, nextTry = 0, fails = 0;
  const sentKeys = () => store.settings.get().dayTextSent || [];
  const setSent = (l) => store.settings.set({ ...store.settings.get(), dayTextSent: l.slice(-6) });
  async function tick(now = Date.now()) {
    if (busy || now < nextTry || !pid() || !sendsScheduledTexts()) return null;
    const d = due(now, store.settings.get().summary, sentKeys()); if (!d) { fails = 0; return null; }
    busy = true;
    try {
      const r = await loadDay(d.date);
      if (!r || !r.items) { nextTry = now + RETRY; diag('daytext', 'schedule not ready', { when: d.when }); return { waiting: true }; }
      const weekend = [0, 6].includes(new Date(`${d.date}T12:00:00`).getDay());
      if (!r.items.filter(live).length && weekend) { setSent([...sentKeys(), d.key]); return { skipped: 'weekend' }; }
      const to = await ringrx.alertNumber(pid());
      if (!to) { nextTry = now + 60 * 60000; diag('daytext', 'no number to text', {}); return { error: 'no number' }; }
      setSent([...sentKeys(), d.key]);   // marked first: never twice, even if the app closes mid-send
      try { await ringrx.sendSms(pid(), to, message(r.items, d.when)); fails = 0; diag('daytext', 'delivered', { when: d.when, visits: r.items.filter(live).length }); return { ok: true }; }
      catch (e) {
        const unsure = /UNCERTAIN/.test(String(e && e.code)) || (e && e.uncertain); fails++;
        if (!unsure && fails < 3) { setSent(sentKeys().filter((k) => k !== d.key)); nextTry = now + RETRY; }
        diag('daytext', 'not delivered', { when: d.when, why: String((e && e.code) || (e && e.message) || e).slice(0, 80), again: !unsure && fails < 3 }); return { error: true };
      }
    } catch (e) { nextTry = now + RETRY; diag('daytext', 'not delivered', { why: String((e && e.message) || e).slice(0, 80) }); return { error: true }; } finally { busy = false; }
  }
  return { tick };
};
Object.assign(module.exports, { message, due });

// What was done with each fax, for backups (3.14.3): never the fax itself, its text or a patient's name.
// Without this, a restored computer would offer faxes for filing that are already in a chart.
const INDEX = 'faxes.bin', HANDLED = ['filed', 'done', 'notpatient', 'spam'], RISKY = ['saving', 'uncertain'];
const pick = (f, keys) => Object.fromEntries(keys.filter((k) => f[k] !== undefined && f[k] !== null).map((k) => [k, f[k]]));
const read = (store) => store.raw.readSecure(INDEX, { items: [], seeded: null }) || { items: [], seeded: null };

function snapshot(store) {
  return (read(store).items || []).filter((f) => f && f.id && (HANDLED.includes(f.status) || RISKY.includes(f.attempt && f.attempt.state)))
    .map((f) => ({ ...pick(f, ['id', 'href', 'from', 'number', 'pages', 'at', 'dateUnknown', 'receivedAt', 'status', 'doneAt', 'filed']), ...(f.attempt && RISKY.includes(f.attempt.state) ? { attempt: f.attempt } : {}) }));
}
// Merge: what this computer knows stays. A fax the backup calls filed is filed here too, and one whose save was never
// confirmed comes back as "check the chart first", so neither can be uploaded twice.
function restore(store, list) {
  if (!Array.isArray(list) || !list.length) return 0;
  const ix = read(store), items = [...(ix.items || [])], at = new Map(items.map((f, i) => [f.id, i])); let n = 0;
  for (const b of list) {
    if (!b || typeof b.id !== 'string' || !b.id) continue;
    const risky = b.attempt && RISKY.includes(b.attempt.state) && b.status !== 'filed' ? { ...b.attempt, state: 'uncertain' } : null, i = at.get(b.id);
    if (i === undefined) {
      if (!risky && !HANDLED.includes(b.status)) continue;
      const base = pick(b, ['id', 'href', 'from', 'number', 'pages', 'at', 'dateUnknown', 'receivedAt', 'doneAt', 'filed']);
      // Handled: the small record only (no file), so Doximity listing it again can't bring it back as new.
      at.set(b.id, items.length); items.push(risky ? { ...base, status: HANDLED.includes(b.status) ? b.status : 'new', download: 'pending', tries: 0, attempt: risky } : { ...pick(b, ['id', 'at', 'doneAt', 'filed']), status: b.status, pruned: true }); n++; continue;
    }
    const f = items[i], tried = f.attempt && RISKY.includes(f.attempt.state);
    if (f.status === 'filed') continue;
    if (b.status === 'filed') { items[i] = { ...f, status: 'filed', doneAt: b.doneAt || new Date().toISOString(), filed: b.filed, attempt: null }; n++; }
    else if (risky && !tried) { items[i] = { ...f, attempt: risky }; n++; }
    else if (f.status === 'new' && !tried && !f.doneAt && HANDLED.includes(b.status)) { items[i] = { ...f, status: b.status, doneAt: b.doneAt || new Date().toISOString() }; n++; }
  }
  if (n) store.raw.writeSecure(INDEX, { ...ix, items });
  return n;
}
module.exports = { snapshot, restore };

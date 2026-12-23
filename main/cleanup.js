// Keeps the hidden RxNT and Doximity windows' website files from piling up (3.13).
// Only throwaway copies of web pages go (Cache, Code Cache, GPU caches, offline copies). Cookies, sign-ins, Local Storage
// and everything of the app's own live in other folders and are never touched: the folder names below are the whole list.
// History: 3.11.1's weekly clean never ran (its first line had ended up inside a comment). This part is tested on real folders.
const CACHE_DIRS = ['Cache', 'Code Cache', 'GPUCache', 'DawnWebGPUCache', 'DawnGraphiteCache', 'DawnCache'];
const LIMIT = 250 * 1048576, WEEK = 7 * 864e5, VERSION = 3;
module.exports = function setup($) {
  const { app, diag, fs, partitionFor, path, pid, session, store } = $;
  const root = () => path.join(app.getPath('userData'), 'Partitions');
  const mb = (b) => Math.round(b / 1048576);
  async function size(d) {
    let n = 0, list = []; try { list = await fs.promises.readdir(d, { withFileTypes: true }); } catch { return 0; }
    for (const f of list) { const p = path.join(d, f.name); try { n += f.isDirectory() ? await size(p) : (await fs.promises.stat(p)).size; } catch {} }
    return n;
  }
  const mark = () => store.settings.set({ ...store.settings.get(), siteCacheTrimAt: new Date().toISOString(), siteCacheTrimV: VERSION });
  // At start-up, before any hidden window opens (so nothing holds the files): over the limit, a week old, or a new clean version.
  async function atStart() {
    const st = store.settings.get(), last = Date.parse(st.siteCacheTrimAt || 0) || 0, before = await size(root());
    if (before < LIMIT && Date.now() - last < WEEK && st.siteCacheTrimV === VERSION) return { ran: false, before };
    let parts = []; try { parts = (await fs.promises.readdir(root(), { withFileTypes: true })).filter((f) => f.isDirectory()).map((f) => f.name); } catch {}
    let failed = 0;
    for (const p of parts) for (const c of CACHE_DIRS) { try { await fs.promises.rm(path.join(root(), p, c), { recursive: true, force: true, maxRetries: 2 }); } catch { failed++; } }
    const after = await size(root()); mark();
    diag('app', 'website files cleaned', { how: 'start', beforeMB: mb(before), afterMB: mb(after), notRemoved: failed });
    return { ran: true, before, after };
  }
  // While running (the app can stay open for weeks): through the browser itself, only when over the limit.
  const live = () => [...new Set([pid() ? partitionFor(pid()) : null, 'persist:doximity'].filter(Boolean))];
  async function whileRunning() {
    const before = await size(root()); if (before < LIMIT) return { ran: false, before };
    for (const pt of live()) { const s = session.fromPartition(pt); await Promise.allSettled([s.clearCache(), s.clearCodeCaches({}), s.clearStorageData({ storages: ['cachestorage', 'shadercache'] })]); }
    const after = await size(root()); mark();
    diag('app', 'website files cleaned', { how: 'running', beforeMB: mb(before), afterMB: mb(after) });
    return { ran: true, before, after };
  }
  // Whole website data of RxNT logins that are no longer this computer's (an older sign-in's leftovers).
  async function oldLogins() {
    const cur = pid() ? `rxnt-${pid()}`.toLowerCase() : null; if (!cur) return 0;
    let n = 0; try { for (const f of await fs.promises.readdir(root(), { withFileTypes: true })) if (f.isDirectory() && /^rxnt-/i.test(f.name) && f.name.toLowerCase() !== cur) { await session.fromPartition(`persist:${f.name}`).clearStorageData(); n++; } } catch {}
    return n;
  }
  return { atStart, whileRunning, oldLogins, size };
};
module.exports.CACHE_DIRS = CACHE_DIRS;

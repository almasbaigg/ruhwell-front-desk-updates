module.exports = (ipc) => {
  const ago = (m) => new Date(Date.now() - m * 60000).toISOString();
  const data = require('fs').readFileSync('/tmp/harness/fax.pdf').toString('base64');
  const items = [
    { id: 'f1', number: '(512) 555-0110', from: 'Quest Diagnostics', at: ago(35), pages: 1, status: 'new', download: 'done', category: 'Labs', suggest: [{ key: 'p0', why: 'name and DOB' }] },
    { id: 'f2', number: '(512) 555-0111', from: 'CVS Pharmacy #4411', at: ago(140), pages: 2, status: 'new', download: 'done', category: 'Pharmacy', readAt: ago(100) },
    { id: 'f3', number: '(512) 555-0112', from: 'Baylor Scott & White', at: ago(1500), pages: 4, status: 'filed', download: 'done', category: 'Records', readAt: ago(1400), doneAt: ago(1300), filed: { chart: '1000' } },
    { id: 'f4', number: '(512) 555-0113', from: 'Unknown sender', at: ago(1600), pages: 1, status: 'done', download: 'done', category: 'Other', readAt: ago(1550), doneAt: ago(1500) }];
  const swap = (ch, fn) => { ipc.removeHandler(ch); ipc.handle(ch, fn); };
  swap('fax:list', () => items);
  swap('fax:pdf', () => ({ mime: 'application/pdf', data }));
  try { swap('fax:read', () => true); } catch {}
};

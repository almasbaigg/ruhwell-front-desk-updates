module.exports = (ipc) => {
  const ago = (m) => new Date(Date.now() - m * 60000).toISOString();
  const items = [
    { id: 'e1', from: { name: 'Avery Stone', email: 'avery.stone@example.com' }, to: { email: 'hello@ruhwellmed.com' }, subject: 'Question about my refill &amp; next visit', snippet: 'Hi, I wanted to ask if it&#39;s possible to get my refill sent elsewhere…', at: ago(20), unread: true, count: 2, inbox: true },
    { id: 'e2', from: { name: 'Jordan Reyes', email: 'jreyes@example.com' }, to: { email: 'hello@ruhwellmed.com' }, subject: 'Insurance card', snippet: 'Attached is a photo of my new insurance card.', at: ago(200), unread: false, count: 1, inbox: true },
    { id: 'e3', from: { name: 'Texas Medical Board', email: 'news@tmb.example' }, to: { email: 'hello@ruhwellmed.com' }, subject: 'Quarterly bulletin', snippet: 'This quarter: renewals, CME reminders and more.', at: ago(1600), unread: false, count: 1, inbox: true }];
  const swap = (ch, fn) => { ipc.removeHandler(ch); ipc.handle(ch, fn); };
  swap('email:status', () => ({ connected: true, account: 'admin@ruhwellmed.com', sendAs: { email: 'hello@ruhwellmed.com', verified: true } }));
  swap('email:list', () => ({ items, next: null }));
  swap('email:read', () => ({ ok: true }));
  swap('email:thread', () => ({ messages: [
    { id: 'm1', from: { name: 'Avery Stone', email: 'avery.stone@example.com' }, at: ago(300), subject: 'Question about my refill & next visit', html: '<p>Hello, earlier message.</p>', files: [] },
    { id: 'm2', from: { name: 'Avery Stone', email: 'avery.stone@example.com' }, at: ago(20), subject: 'Question about my refill & next visit', html: "<p>Hi,</p><p>I wanted to ask if it's possible to get my refill sent to a different pharmacy this time. The one near my work is easier.</p><p>Also, could we move my next visit to Thursday?</p><p>Thanks,<br>Avery</p>", files: [{ name: 'pharmacy.pdf', size: 84000 }] }] }));
};

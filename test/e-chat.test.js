// 3.12 Team Chat: runs main/chat.js against a fake Google Chat (no network).
const assert = require('assert');
const files = {}, settingsFile = { keep: 'me' };
const store = {
  settings: { get: () => JSON.parse(JSON.stringify(settingsFile)), set: (s) => { for (const k of Object.keys(settingsFile)) delete settingsFile[k]; Object.assign(settingsFile, JSON.parse(JSON.stringify(s))); return true; } },
  raw: { readSecure: (n, f) => (n in files ? JSON.parse(JSON.stringify(files[n])) : f), writeSecure: (n, v) => { files[n] = v == null ? null : JSON.parse(JSON.stringify(v)); } },
};
files['google-key.bin'] = { clientId: 'x.apps.googleusercontent.com', secret: 's' };
files['chat-token.bin'] = { refresh: 'r', email: 'almas.baig@ruhwellmed.com' };
const calls = []; let msgs = [], created = null, postedIds = new Set();
const res = (status, body) => ({ ok: status < 300, status, json: async () => body, text: async () => JSON.stringify(body) });
async function fetchFn(url, o = {}) {
  const m = o.method || 'GET'; calls.push(`${m} ${url.replace('https://chat.googleapis.com/v1', '')}`);
  if (url.includes('oauth2.googleapis.com/token')) return res(200, { access_token: 'a', expires_in: 3600 });
  if (url.includes('/spaces?')) return res(200, { spaces: created ? [created] : [{ name: 'spaces/other', displayName: 'Something else' }] });
  if (url.endsWith('/spaces:setup')) { const b = JSON.parse(o.body); created = { name: 'spaces/T1', displayName: b.space.displayName, members: b.memberships }; return res(200, created); }
  if (/\/spaces\/T1\/members\//.test(url)) { const e = decodeURIComponent(url.split('/members/')[1]); return res(200, { member: { name: e.includes('almas') ? 'users/1' : 'users/2' } }); }
  if (/\/spaces\/T1\/messages\?messageId=/.test(url) && m === 'POST') {
    const id = url.split('messageId=')[1]; if (postedIds.has(id)) return res(409, { error: { message: 'exists' } });
    postedIds.add(id); const msg = { name: `spaces/T1/messages/${id}`, text: JSON.parse(o.body).text, createTime: new Date(Date.now() + msgs.length * 1000).toISOString(), sender: { name: 'users/1' } }; msgs.push(msg); return res(200, msg);
  }
  if (/\/spaces\/T1\/messages\/client-/.test(url)) return res(200, msgs.find((x) => url.endsWith(x.name.split('/').pop())));
  if (/\/spaces\/T1\/messages\?/.test(url)) { const f = new URL(url).searchParams.get('filter'); const after = f ? f.match(/"(.+)"/)[1] : ''; return res(200, { messages: msgs.filter((x) => !after || x.createTime > after).slice().reverse() }); }
  if (/\/spaces\/T1$/.test(url)) return res(200, created);
  return res(404, { error: { message: 'unexpected ' + url } });
}
const chat = require('../main/chat')({ store, shell: { openExternal() {} }, fetchFn });
(async () => {
  // First sign-in on the team: the space is made, with the rest of the team added (not me), and the settings file keeps its other keys.
  let r = await chat.sync();
  assert.ok(r.ok, JSON.stringify(r));
  assert.strictEqual(created.displayName, 'Ruhwell Front Desk Team');
  assert.deepStrictEqual(created.members.map((x) => x.member.name), ['users/admin@ruhwellmed.com']);
  assert.strictEqual(settingsFile.keep, 'me', 'saving chat settings keeps the rest of the settings file');
  assert.strictEqual(settingsFile.chat.space, 'spaces/T1');
  assert.strictEqual(settingsFile.chat.me, 'users/1');
  // Maria writes; I see it as new, from Maria, unread.
  msgs.push({ name: 'spaces/T1/messages/m1', text: 'Idea: bigger clock', createTime: new Date().toISOString(), sender: { name: 'users/2' } });
  r = await chat.sync();
  assert.strictEqual(chat.unread(), 1);
  const L = chat.list(); assert.strictEqual(L.items[0].who, 'Maria'); assert.strictEqual(L.items[0].mine, false);
  // Sending: once, even when the same send is tried again (a retry after a timeout).
  r = await chat.post('Sounds good', 'abc'); assert.ok(r.ok);
  r = await chat.post('Sounds good', 'abc'); assert.ok(r.ok, 'a repeat of the same send is treated as sent');
  assert.strictEqual(msgs.filter((x) => x.text === 'Sounds good').length, 1, 'posted once');
  assert.strictEqual(chat.unread(), 0, 'sending marks the chat read');
  assert.ok(chat.list().items.some((m) => m.mine && m.text === 'Sounds good'));
  // Never asks for Gmail: chat permissions only.
  const src = require('fs').readFileSync(require('path').join(__dirname, '..', 'main', 'chat.js'), 'utf8');
  assert.ok(!/gmail\./.test(src.match(/const SCOPES = \[[^\]]*\]/)[0]), 'no Gmail permission');
  assert.ok(src.includes("TOKEN = 'chat-token.bin'"), 'its own sign-in, not the Gmail one');
  // Sign out: the chat sign-in goes; the Gmail key file stays.
  chat.signOut(); assert.strictEqual(files['chat-token.bin'], null); assert.ok(files['google-key.bin']);
  console.log('e-chat OK');
})().catch((e) => { console.error(e); process.exit(1); });

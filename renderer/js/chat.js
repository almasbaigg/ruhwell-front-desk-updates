/* Ruhwell Front Desk — Team Chat (3.12): a shared Google Chat space for everyone who has the app.
   Its own sign-in (Settings → Connections → Team Chat), separate from Email. Built only from shared components. */
let chatItems = [], chatPending = [], chatSeen = null, chatLine = Promise.resolve();

// Soft sounds of our own (3.13), made on the spot: a quick rising "whoosh" when a message leaves, two gentle notes when one
// arrives while the chat is open. Settings → Sound turns them off. (Closed or in the background: the normal alert.)
let chatAC = null;
function chatSound(kind) {
  if ((settings || {}).sound === false) return;
  try {
    const ac = chatAC || (chatAC = new AudioContext()), t = ac.currentTime + .01; if (ac.state === 'suspended') ac.resume();
    if (kind === 'sent') {
      const len = .2, buf = ac.createBuffer(1, Math.ceil(ac.sampleRate * len), ac.sampleRate), d = buf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
      const n = ac.createBufferSource(), f = ac.createBiquadFilter(), g = ac.createGain(); n.buffer = buf; f.type = 'bandpass'; f.Q.value = 1.4;
      f.frequency.setValueAtTime(500, t); f.frequency.exponentialRampToValueAtTime(2600, t + len);
      g.gain.setValueAtTime(.0001, t); g.gain.exponentialRampToValueAtTime(.14, t + .06); g.gain.exponentialRampToValueAtTime(.0001, t + len);
      n.connect(f).connect(g).connect(ac.destination); n.start(t);
    } else for (const [hz, at] of [[660, 0], [880, .09]]) {
      const o = ac.createOscillator(), g = ac.createGain(); o.type = 'sine'; o.frequency.value = hz;
      g.gain.setValueAtTime(.0001, t + at); g.gain.exponentialRampToValueAtTime(.1, t + at + .015); g.gain.exponentialRampToValueAtTime(.0001, t + at + .28);
      o.connect(g).connect(ac.destination); o.start(t + at); o.stop(t + at + .3);
    }
  } catch {}
}

async function loadChat(fromUpdate) {
  if (!fromUpdate) window.api.chatViewing(true);   // asks for a check now; an update from that check doesn't ask again (3.12.1: that looped on errors)
  const r = await window.api.chatList().catch(() => ({ items: [], status: {} }));
  chatItems = r.items || [];
  paintChat(r.status || {});
  window.api.chatRead().catch(() => {});
}
function paintChat(st) {
  const body = $('ch-body'); if (!body) return;
  $('ch-sub').textContent = st.signedIn ? `Google Chat · ${st.account}` : 'Google Chat';
  const foot = $('ch-foot');
  if (!st.signedIn) {
    foot.classList.add('hidden');
    body.innerHTML = `<div class="ch-empty">${emptyArt('chat')}<h3>Chat with the team</h3><p class="muted">Sign in once with your own @ruhwellmed.com account. It's for chat only: the app can't read or send email with it, and your Emails screen stays the same.</p><button class="btn primary" id="ch-signin">Sign In to Team Chat</button></div>`;
    $('ch-signin').onclick = chatSignIn;
    return;
  }
  foot.classList.remove('hidden');
  $('ch-note').textContent = st.error ? st.error : '';
  if (!chatItems.length && !chatPending.length) { chatSeen = new Set(); body.innerHTML = `<div class="ch-empty">${emptyArt('chat')}<p class="muted">No messages yet. Say hello, or share an idea.</p></div>`; return; }
  const atEnd = body.scrollHeight - body.scrollTop - body.clientHeight < 80;
  // Only messages that weren't on screen before pop in; opening the chat shows everything still.
  const fresh = new Set(chatSeen ? chatItems.filter((m) => !m.mine && !chatSeen.has(m.id)).map((m) => m.id) : []); chatSeen = new Set(chatItems.map((m) => m.id));
  if (fresh.size && document.hasFocus()) chatSound('received');
  let lastDay = '', lastWho = '';
  body.innerHTML = chatItems.map((m) => {
    const d = new Date(m.at), day = d.toDateString() === new Date().toDateString() ? 'Today' : d.toLocaleDateString([], { weekday: 'short', month: 'short', day: 'numeric' });
    const sep = day !== lastDay ? `<div class="day-sep">${esc(day)}</div>` : '';
    const showWho = !m.mine && (sep || m.who !== lastWho); lastDay = day; lastWho = m.mine ? '' : m.who;
    return `${sep}<div class="bubble-row ${m.mine ? 'out' : 'in'}${fresh.has(m.id) ? ' ch-pop' : ''}">${showWho ? `<span class="meta-line ch-who">${esc(m.who)}</span>` : ''}<div class="bubble">${esc(m.text)}</div><span class="meta-line">${esc(fmtTime(d))}${m.edited ? ' · edited' : ''}${m.seen ? ' · Seen' : ''}</span></div>`;
  }).join('') + chatPending.map((p) => { const go = p.isNew; p.isNew = false;
    return `<div class="bubble-row out ${go ? 'ch-fly' : ''} ${p.failed ? 'ch-failed' : ''}"><div class="bubble">${esc(p.text)}</div><span class="meta-line">${p.failed ? `Not sent: ${esc(p.failed)} <button class="link-btn" data-again="${p.id}">Try Again</button> <button class="link-btn" data-drop="${p.id}">Remove</button>` : 'Sending…'}</span></div>`; }).join('');
  body.querySelectorAll('[data-again]').forEach((b) => (b.onclick = () => { const p = chatPending.find((x) => x.id === b.dataset.again); if (p) { p.failed = ''; paintChat(st); chatPost(p); } }));
  body.querySelectorAll('[data-drop]').forEach((b) => (b.onclick = () => { chatPending = chatPending.filter((x) => x.id !== b.dataset.drop); paintChat(st); }));
  if (chatPending.some((p) => !p.failed) || atEnd || !body.dataset.seen) { body.scrollTop = body.scrollHeight; body.dataset.seen = '1'; }
}
async function chatSignIn() {
  const st = await window.api.chatStatus();
  if (!st.hasKey) { toast('Load the Google key file first (Settings → Connections → Gmail).'); go('settings'); return; }
  toast('Opening Google sign-in in your browser…');
  const r = await window.api.chatSignIn();
  if (r && r.ok) { toast(r.warning ? `Signed in as ${r.account}. ${r.warning}` : `Team Chat connected (${r.account})`); if (view === 'chat') loadChat(); if (typeof paintChatSetting === 'function') paintChatSetting(); }
  else if (r && r.error && r.error !== 'cancelled') toast(r.error === 'wrong account' ? 'Please sign in with your @ruhwellmed.com account.' : `Couldn't sign in: ${r.error}`);
}
// The message leaves the box at once and flies into place; it says "Sending…" until Google has it. One that fails stays in
// the chat with Try Again (same message id, so it can never be posted twice).
function chatSend() {
  const box = $('ch-text'), text = box.value.trim(); if (!text) return;
  if (text.length > 4000) return toast('That message is too long (4,000 characters at most).');
  const p = { id: Date.now().toString(36) + Math.random().toString(36).slice(2, 8), text, isNew: true };
  chatPending.push(p); box.value = ''; box.focus(); chatSound('sent'); window.api.chatStatus().then(paintChat).catch(() => {}); chatPost(p);
}
function chatPost(p) {
  chatLine = chatLine.then(async () => {
    const r = await window.api.chatPost(p.text, p.id).catch((e) => ({ error: e.message }));
    if (r && r.ok) chatPending = chatPending.filter((x) => x !== p); else p.failed = (r && r.error) || 'something went wrong';
    if (view === 'chat') await loadChat(true);
  }).catch(() => {});
}
$('ch-send').onclick = chatSend;
$('ch-text').addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing && e.keyCode !== 229) { e.preventDefault(); chatSend(); } });
$('ch-refresh').onclick = () => { window.api.chatViewing(true); setTimeout(loadChat, 1500); };
window.api.onChat((d) => {
  navBadge('nb-chat', view === 'chat' ? 0 : (d && d.unread) || 0);
  const errNow = !!(d && d.error), changed = errNow !== !!window.__chatErr; window.__chatErr = errNow;
  if (view === 'chat' && d && (d.fresh || d.seen || changed)) loadChat(true);
});
// Leaving the screen: the main side goes back to checking once a minute.
document.addEventListener('click', (e) => { const n = e.target.closest('.nav[data-view]'); if (n && n.dataset.view !== 'chat') window.api.chatViewing(false); }, true);
window.addEventListener('blur', () => { if (view === 'chat') window.api.chatViewing(false); });
window.addEventListener('focus', () => { if (view === 'chat') window.api.chatViewing(true); });
setTimeout(() => window.api.chatStatus().then((st) => { if (st.signedIn) window.api.chatList().then((r) => { const me = (r.items || []); const unread = me.filter((m) => !m.mine && (!r.readAt || m.at > r.readAt)).length; navBadge('nb-chat', unread); }); }).catch(() => {}), 2500);

/* Settings → Connections → Team Chat */
async function paintChatSetting() {
  const st = await window.api.chatStatus().catch(() => ({}));
  const h = $('s-chat-health'), s = $('s-chat-state'), b = $('s-chat-connect'); if (!s) return;
  s.textContent = st.signedIn ? `Signed in as ${st.account}${st.error ? ` · ${st.error}` : ''}` : 'Not signed in';
  $('sx-chat').classList.toggle('hidden', !!st.signedIn);
  if (h) { h.className = 'health ' + (st.signedIn ? (st.error ? 'warn' : 'good') : 'idle'); h.textContent = st.signedIn ? (st.error ? 'Needs a look' : 'Working') : 'Not yet'; }
  b.classList.toggle('hidden', !!st.signedIn);
}
$('s-chat-connect').onclick = chatSignIn;
$('s-chat-out').onclick = async () => { await window.api.chatSignOut(); paintChatSetting(); if (view === 'chat') loadChat(); toast('Signed out of Team Chat'); };
$('s-chat-add').onclick = () => {
  openModal(`<h2>Add a Teammate</h2><label class="rp-l">Their @ruhwellmed.com address<input id="ch-add-email" placeholder="name@ruhwellmed.com" autocomplete="off"></label>
    <p class="muted small">They're added to the team chat. They install Ruhwell Front Desk and sign in to Team Chat with this account.</p>
    <div class="modal-actions"><button class="btn" id="ch-add-cancel">Cancel</button><button class="btn primary" id="ch-add-ok">Add</button></div>`);
  $('ch-add-cancel').onclick = closeModal;
  $('ch-add-ok').onclick = async () => { const r = await window.api.chatAddMember($('ch-add-email').value); if (r && r.ok) { closeModal(); toast('Added to Team Chat'); } else toast((r && r.error) || "Couldn't add them"); };
};
setTimeout(paintChatSetting, 1500);

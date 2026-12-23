/* Ruhwell Front Desk — Team Chat (3.12): a shared Google Chat space for everyone who has the app.
   Its own sign-in (Settings → Connections → Team Chat), separate from Email. Built only from shared components. */
let chatItems = [], chatSending = false;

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
    body.innerHTML = `<div class="ch-empty"><h3>Chat with the team</h3><p class="muted">Sign in once with your own @ruhwellmed.com account. It's for chat only: the app can't read or send email with it, and your Emails screen stays the same.</p><button class="btn primary" id="ch-signin">Sign In to Team Chat</button></div>`;
    $('ch-signin').onclick = chatSignIn;
    return;
  }
  foot.classList.remove('hidden');
  $('ch-note').textContent = st.error ? st.error : '';
  if (!chatItems.length) { body.innerHTML = `<div class="ch-empty"><p class="muted">No messages yet. Say hello, or share an idea.</p></div>`; return; }
  const atEnd = body.scrollHeight - body.scrollTop - body.clientHeight < 80;
  let lastDay = '', lastWho = '';
  body.innerHTML = chatItems.map((m) => {
    const d = new Date(m.at), day = d.toDateString() === new Date().toDateString() ? 'Today' : d.toLocaleDateString([], { weekday: 'short', month: 'short', day: 'numeric' });
    const sep = day !== lastDay ? `<div class="day-sep">${esc(day)}</div>` : '';
    const showWho = !m.mine && (sep || m.who !== lastWho); lastDay = day; lastWho = m.mine ? '' : m.who;
    return `${sep}<div class="bubble-row ${m.mine ? 'out' : 'in'}">${showWho ? `<span class="meta-line ch-who">${esc(m.who)}</span>` : ''}<div class="bubble">${esc(m.text)}</div><span class="meta-line">${esc(fmtTime(d))}${m.edited ? ' · edited' : ''}</span></div>`;
  }).join('');
  if (atEnd || !body.dataset.seen) { body.scrollTop = body.scrollHeight; body.dataset.seen = '1'; }
}
async function chatSignIn() {
  const st = await window.api.chatStatus();
  if (!st.hasKey) { toast('Load the Google key file first (Settings → Connections → Gmail).'); go('settings'); return; }
  toast('Opening Google sign-in in your browser…');
  const r = await window.api.chatSignIn();
  if (r && r.ok) { toast(r.warning ? `Signed in as ${r.account}. ${r.warning}` : `Team Chat connected (${r.account})`); if (view === 'chat') loadChat(); if (typeof paintChatSetting === 'function') paintChatSetting(); }
  else if (r && r.error && r.error !== 'cancelled') toast(r.error === 'wrong account' ? 'Please sign in with your @ruhwellmed.com account.' : `Couldn't sign in: ${r.error}`);
}
async function chatSend() {
  const box = $('ch-text'), text = box.value.trim(); if (!text || chatSending) return;
  chatSending = true; $('ch-send').disabled = true;
  const id = Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
  const r = await window.api.chatPost(text, id).catch((e) => ({ error: e.message }));
  chatSending = false; $('ch-send').disabled = false;
  if (r && r.ok) { if (box.value.trim() === text) box.value = ''; loadChat(); }
  else toast(`Not sent: ${(r && r.error) || 'try again'}. Your message is still in the box.`);
}
$('ch-send').onclick = chatSend;
$('ch-text').addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing && e.keyCode !== 229) { e.preventDefault(); chatSend(); } });
$('ch-refresh').onclick = () => { window.api.chatViewing(true); setTimeout(loadChat, 1500); };
window.api.onChat((d) => {
  navBadge('nb-chat', view === 'chat' ? 0 : (d && d.unread) || 0);
  const errNow = !!(d && d.error), changed = errNow !== !!window.__chatErr; window.__chatErr = errNow;
  if (view === 'chat' && d && (d.fresh || changed)) loadChat(true);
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

module.exports = (ipc) => {
  const ago = (m) => new Date(Date.now() - m * 60000).toISOString();
  const swap = (ch, fn) => { ipc.removeHandler(ch); ipc.handle(ch, fn); };
  const conv = [{ id: 'c1', title: 'Nolan, Casey', unread: true, needsReply: true, at: ago(95), excerpt: 'Can I get my refill sent to the new pharmacy?' }, { id: 'c2', title: 'Brooks, Riley', unread: false, needsReply: false, at: ago(2000), excerpt: 'Thank you!' }];
  const msgs = [{ id: 'm1', mine: false, text: 'Hi, can I get my refill sent to the new pharmacy on Main St?', at: ago(95) }];
  swap('portal:list', () => ({ at: ago(2), conversations: conv }));
  swap('portal:thread', () => ({ messages: msgs }));
  swap('portal:send', (_e, id, text) => { msgs.push({ id: 'm' + (msgs.length + 1), mine: true, text, at: new Date().toISOString() }); return { ok: true, messages: msgs }; });
};

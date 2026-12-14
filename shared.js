// Small helpers used across the back end (one copy each).
const VS = require('./renderer/js/visit-status');
const ymd = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const d10 = (x) => String(x || '').replace(/\D/g, '').slice(-10);   // last 10 digits (may be shorter)
const phone10 = (x) => { const s = String(x || '').replace(/\D/g, ''); return s.length >= 10 ? s.slice(-10) : ''; };   // a full US number or ''
// A reply that means "stop texting me" (one definition, used by the reply processor and the last check before a send).
const STOP_RE = /^\s*(stop|stopall|unsubscribe|cancel|end|quit|revoke|optout|opt out)\s*[.!]*\s*$/i;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
module.exports = { ymd, d10, phone10, sleep, STOP_RE, ...VS };

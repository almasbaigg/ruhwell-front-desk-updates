let emSnoozed = {};
/* Emails: the practice Gmail (read, reply, write), the email composer (formatting, templates, attachments,
   preview, signature), "Send Later" + quiet hours for texts and emails, and the Scheduled list.
   Patients always get email from hello@ruhwellmed.com. */
// When an email was opened here (Gmail doesn't keep that), so "Read 9:42 PM" works like texts and faxes.
const emReadAt = (() => { try { return JSON.parse(localStorage.getItem('rfd-em-read') || '{}'); } catch { return {}; } })();
const saveReadAt = () => { try { const k = Object.keys(emReadAt); if (k.length > 2000) k.slice(0, k.length - 2000).forEach((x) => delete emReadAt[x]); localStorage.setItem('rfd-em-read', JSON.stringify(emReadAt)); } catch {} };
// Gmail previews come with HTML codes (&#39; &amp;): show them as the characters they stand for.
const decodeEnt = (t) => { const d = document.createElement('textarea'); d.innerHTML = String(t || ''); return d.value; };
const initialsOf = (n) => String(n || '?').replace(/[^\p{L}\s@.]/gu, '').split(/[\s@.]+/).filter(Boolean).slice(0, 2).map((x) => x[0].toUpperCase()).join('') || '?';
// A patient for an address only when exactly one patient has it (families can share an address).
const onlyPatient = (addr) => { const a = String(addr || '').trim().toLowerCase(); const m = a ? patientEmails().filter((p) => p.email.toLowerCase() === a) : []; return m.length === 1 ? m[0] : null; };
const ours = (e) => /@ruhwellmed\.com$/i.test(String(e || ''));
let emFolder = fixFilter(recall('em-folder', 'needs'), ['needs', 'all', 'sent', 'spam']), emData = { items: [], next: '' }, emOpen = null, emSeq = 0, emOpenSeq = 0, emTemplates = null;

/* ---------- Small helpers ---------- */
const fmtWhen = (d) => { const x = new Date(d), t = new Date(), tm = new Date(); tm.setDate(t.getDate() + 1);
  const day = x.toDateString() === t.toDateString() ? 'today' : x.toDateString() === tm.toDateString() ? 'tomorrow' : x.toLocaleDateString([], { weekday: 'short', month: 'short', day: 'numeric' });
  return `${day} at ${fmtTime(x)}`; };
const fmtSize = (n) => (n > 1048576 ? `${(n / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`);
// Only simple formatting survives: no scripts, no styles from other sites, no event handlers.
function cleanHtml(html) {
  const t = document.createElement('template'); t.innerHTML = String(html || '');
  t.content.querySelectorAll('script,style,iframe,object,embed,link,meta,form,input,button,textarea,select').forEach((n) => n.remove());
  t.content.querySelectorAll('*').forEach((el) => {
    for (const a of [...el.attributes]) {
      const n = a.name.toLowerCase();
      if (n.startsWith('on') || !['href', 'style', 'color', 'target', 'data-sig', 'colspan', 'rowspan'].includes(n) || (/span$/.test(n) && !/^[1-9]\d?$/.test(a.value.trim()))) el.removeAttribute(a.name);
      else if (n === 'href' && !/^(https?:|mailto:|tel:)/i.test(a.value.trim())) el.removeAttribute(a.name);
      else if (n === 'style') el.setAttribute('style', a.value.split(';').filter((r) => /^\s*(color|font-weight|font-style|text-decoration|background-color)\s*:/i.test(r) && !/url\(|expression/i.test(r)).join(';'));
    }
    if (el.tagName === 'A') el.setAttribute('target', '_blank');
  });
  return t.innerHTML;
}
// A received email as plain, readable text. Newsletter-style emails are built from nested tables with fixed widths and
// colours; without their layout those fall apart into loose boxes. So: no colours or boxes of their own, no empty
// spacers, layout tables become one column. A real table (rows with two or more filled cells) stays a table.
function mailView(raw) {
  const t = document.createElement('template'); t.innerHTML = String(raw || '');
  // Hidden preview lines ("Having trouble viewing…"): hidden in Gmail too. cleanHtml drops the style that hides them.
  t.content.querySelectorAll('[style*="display" i]').forEach((n) => { if (/display\s*:\s*none/i.test(n.getAttribute('style'))) n.remove(); });
  t.innerHTML = cleanHtml(t.innerHTML); const root = t.content;
  const filled = (n) => /[^\s\u00a0\u200b-\u200f\u034f\u00ad\ufeff]/.test(n.textContent || '');
  root.querySelectorAll('img, svg, center:empty, hr + hr').forEach((n) => n.remove());   // pictures never load here
  root.querySelectorAll('[style], font[color]').forEach((n) => { n.removeAttribute('color'); const keep = (n.getAttribute('style') || '').split(';').filter((x) => /^\s*(font-weight|font-style|text-decoration)\s*:/i.test(x)).join(';'); if (keep) n.setAttribute('style', keep); else n.removeAttribute('style'); });
  // A real table is found first, before anything empty goes: an empty cell keeps its place, or "Booked" would slide under
  // another heading. Real: no table inside it, and at least two rows with two or more filled cells.
  root.querySelectorAll('table').forEach((tb) => { if (!tb.querySelector('table') && [...tb.rows].filter((x) => [...x.cells].filter(filled).length > 1).length > 1) tb.setAttribute('data-real', '1'); });
  [...root.querySelectorAll('table, tbody, thead, tr, td, th, div, p, span, a, ul, li, h1, h2, h3, h4')].reverse().forEach((n) => { if (n.closest('[data-real]') && /^(TD|TH|TBODY|THEAD|TABLE)$/.test(n.tagName)) return; if (!filled(n) && !n.querySelector('hr') && !(/^(P|DIV)$/.test(n.tagName) && n.querySelector('br'))) n.remove(); });
  [...root.querySelectorAll('table')].reverse().forEach((tb) => {
    if (tb.hasAttribute('data-real')) return;
    const rows = [...tb.rows], box = document.createElement('div');
    for (const row of rows) { const cells = [...row.cells].filter(filled); if (!cells.length) continue; const line = document.createElement('div'); line.setAttribute('data-row', '1'); for (const c of cells) { const d = document.createElement('div'); d.append(...c.childNodes); line.append(d); } box.append(line); }
    tb.replaceWith(box);
  });
  root.querySelectorAll('center').forEach((n) => { const d = document.createElement('div'); d.append(...n.childNodes); n.replaceWith(d); });
  // No more than one blank line in a row.
  root.querySelectorAll('br').forEach((b) => { let p = b.previousSibling, n = 0; while (p && (p.nodeName === 'BR' || (p.nodeType === 3 && !filled(p)))) { if (p.nodeName === 'BR') n++; p = p.previousSibling; } if (n >= 2) b.remove(); });
  return t.innerHTML;
}
const fillEmail = (html, who) => String(html || '').replace(/\{first\}/g, esc(who.first || '')).replace(/\{name\}/g, esc(`${who.first || ''} ${who.last || ''}`.trim())).replace(/Hello\s*,/, 'Hello,');
const patientEmails = () => patients.filter((p) => p.email || p.emailTyped).map((p) => ({ key: p.key, first: p.first, last: p.last, phone: p.phone, email: (p.emailTyped || p.email || '').trim() }));
// Email text that's too light to read on white (pale teal/green/grey) is darkened, keeping its hue; bright blue
// links become teal. The email's layout is untouched.
function readable(html) {
  const lum = (h) => { h = h.replace('#', ''); if (h.length === 3) h = h.split('').map((x) => x + x).join(''); const [r, g, b] = [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4)); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
  const darken = (h) => { h = h.replace('#', ''); if (h.length === 3) h = h.split('').map((x) => x + x).join(''); const mix = (i) => Math.round(parseInt(h.slice(i, i + 2), 16) * 0.45 + [16, 43, 42][i / 2] * 0.55).toString(16).padStart(2, '0'); return '#' + mix(0) + mix(2) + mix(4); };
  return String(html || '')
    .replace(/(color\s*:\s*)(#[0-9a-f]{6}|#[0-9a-f]{3})\b/gi, (m, p, c) => (lum(c) > 0.3 && lum(c) < 0.9 ? p + darken(c) : m))
    .replace(/(color\s*:\s*)(#1155cc|#0000ee|#0563c1|blue)\b/gi, '$1#005758');
}

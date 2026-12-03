// Safe cleanup: a declaration is dropped only when a LATER rule with the exact same selector, in the same
// @media/@container context, sets the exact same property with equal or stronger importance — that later
// declaration always wins, so the earlier one never shows. Then empty rules and duplicate declarations go.
const postcss = require('postcss'), fs = require('fs');
const [,, inp, outp] = process.argv;
const root = postcss.parse(fs.readFileSync(inp, 'utf8'));
const ctx = (n) => { const a = []; let p = n.parent; while (p && p.type !== 'root') { if (p.type === 'atrule') a.unshift('@' + p.name + ' ' + p.params.replace(/\s+/g, ' ')); p = p.parent; } return a.join(' | '); };
const norm = (s) => s.split(',').map((x) => x.trim().replace(/\s+/g, ' ')).join(', ');
const rules = []; root.walkRules((r) => { if (r.parent.type === 'atrule' && /keyframes/.test(r.parent.name)) return; rules.push(r); });
const later = new Map(); let removed = 0;
// walk from the end: remember (ctx|selector|prop) -> strongest importance seen later
for (let i = rules.length - 1; i >= 0; i--) {
  const r = rules[i], key0 = ctx(r) + '||' + norm(r.selector);
  const decls = r.nodes.filter((n) => n.type === 'decl');
  // within one rule, a later duplicate property also wins
  for (let j = decls.length - 1; j >= 0; j--) {
    const d = decls[j], k = key0 + '||' + d.prop.toLowerCase();
    const seen = later.get(k);
    if (seen !== undefined && (seen || !d.important)) { d.remove(); removed++; continue; }
    later.set(k, (seen || false) || d.important);
  }
}
let empty = 0; root.walkRules((r) => { if (!r.nodes.length) { r.remove(); empty++; } });
root.walkAtRules((a) => { if (a.nodes && !a.nodes.length) { a.remove(); empty++; } });
fs.writeFileSync(outp, root.toString().replace(/\n{3,}/g, '\n\n'));
console.log(JSON.stringify({ removed, emptyRulesRemoved: empty }));

const postcss = require('postcss'), fs = require('fs'), path = require('path');
const APP = process.argv[2], css = fs.readFileSync(process.argv[3], 'utf8');   // usage: node dead.js <app> <in.css> [out.css]
const code = [APP + '/renderer/index.html', APP + '/renderer/capture.html', ...fs.readdirSync(APP).filter((f) => f.endsWith('.js')).map((f) => APP + '/' + f), ...fs.readdirSync(APP + '/renderer/js', { recursive: true }).filter((f) => String(f).endsWith('.js')).map((f) => APP + '/renderer/js/' + f)].map((f) => fs.readFileSync(f, 'utf8')).join('\n');
const alive = (tok) => {
  if (code.includes(tok)) return true;
  // dynamic names like `u-${x}` / 'c-' + x: a prefix ending in '-' that is followed by an interpolation
  const parts = tok.split('-'); for (let i = parts.length - 1; i > 0; i--) { const pre = parts.slice(0, i).join('-') + '-'; if (code.includes(pre + '${') || code.includes(`'${pre}' +`) || code.includes(`"${pre}" +`) || code.includes(`'${pre}'+`)) return true; }
  return false;
};
const root = postcss.parse(css); const dead = new Set(), report = [];
root.walkRules((r) => {
  if (r.parent.type === 'atrule' && /keyframes/.test(r.parent.name)) return;
  const sels = r.selectors; const keep = sels.filter((s) => { const toks = (s.match(/[.#][A-Za-z_][\w-]*/g) || []).map((t) => t.slice(1)); return toks.every(alive); });
  if (keep.length === sels.length) return;
  report.push(sels.filter((s) => !keep.includes(s)).join(', '));
  if (!keep.length) r.remove(); else r.selectors = keep;
});
root.walkAtRules((a) => { if (a.nodes && !a.nodes.length) a.remove(); });
if (process.argv[4]) fs.writeFileSync(process.argv[4], root.toString().replace(/\n{3,}/g, '\n\n'));
console.log(report.length + ' selectors removed'); console.log(report.slice(0, 400).join('\n'));

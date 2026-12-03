// Replace every rule that styles one component's box with a single block (args: css, regex of box selectors, block file).
const postcss = require('postcss'), fs = require('fs');
const [,, file, reSrc, blockFile] = process.argv; const re = new RegExp(reSrc);
const root = postcss.parse(fs.readFileSync(file, 'utf8')); let dropped = 0;
root.walkRules((r) => {
  if (r.parent.type === 'atrule' && /keyframes/.test(r.parent.name)) return;
  if (r.parent.type === 'atrule' && /prefers-reduced-motion/.test(r.parent.params)) return;
  const keep = r.selectors.filter((s) => !re.test(s.trim())); if (keep.length === r.selectors.length) return;
  dropped += r.selectors.length - keep.length; if (!keep.length) r.remove(); else r.selectors = keep;
});
root.walkAtRules((a) => { if (a.nodes && !a.nodes.length) a.remove(); });
fs.writeFileSync(file, root.toString().replace(/\n{3,}/g, '\n\n') + '\n' + fs.readFileSync(blockFile, 'utf8'));
console.log('selectors dropped', dropped);

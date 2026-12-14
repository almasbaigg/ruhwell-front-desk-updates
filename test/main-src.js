// main.js plus the parts moved out of it (main/*.js), as one text, for tests that check the source.
const fs = require('fs'), path = require('path'), APP = path.join(__dirname, '..');
module.exports = () => { const dir = path.join(APP, 'main'), parts = fs.existsSync(dir) ? fs.readdirSync(dir).filter((f) => f.endsWith('.js')).sort() : [];
  return [fs.readFileSync(path.join(APP, 'main.js'), 'utf8'), ...parts.map((f) => fs.readFileSync(path.join(dir, f), 'utf8'))].join('\n'); };

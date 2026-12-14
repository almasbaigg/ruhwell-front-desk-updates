// The RxNT reader's source as one text (rxnt-reader.js plus the parts split into rxnt/ in 3.9.9), for source checks.
const fs = require('fs'), path = require('path');
module.exports = () => [path.join(__dirname, '..', 'rxnt-reader.js'), ...fs.readdirSync(path.join(__dirname, '..', 'rxnt')).sort().map((f) => path.join(__dirname, '..', 'rxnt', f))].map((f) => fs.readFileSync(f, 'utf8')).join('\n');

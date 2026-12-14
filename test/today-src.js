// The Today screen's three files, as one text, for tests that check the source.
const fs = require('fs'), path = require('path'), D = path.join(__dirname, '..', 'renderer', 'js');
module.exports = () => ['today-data.js', 'today-lanes.js', 'today.js'].map((f) => fs.readFileSync(path.join(D, f), 'utf8')).join('\n');

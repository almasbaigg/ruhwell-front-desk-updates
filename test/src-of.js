// Screens split over several files (3.14.3), read back as one text for tests that check the source, in the order they load.
const fs = require('fs'), path = require('path'), J = path.join(__dirname, '..', 'renderer', 'js');
const PARTS = { 'renderer/js/faxes.js': ['faxes/list', 'faxes/preview', 'faxes/filing', 'faxes/print', 'faxes/open'], 'renderer/js/emails.js': ['emails/text', 'emails/schedule', 'emails/compose', 'emails/read-style', 'emails/view'], 'renderer/js/shell.js': ['shell', 'clock'] };
module.exports = (f) => PARTS[f].map((p) => fs.readFileSync(path.join(J, p + '.js'), 'utf8')).join('\n').replace(/\r\n/g, '\n');
module.exports.PARTS = PARTS;
// Every screen file, with its folder: ['today.js', 'faxes/list.js', …].
module.exports.allJs = () => fs.readdirSync(J, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? fs.readdirSync(path.join(J, e.name)).map((f) => `${e.name}/${f}`) : [e.name])).filter((f) => f.endsWith('.js')).sort();

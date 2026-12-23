// 3.10 features: Done & Next, follow-up from the reply box, time before the next visit, drafts per conversation.
const assert = require('assert'), fs = require('fs'), path = require('path');
const R = (f) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');
const tx = R('renderer/js/texts.js'), lanes = R('renderer/js/today-lanes.js');
assert.ok(/id="tx-done-next"/.test(tx) && /function nextNeeding\(phone\)/.test(tx) && /window\.api\.undoDone\('t:' \+ phone\)/.test(tx), 'Done & Next with Undo');
assert.ok(!/tx-done-next[\s\S]{0,400}confirmAndSend/.test(tx.slice(tx.indexOf("$('tx-done-next').onclick"), tx.indexOf("$('tx-done-next').onclick") + 400)), 'Done & Next never sends');
assert.ok(/id="tx-fu"/.test(tx) && /item\.follow = 't'/.test(tx) && /items\[0\]\.follow \|\| ''\) === v \? ' selected'/.test(R('renderer/js/send.js')), 'follow-up from the reply box');
assert.ok(/quick one\$\{fitN > 1 \? 's' : ''\} fit/.test(lanes) && /gap >= 3 && gap <= 60/.test(lanes), 'fits before the next visit');   // 3.12.1: n → fitN
assert.ok(/const txDrafts = \{\}/.test(tx) && /delete txDrafts\[phone\]/.test(tx), 'drafts kept until sent');
console.log('v3100 OK');

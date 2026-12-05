const { app, BrowserWindow } = require('electron');
const fs = require('fs');
app.setPath('userData', '/tmp/harness/ud');
const logs = [];
app.on('web-contents-created', (_e, wc) => wc.on('console-message', (_ev, level, msg, line, src) => { if (level >= 3) logs.push(`${msg} (${String(src).split('/').pop()}:${line})`); }));
{ const st = require(process.env.APP + '/store'); st.raw.writeSecure('google-key.bin', { clientId: 'x.apps.googleusercontent.com', secret: 's' }); st.raw.writeSecure('google-token.bin', { refresh: 'r' }); }
require('/tmp/harness/fixtures.js')(process.env.APP);
require(process.env.APP + '/main.js');
setTimeout(() => require('/tmp/harness/mock-all.js')(require('electron').ipcMain), 300);
const OUT = process.env.OUT; fs.mkdirSync(OUT, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
setTimeout(async () => {
  const w = BrowserWindow.getAllWindows().find((x) => /index\.html/.test(x.webContents.getURL()));
  const js = (c) => w.webContents.executeJavaScript(c).catch((e) => 'ERR ' + e);
  const shot = async (name) => { await sleep(900); fs.writeFileSync(`${OUT}/${name}.png`, (await w.webContents.capturePage()).toPNG()); };
  const move = (x, y) => w.webContents.sendInputEvent({ type: 'mouseMove', x, y });
  for (const [W, H] of [[1300, 820], [1800, 1125]]) for (const mac of [0, 1]) {
    w.setSize(W, H); await js(`document.body.classList.toggle('mac', ${!!mac}); screen('shell'); 'ok'`);
    const tag = `${W}${mac ? 'm' : 'w'}`;
    // hold still everything that moves with the clock, so the clock area can be compared too
    await js(`if(!document.getElementById('snapcss')){const s=document.createElement('style');s.id='snapcss';s.textContent='#dl-h,#dl-m,#dl-s,.dc-zone b,#clock-date,.pt-now,.pt-now *{visibility:hidden!important} *{animation-play-state:paused!important;caret-color:transparent!important}';document.head.appendChild(s)} 'ok'`);
    for (const v of ['today', 'calls', 'texts', 'portal', 'faxes', 'emails', 'rx', 'visits', 'patients', 'history', 'settings']) { await js(`go('${v}')`); move(5, H - 5); await shot(`${tag}-${v}`); }
    await js(`go('today')`); await sleep(800);
    // hover a lane card, open the Later menu, run a timer, open the Later window, open the jobs pane
    const r = await js(`(()=>{const e=document.querySelector('#today-lanes .ln-item');if(!e)return null;const b=e.getBoundingClientRect();return [b.left+b.width/2,b.top+b.height/2]})()`);
    if (r) { move(r[0], r[1]); await shot(`${tag}-hover`); move(5, H - 5); }
    await js(`document.querySelector('#today-next .later')?.click()`); await shot(`${tag}-latermenu`); await js(`hidePopover()`);
    await js(`tmLast={running:true,paused:false,left:6*60000,total:15*60000}; wedgeAnim=0; paintZones(); paintDialTimer();`); await shot(`${tag}-timer`);
    await js(`tmLast={running:false}; wedgeFrac=0; paintZones(); paintDialTimer(); document.getElementById('dl-wedge').setAttribute('d','')`);
    await js(`go('calls'); setTimeout(()=>document.querySelector('#ca-filter [data-f=later]').click(),500)`); await sleep(600); await shot(`${tag}-laterpop`);
    await js(`hideLater(); go('today'); toggleJobs()`); await shot(`${tag}-jobs`); await js(`document.getElementById('jobs-pane')?.remove()`);
  }
  fs.writeFileSync(`${OUT}/_errors.txt`, logs.join('\n'));
  app.exit(0);
}, 9000);

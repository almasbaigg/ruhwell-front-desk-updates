const { app, BrowserWindow } = require('electron'); const fs = require('fs');
app.setPath('userData', '/tmp/harness/ud');
{ const st = require(process.env.APP + '/store'); st.raw.writeSecure('google-key.bin', { clientId: 'x.apps.googleusercontent.com', secret: 's' }); st.raw.writeSecure('google-token.bin', { refresh: 'r' }); }
require('/tmp/harness/fixtures.js')(process.env.APP); require(process.env.APP + '/main.js');
setTimeout(() => require('/tmp/harness/mock-all.js')(require('electron').ipcMain), 300);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const PROPS = ['stroke','stroke-width','stroke-linecap','stroke-linejoin','paint-order','r','text-anchor','letter-spacing','width','height','padding','margin','border','border-radius','background-color','background-image','box-shadow','transform','transition','display','gap','align-items','justify-content','cursor','opacity','font','line-height','color','white-space','overflow','text-overflow','position','top','right','max-width','min-width','flex','fill','animation-name','pointer-events','z-index','visibility'];
setTimeout(async () => { try {
  const w = BrowserWindow.getAllWindows().find((x) => /index\.html/.test(x.webContents.getURL())); w.setSize(1440, 900);
  const js = (c) => w.webContents.executeJavaScript(c);
  await js(`screen('shell'); go('${process.env.VIEW || 'today'}')`); await sleep(2500);
  const SELS = process.env.SELS.split('|'), STATES = JSON.parse(process.env.STATES), res = {};
  for (const [name, setup] of STATES) {
    await js(setup); await sleep(700);
    res[name] = await js(`((S,P)=>{const o={};for(const s of S){const e=document.querySelector(s);if(!e){o[s]=null;continue}const c=getComputedStyle(e);o[s]=Object.fromEntries(P.map(p=>[p,c.getPropertyValue(p)]))}return o})(${JSON.stringify(SELS)},${JSON.stringify(PROPS)})`);
  }
  fs.writeFileSync(process.env.OUT, JSON.stringify(res, null, 1)); app.exit(0);
} catch (e) { console.log('CSERR', e.message); app.exit(1); } }, 9000);

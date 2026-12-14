// Computed-style dump of every element in the shown view (+ sidebar, header pill), for before/after compares.
const { app, BrowserWindow } = require('electron'); const fs = require('fs');
app.setPath('userData', '/tmp/harness/ud');
{ const st = require(process.env.APP + '/store'); st.raw.writeSecure('google-key.bin', { clientId: 'x.apps.googleusercontent.com', secret: 's' }); st.raw.writeSecure('google-token.bin', { refresh: 'r' }); }
require('/tmp/harness/fixtures.js')(process.env.APP); require(process.env.APP + '/main.js');
setTimeout(() => require('/tmp/harness/mock-all.js')(require('electron').ipcMain), 300);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
setTimeout(async () => { try {
  const w = BrowserWindow.getAllWindows().find((x) => /index\.html/.test(x.webContents.getURL())); w.setSize(+process.env.W || 1440, +process.env.H || 900);
  const js = (c) => w.webContents.executeJavaScript(c);
  if (process.env.MAC) await js('document.body.classList.add("mac")');
  await js(`(function(){const s=document.createElement('style');s.textContent='*,*::before,*::after{animation-play-state:paused!important;caret-color:transparent!important}';document.head.appendChild(s);})()`);
  const out = {};
  for (const v of process.env.VIEWS.split(',')) {
    const [view, act] = v.split(':');
    await js(`screen('shell'); go('${view}')`); await sleep(2600);
    if (act) { await js(process.env['ACT_' + act]).catch(() => {}); await sleep(1400); }
    out[v] = JSON.parse(await js(`(function(){
      const SKIP=${process.env.MOTIONONLY ? "/^(?!transition|animation|transform-origin)/" : "/^(transition|animation|caret|-webkit-locale)/"};
      const pth=(e)=>{const a=[];while(e&&e!==document.body){let s=e.tagName.toLowerCase()+(e.id?'#'+e.id:'');const p=e.parentElement;if(p)s+=':'+[...p.children].indexOf(e);a.unshift(s);e=p;}return a.join('>')};
      const roots=[document.querySelector('.view:not(.hidden)'),document.querySelector('.sidebar'),document.getElementById('popover'),document.getElementById('overlay'),].filter(Boolean);
      const res={};
      for(const r of roots) for(const e of [r,...r.querySelectorAll('*')]){ if(e.closest('.dial,.dl-hands,svg.dial')) continue; for(const pe of ['', '::before','::after']){const cs=getComputedStyle(e,pe||null); if(pe&&cs.content==='none')continue; const o=[]; for(let i=0;i<cs.length;i++){const k=cs[i]; if(SKIP.test(k))continue; o.push(k+'='+cs.getPropertyValue(k));} res[pth(e)+pe]=o.join(';');}}
      return JSON.stringify(res);})()`));
  }
  fs.writeFileSync(process.env.OUT, JSON.stringify(out));
  console.log('dumped', Object.keys(out).map((k) => k + ':' + Object.keys(out[k]).length).join(' '));
} catch (e) { console.log('ERR', e); } app.exit(0); }, 9000);

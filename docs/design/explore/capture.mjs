// Run with Node 22+ and a local Chromium executable in CHROME, or Chrome on Windows.
import { spawn } from 'node:child_process';
import { mkdtemp, mkdir, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
const dir = fileURLToPath(new URL('.',import.meta.url));
const profile = await mkdtemp(join(tmpdir(),'voltflow-preview-'));
const chrome = spawn(process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe', ['--headless=new','--no-sandbox','--disable-gpu','--disable-background-networking','--no-first-run','--remote-debugging-pipe','--user-data-dir='+profile,'about:blank'], {windowsHide:true,stdio:['ignore','ignore','ignore','pipe','pipe']});
const delay = ms => new Promise(resolve=>setTimeout(resolve,ms));
try {
  let id=0, sessionId, buffer='';
  const pending=new Map(), remote=[];
  chrome.stdio[4].setEncoding('utf8');
  chrome.stdio[4].on('data',chunk=>{
    buffer+=chunk;
    let end;
    while((end=buffer.indexOf('\0'))>=0){
      const m=JSON.parse(buffer.slice(0,end)); buffer=buffer.slice(end+1);
      if(m.method==='Network.requestWillBeSent' && /^https?:/.test(m.params.request.url)) remote.push(m.params.request.url);
      if(pending.has(m.id)){const {resolve,reject}=pending.get(m.id);pending.delete(m.id);m.error?reject(Error(m.error.message)):resolve(m.result)}
    }
  });
  function send(method,params={}){return new Promise((resolve,reject)=>{pending.set(++id,{resolve,reject});chrome.stdio[3].write(JSON.stringify({id,method,params,sessionId})+'\0')})}
  const {targetId}=await send('Target.createTarget',{url:'about:blank'});
  sessionId=(await send('Target.attachToTarget',{targetId,flatten:true})).sessionId;
  async function evaluate(expression){const r=await send('Runtime.evaluate',{expression,returnByValue:true,awaitPromise:true});if(r.exceptionDetails)throw Error(r.exceptionDetails.text);return r.result.value}
  await send('Network.enable');
  const out=join(dir,'screenshots');await mkdir(out,{recursive:true});
  for(const d of ['frosted-light','dark-glass-console','soft-solid']){
    const first=d==='dark-glass-console'?'dark':'light';
    for(const width of [1440,390]){
      await send('Emulation.setDeviceMetricsOverride',{width,height:width===390?844:960,deviceScaleFactor:1,mobile:false});
      for(const [page,theme,noBlur] of [['index','light'],['index','dark'],['offline',first],['login',first],['devices',first],...(width===1440?[['index',first,true]]:[])]){
        const url=pathToFileURL(join(dir,d,page+'.html'));url.search='theme='+theme+(noBlur?'&no-blur=1':'');
        await send('Page.navigate',{url:url.href});
        for(let i=0;i<100;i++){if(await evaluate('location.href==='+JSON.stringify(url.href)+' && document.readyState==="complete"'))break;await delay(30)}
        await evaluate('document.fonts.ready.then(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))))');
        const state=await evaluate(`({
          theme:document.documentElement.classList.contains('dark')?'dark':'light',
          wide:document.documentElement.scrollWidth,
          height:document.documentElement.scrollHeight,
          layers:[...document.querySelectorAll('.glass')].filter(e=>e.getClientRects().length&&getComputedStyle(e).backdropFilter!=='none').length,
          fonts:document.fonts.check('14px Inter')&&document.fonts.check('600 20px Display')
        })`);
        if(state.theme!==theme||state.wide>width||state.layers>(noBlur?0:3)||!state.fonts||remote.length)throw Error(d+' '+page+' '+width+' '+JSON.stringify(state));
        const {data}=await send('Page.captureScreenshot',{format:'png',captureBeyondViewport:true,clip:{x:0,y:0,width,height:state.height,scale:1}});
        await writeFile(join(out,[d,page,theme,width,noBlur?'no-blur':''].filter(Boolean).join('-')+'.png'),Buffer.from(data,'base64'));
        if(page==='index'){if(!await evaluate("document.querySelector('#relay').click(); document.querySelector('.report').textContent.trim()==='On' && document.querySelector('#notice').textContent.includes('pending')"))throw Error('Relay preview');}
        if(page==='index' && width===1440 && !noBlur){
          for(const [name,value] of [['prefers-reduced-transparency','reduce'],['forced-colors','active']]){
            await send('Emulation.setEmulatedMedia',{features:[{name,value}]});
            const solid=await evaluate("matchMedia('("+name+": "+value+")').matches && [...document.querySelectorAll('.glass')].every(e=>getComputedStyle(e).backdropFilter==='none' && !getComputedStyle(e).backgroundColor.startsWith('rgba'))");
            if(!solid)throw Error('Solid media fallback: '+d+' '+theme+' '+name);
          }
          await send('Emulation.setEmulatedMedia',{features:[]});
        }
        if(page==='offline'&&!await evaluate("document.querySelector('#relay').disabled"))throw Error('Offline relay');
        if(page==='index'&&width===390){if(!await evaluate("document.querySelector('[data-theme='+ (document.documentElement.classList.contains('dark')?'light':'dark') +']').click(); document.documentElement.classList.contains('dark')==="+String(theme==='light')))throw Error('Theme switch')}
      }
    }
    console.log(d+' · 11 captures verified');
  }

} finally {chrome.kill()}

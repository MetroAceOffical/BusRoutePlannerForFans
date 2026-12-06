import test from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {existsSync} from 'node:fs';
import {readFile,mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join,dirname,resolve,basename,extname} from 'node:path';
const browser=[process.env.CHROMIUM_PATH,process.env['ProgramFiles(x86)']&&join(process.env['ProgramFiles(x86)'],'Microsoft/Edge/Application/msedge.exe'),'/usr/bin/chromium','/usr/bin/google-chrome'].find(p=>p&&existsSync(p));
const base=new URL('../tools/amap-check/',import.meta.url);
for(const [name,script] of [
 ['map toolbar works at mobile and desktop widths, including fullscreen','map-toolbar.browser.js'],
 ['real page traverses station bubble, lookup, transfer, answer, undo and finish in a browser','explore-workflow.browser.js'],
 ['changing direction uses the matching physical platform and verifies its walk before recording','explore-direction.browser.js'],
 ['cross-city search, partial station details and portable history work together','explore-tools.browser.js'],
 ['resume, edit and reuse a saved journey after reopening the page','explore-resume.browser.js']
])test(name,{skip:!browser},async t=>{
 const runner=await readFile(new URL(script,import.meta.url),'utf8');
 const server=createServer(async(req,res)=>{try{
  const file=new URL(req.url,'http://localhost').pathname.slice(1)||'index.html';
  if(!/^[\w./-]+$/.test(file)||file.includes('..'))throw Error();
  let data=await readFile(new URL(file,base));if(file==='index.html'&&!req.url.includes('fresh-history-window'))data=data.toString().replace('</body>',()=>'<output id="verdict">PENDING</output><script type="module">'+runner+'</script></body>');
  res.writeHead(200,{'Content-Type':({'.mjs':'text/javascript','.js':'text/javascript','.css':'text/css','.html':'text/html; charset=utf-8','.jpg':'image/jpeg'})[extname(file)]||'application/octet-stream'});res.end(data);
 }catch{res.writeHead(404);res.end()}});
 await new Promise(ok=>server.listen(0,'127.0.0.1',ok));t.after(()=>server.close());
 const temp=resolve(tmpdir()),profile=await mkdtemp(join(temp,'metroace-journey-test-'));
 t.after(async()=>{assert.equal(dirname(resolve(profile)),temp);assert.ok(basename(profile).startsWith('metroace-journey-test-'));await rm(profile,{recursive:true,force:true,maxRetries:5,retryDelay:150})});
 const {stdout,stderr}=await promisify(execFile)(browser,['--headless','--disable-gpu','--disable-extensions','--no-first-run','--disable-background-networking','--disable-sync','--virtual-time-budget=10000','--window-size=1280,900','--dump-dom','--user-data-dir='+profile,'http://127.0.0.1:'+server.address().port+'/'],{windowsHide:true,timeout:35000,maxBuffer:4000000});
 assert.equal(stdout.match(/<output id="verdict">([^<]*)<\/output>/)?.[1],'PASS',stdout.includes('id="verdict"')?stdout.slice(stdout.indexOf('<output id="verdict"'),stdout.indexOf('<output id="verdict"')+230):(stdout||stderr).slice(0,1100));
});




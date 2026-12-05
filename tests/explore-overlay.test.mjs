import test from 'node:test';
import assert from 'node:assert/strict';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {existsSync} from 'node:fs';
import {readFile,writeFile,mkdtemp,rm} from 'node:fs/promises';
import {basename,dirname,join,resolve} from 'node:path';
import {tmpdir} from 'node:os';
import {pathToFileURL} from 'node:url';

const browser = [process.env.CHROMIUM_PATH,
  process.env['ProgramFiles(x86)'] && join(process.env['ProgramFiles(x86)'],'Microsoft/Edge/Application/msedge.exe'),
  '/usr/bin/chromium','/usr/bin/google-chrome','/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
].find(path => path && existsSync(path));
test('map fog pixels and station dialog work in Chromium', {
  skip: !browser && 'Set CHROMIUM_PATH to run this browser test',
}, async t => {
  const load = path => readFile(new URL(path,import.meta.url),'utf8');
  const [suite, css, js] = await Promise.all([load('./explore-overlay.browser.html'),
    load('../tools/amap-check/explore-overlay.css'),load('../tools/amap-check/explore-overlay.mjs')]);
  const temp = resolve(tmpdir()), profile = await mkdtemp(join(temp,'metroace-overlay-'));
  t.after(async ()=>{
    assert.equal(dirname(resolve(profile)),temp);
    assert.match(basename(profile),/^metroace-overlay-/);
    await rm(profile,{recursive:true,force:true,maxRetries:4,retryDelay:100});
  });
  const page = join(profile,'overlay-test.html');
  await writeFile(page,suite.replace('<link rel="stylesheet" href="/explore-overlay.css">','<style>'+css+'</style>')
    .replace('/explore-overlay.mjs','data:text/javascript;base64,'+Buffer.from(js).toString('base64')));
  const {stdout,stderr} = await promisify(execFile)(browser, ['--headless','--disable-gpu','--disable-extensions',
    '--no-first-run','--disable-background-networking','--disable-sync','--force-device-scale-factor=2',
    '--virtual-time-budget=2500','--dump-dom','--user-data-dir='+profile,
    pathToFileURL(page).href], {windowsHide:true,timeout:25000,maxBuffer:3000000});
  const result = stdout.match(/<output id="result">([\s\S]*?)<\/output>/)?.[1];
  assert.equal(result,'PASS',(result || stderr || stdout || 'Empty browser output').slice(0,1300));
});

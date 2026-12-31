const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
test('startup announces status and uses an indeterminate indicator without percentages', () => {
  const splash = fs.readFileSync('src/startup-fragment.html', 'utf8');
  assert.match(splash, /role="status"/);
  assert.match(splash, /prefers-reduced-motion/);
  assert.doesNotMatch(splash, /startup-percent|<progress/);
});
test('readiness rejects Render HTML and proxy data even with a 200 response', async () => {
  const { readyResponse } = require('../src/startup');
  for (const res of [new Response('<html>Render waking</html>'), Response.json({ok:true}), Response.json({service:'CPMV Play',ready:true},{status:503})])
    assert.equal(await readyResponse(res), false);
  assert.equal(await readyResponse(Response.json({service:'CPMV Play',ready:true})), true);
});
test('launcher preserves search and shared-link fields on the original origin', () => {
  const { launcherTarget } = require('../src/startup');
  assert.equal(launcherTarget('?q=Conan#x'), 'https://movie-app-vietstream.onrender.com/web?q=Conan#x');
});
test('service worker validates shell and rejects proxy HTML', () => {
  const vm = require('node:vm');
  const scope = { self:{ addEventListener(){} } };
  vm.createContext(scope);
  vm.runInContext(fs.readFileSync('public/sw.js','utf8'),scope);
  const validate = scope.validShell;
  return Promise.all([
    validate('/app',new Response('<html>Render warming</html>',{headers:{'content-type':'text/html'}})).then(x=>assert.equal(x,false)),
    validate('/app',new Response('<html><div id="cpmv-shell"></div></html>',{headers:{'content-type':'text/html'}})).then(x=>assert.equal(x,true)),
    validate('/mobile-app.js',new Response('<html>Oops</html>',{headers:{'content-type':'text/html'}})).then(x=>assert.equal(x,false))
  ]);
});
test('native startup waits for app readiness instead of trusting onPageFinished', () => {
  const java = fs.readFileSync('android/app/src/main/java/com/vietstream/mobile/MainActivity.java','utf8');
  assert.match(java, /dataset\.cpmvStartup/);
  assert.match(java, /90000/);
  assert.match(java, /startupProgress\.setIndeterminate\(true\)/);
  assert.doesNotMatch(java, /startupPercent/);
  assert.match(java, /startupRetry\.setOnClickListener/);
  assert.match(java, /openTrailer\(String videoId\)[\s\S]+videoId\.matches\("\[A-Za-z0-9_-\]\{11\}"\)/);
});
test('independent launcher navigates on backend readiness but does not claim content is 100% loaded', async () => {
  const vm = require('node:vm');
  const indicator = {}, status = {}, retry = {};
  const splash = {dataset:{launcher:'true'},querySelector:selector=>({'.startup-track':indicator,'.startup-message':status,'button':retry}[selector])};
  let destination;
  const scope = {
    document:{getElementById:()=>splash,documentElement:{dataset:{}}},window:{},
    location:{search:'?q=Conan',hash:'',replace:target=>{destination=target}},navigator:{onLine:true},
    fetch:async()=>Response.json({service:'CPMV Play',ready:true}),AbortController,setInterval,clearInterval,setTimeout,clearTimeout,Date
  };
  vm.runInNewContext(fs.readFileSync('src/startup.js','utf8'),scope);
  await scope.window.CPMVStartup.wait;
  assert.equal(destination,'https://movie-app-vietstream.onrender.com/web?q=Conan');
  assert.equal(status.textContent, 'Đang mở CPMV Play…');
});

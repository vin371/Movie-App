(function () {
  'use strict';
  const ORIGIN = 'https://movie-app-vietstream.onrender.com';
  function progress(elapsed, ready = false) {
    return ready ? 100 : Math.min(90, Math.max(0, Math.floor(elapsed * 90 / 60000)));
  }
  async function readyResponse(response) {
    if (!response.ok) return false;
    try {
      const data = await response.json();
      return data.service === 'CPMV Play' && data.ready === true;
    } catch { return false; }
  }
  function launcherTarget(suffix) { return ORIGIN + '/web' + suffix; }
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = { progress, readyResponse, launcherTarget };
    return;
  }
  const splash = document.getElementById('cpmv-startup');
  if (!splash) return;
  const launcher = splash.dataset.launcher === 'true';
  const bar = splash.querySelector('progress');
  const percent = splash.querySelector('.startup-percent');
  const status = splash.querySelector('.startup-message');
  const retry = splash.querySelector('button');
  const started = Date.now();
  let finished = false, failed = false, available = false;
  const showProgress = value => { bar.value = value; percent.textContent = value + '%'; };
  function fail() {
    if (finished || failed) return;
    failed = true;
    clearInterval(ticker);
    document.documentElement.dataset.cpmvStartup = 'failed';
    status.textContent = navigator.onLine === false
      ? 'Bạn đang mất kết nối mạng.' : 'Máy chủ phản hồi chậm. Hãy thử lại.';
    retry.hidden = false;
  }
  function complete() {
    if (finished || failed) return;
    finished = true;
    clearInterval(ticker);
    if (launcher) {
      // Only the destination can announce that its actual content has rendered.
      document.documentElement.dataset.cpmvStartup = 'redirecting';
      status.textContent = 'Đang mở CPMV Play…';
      location.replace(launcherTarget(location.search + location.hash));
    } else {
      showProgress(progress(0, true));
      document.documentElement.dataset.cpmvStartup = 'ready';
      splash.hidden = true;
      document.getElementById('cpmv-shell')?.removeAttribute('inert');
    }
  }
  document.documentElement.dataset.cpmvStartup = 'loading';
  retry.onclick = () => location.reload();
  const ticker = setInterval(() => {
    if (Date.now() - started >= 90000) fail();
    else showProgress(progress(Date.now() - started));
  }, 250);
  const wait = (async () => {
    while (!finished && !failed) {
      if (navigator.onLine === false) { fail(); break; }
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 8000);
      try {
        const response = await fetch((launcher ? ORIGIN : '') + '/api/startup-ready',
          { cache:'no-store', signal:controller.signal });
        if (await readyResponse(response) && !failed) {
          available = true;
          status.textContent = 'Đang tải giao diện…';
          if (launcher) complete();
          return true;
        }
      } catch { /* Render may still be starting. */ }
      finally { clearTimeout(timeout); }
      await new Promise(resolve => setTimeout(resolve, 3000));
    }
    return false;
  })();
  window.CPMVStartup = { wait };
  if (!launcher) {
    const app = document.getElementById('app-content');
    const checkContent = () => {
      if (finished || failed || !available || !app?.firstElementChild ||
          app.firstElementChild.classList.contains('loading')) return;
      // Wait for styles before revealing either content or the application's error.
      if (document.getElementById('startup-main-css')?.media !== 'all') return;
      observer.disconnect();
      if (app.querySelector('.page-title')?.textContent === 'Không tải được nội dung') {
        failed = true;
        clearInterval(ticker);
        document.documentElement.dataset.cpmvStartup = 'failed';
        splash.hidden = true;
        document.getElementById('cpmv-shell')?.removeAttribute('inert');
      } else complete();
    };
    const observer = new MutationObserver(checkContent);
    if (app) observer.observe(app, { subtree:true, childList:true });
    document.getElementById('startup-main-css')?.addEventListener('load', checkContent);
    wait.then(checkContent);

  }
})();

(function () {
  'use strict';
  const ORIGIN = 'https://movie-app-vietstream.onrender.com';
  async function readyResponse(response) {
    if (!response.ok) return false;
    try {
      const data = await response.json();
      return data.service === 'CPMV Play' && data.ready === true;
    } catch { return false; }
  }
  function launcherTarget(suffix) { return ORIGIN + '/web' + suffix; }
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = { readyResponse, launcherTarget };
    return;
  }
  const splash = document.getElementById('cpmv-startup');
  if (!splash) return;
  const launcher = splash.dataset.launcher === 'true';
  const indicator = splash.querySelector('.startup-track');
  const status = splash.querySelector('.startup-message');
  const retry = splash.querySelector('button');
  let finished = false, failed = false, available = false;
  function fail() {
    if (finished || failed) return;
    failed = true;
    clearTimeout(deadline);
    indicator.hidden = true;
    document.documentElement.dataset.cpmvStartup = 'failed';
    status.textContent = navigator.onLine === false
      ? 'Bạn đang mất kết nối mạng.' : 'Máy chủ phản hồi chậm. Hãy thử lại.';
    retry.hidden = false;
  }
  function complete() {
    if (finished || failed) return;
    finished = true;
    clearTimeout(deadline);
    if (launcher) {
      // Only the destination can announce that its actual content has rendered.
      document.documentElement.dataset.cpmvStartup = 'redirecting';
      status.textContent = 'Đang mở CPMV Play…';
      location.replace(launcherTarget(location.search + location.hash));
    } else {
      document.documentElement.dataset.cpmvStartup = 'ready';
      splash.hidden = true;
      document.getElementById('cpmv-shell')?.removeAttribute('inert');
    }
  }
  document.documentElement.dataset.cpmvStartup = 'loading';
  retry.onclick = () => location.reload();
  const deadline = setTimeout(fail, 90000);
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
        clearTimeout(deadline);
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

'use strict';

if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register('/sw.js').catch(() => {});
}

function initializeInstallControls() {
  const installButton = document.getElementById('install-app');
  const installTip = document.getElementById('install-tip');
  const installGuide = document.getElementById('install-guide');
  const installed = window.matchMedia('(display-mode: standalone)').matches || navigator.standalone;
  const appleMobile = /iPad|iPhone|iPod/.test(navigator.userAgent) ||
    (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const android = /Android/.test(navigator.userAgent);

  if (!installed && !window.VietStreamAndroid) {
    let installPrompt;
    installButton.hidden = !appleMobile && !android;
    installButton.setAttribute('aria-controls', installTip.id);
    installButton.setAttribute('aria-expanded', 'false');

    window.addEventListener('beforeinstallprompt', event => {
      event.preventDefault();
      installPrompt = event;
      installButton.hidden = false;
    });

    const closeGuide = () => {
      installTip.hidden = true;
      installButton.setAttribute('aria-expanded', 'false');
    };

    function showGuide() {
      installGuide.textContent = appleMobile
        ? 'Mở menu Chia sẻ rồi chọn “Thêm vào Màn hình chính”.'
        : 'Mở menu của trình duyệt rồi chọn “Cài đặt ứng dụng” hoặc “Thêm vào màn hình chính”.';
      installTip.hidden = false;
      installButton.setAttribute('aria-expanded', 'true');
      document.getElementById('install-close').focus();
    }

    installButton.addEventListener('click', async () => {
      if (!installTip.hidden) {
        closeGuide();
        return;
      }
      if (!installPrompt) {
        showGuide();
        return;
      }
      const prompt = installPrompt;
      installPrompt = null;
      try {
        const result = await prompt.prompt();
        if (result.outcome === 'accepted') installButton.hidden = true;
      } catch {
        showGuide();
      }
    });

    document.getElementById('install-close').addEventListener('click', () => {
      closeGuide();
      installButton.focus();
    });
    window.addEventListener('appinstalled', () => {
      installPrompt = null;
      closeGuide();
      installButton.hidden = true;
    });
  }
}

if (document.getElementById("cpmv-shell")) {
  window.addEventListener("cpmv:shell-ready", initializeInstallControls, { once: true });
} else initializeInstallControls();

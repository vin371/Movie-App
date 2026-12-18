'use strict';

if ('serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js').catch(() => {});

let installPrompt;
window.addEventListener('beforeinstallprompt', event => {
  event.preventDefault();
  installPrompt = event;
});

function showInstallStatus(message) {
  const status = document.getElementById('pwa-install-status');
  if (status) status.textContent = message;
}

window.addEventListener('appinstalled', () => {
  installPrompt = null;
  showInstallStatus('Đã cài CPMV Play.');
});

document.addEventListener('click', async event => {
  const button = event.target.closest?.('[data-pwa-action="install"]');
  if (!button) return;
  if (window.VietStreamAndroid || window.matchMedia('(display-mode: standalone)').matches || navigator.standalone) {
    showInstallStatus('CPMV Play đã được cài trên thiết bị này.');
    return;
  }
  if (installPrompt) {
    const prompt = installPrompt;
    installPrompt = null;
    try {
      await prompt.prompt();
      const choice = await prompt.userChoice;
      showInstallStatus(choice?.outcome === 'accepted' ? 'Đã chấp nhận cài CPMV Play.' : 'Bạn có thể cài lại bất cứ lúc nào.');
      return;
    } catch { /* Show browser-specific instructions. */ }
  }
  const apple = /iPad|iPhone|iPod/.test(navigator.userAgent) ||
    (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  showInstallStatus(apple
    ? 'Trong Safari, mở Chia sẻ rồi chọn “Thêm vào Màn hình chính”.'
    : 'Mở menu trình duyệt, chọn “Cài đặt ứng dụng” hoặc “Thêm vào Màn hình chính” nếu có.');
});

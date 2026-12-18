'use strict';

function isStandalone() {
  if (window.navigator.standalone === true) return true;
  if (!window.matchMedia) return false;
  return ['standalone', 'fullscreen', 'minimal-ui'].some(function (mode) {
    return window.matchMedia('(display-mode: ' + mode + ')').matches;
  });
}

function isIosDevice() {
  var ua = window.navigator.userAgent || '';
  return /iPhone|iPad|iPod/.test(ua) || (window.navigator.platform === 'MacIntel' && window.navigator.maxTouchPoints > 1);
}

function updateInstallButton() {
  var button = byId('installBtn');
  if (!button) return;
  button.hidden = isStandalone() || uiState.installed;
}

function installApp() {
  var promptEvent = uiState.installPrompt;
  if (promptEvent) {
    uiState.installPrompt = null;
    promptEvent.prompt();
    promptEvent.userChoice.then(function (choice) {
      if (choice && choice.outcome === 'accepted') showToast('Kasir Mahoni Space sedang dipasang.');
    });
    return;
  }
  openModal({
    title: 'Pasang Kasir Mahoni Space',
    message: isIosDevice()
      ? 'Ketuk tombol Bagikan di Safari (kotak dengan panah ke atas), lalu pilih "Tambah ke Layar Utama".'
      : 'Buka menu browser (titik tiga), lalu pilih "Instal aplikasi" atau "Tambahkan ke layar utama".',
    confirmLabel: 'Mengerti',
    showCancel: false
  });
}

function registerServiceWorker() {
  if (!('serviceWorker' in navigator)) return;
  var host = window.location.hostname;
  var secure = window.location.protocol === 'https:' || host === 'localhost' || host === '127.0.0.1';
  if (!secure) return;
  var register = function () {
    navigator.serviceWorker.register('sw.js').catch(function () {});
  };
  if (document.readyState === 'complete') register();
  else window.addEventListener('load', register);
}

window.addEventListener('beforeinstallprompt', function (event) {
  event.preventDefault();
  uiState.installPrompt = event;
  updateInstallButton();
});

window.addEventListener('appinstalled', function () {
  uiState.installPrompt = null;
  uiState.installed = true;
  updateInstallButton();
  showToast('Kasir Mahoni Space berhasil dipasang.');
});

if (window.matchMedia) {
  var standaloneQuery = window.matchMedia('(display-mode: standalone)');
  if (standaloneQuery.addEventListener) standaloneQuery.addEventListener('change', updateInstallButton);
  else if (standaloneQuery.addListener) standaloneQuery.addListener(updateInstallButton);
}

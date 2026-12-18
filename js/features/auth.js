'use strict';

function showAuth(mode, message) {
  byId('authRoot').hidden = mode === 'hidden';
  byId('authLoading').hidden = mode !== 'loading';
  byId('loginForm').hidden = mode !== 'login';
  byId('authRetry').hidden = mode !== 'error';
  byId('authMessage').textContent = message || '';
  if (mode === 'login') byId('loginEmail').focus();
}

function authErrorText(err) {
  var code = err && err.code;
  if (code === 'auth/invalid-credential' || code === 'auth/wrong-password' || code === 'auth/user-not-found' || code === 'auth/invalid-email') {
    return 'Email atau kata sandi salah.';
  }
  if (code === 'auth/too-many-requests') return 'Terlalu banyak percobaan. Coba lagi beberapa menit lagi.';
  if (code === 'auth/network-request-failed') return 'Tidak ada koneksi internet.';
  if (code === 'auth/user-disabled') return 'Akun ini dinonaktifkan.';
  return 'Gagal masuk. Coba lagi.';
}

function loginIdentity(value) {
  var name = String(value || '').trim().toLowerCase();
  return name.indexOf('@') === -1 ? name + '@' + LOGIN_DOMAIN : name;
}

function displayAccount(email) {
  var suffix = '@' + LOGIN_DOMAIN;
  var text = String(email || '');
  return text.slice(-suffix.length) === suffix ? text.slice(0, -suffix.length) : text || '-';
}

function submitLogin(event) {
  event.preventDefault();
  var button = byId('loginBtn');
  button.disabled = true;
  byId('authMessage').textContent = '';
  cloud.signIn(loginIdentity(byId('loginEmail').value), byId('loginPassword').value).then(function () {
    byId('loginPassword').value = '';
  }).catch(function (err) {
    byId('authMessage').textContent = authErrorText(err);
  }).then(function () {
    button.disabled = false;
  });
}

function logout() {
  confirmAction('Keluar akun', 'Anda harus masuk lagi untuk memakai kasir di perangkat ini.', 'Keluar').then(function (ok) {
    if (ok) cloud.signOut().catch(function () {
      showToast('Gagal keluar. Pastikan akun telah keluar sebelum meninggalkan perangkat.', true);
    });
  });
}

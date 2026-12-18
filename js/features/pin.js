'use strict';

function hashPin(memberId, pin) {
  if (!window.crypto || !window.crypto.subtle || typeof TextEncoder === 'undefined') {
    return Promise.reject(new Error('Browser tidak mendukung PIN. Gunakan HTTPS dan browser terbaru.'));
  }
  var bytes = new TextEncoder().encode(memberId + ':' + pin);
  return window.crypto.subtle.digest('SHA-256', bytes).then(function (buffer) {
    return Array.prototype.map.call(new Uint8Array(buffer), function (byte) {
      return ('0' + byte.toString(16)).slice(-2);
    }).join('');
  });
}

var pinGeneration = 0;
var pinProof = null;
var pinAttempts = new Map();

function revokePin() {
  pinGeneration += 1;
  pinProof = null;
  uiState.debtVerified = false;
}

function pinVerifiedFor(member) {
  return !!(member && pinProof && member.status !== 'INACTIVE' &&
    pinProof.id === member.id && pinProof.hash === member.pinHash &&
    pinProof.until > Date.now() && pinProof.session === cloud.session());
}

async function verifyMemberPin() {
  var member = findMember(uiState.debtMember);
  if (!member || member.status === 'INACTIVE' || !member.pinHash) {
    return showToast('Pilih member aktif yang memiliki PIN.', true);
  }
  var id = member.id;
  var now = Date.now();
  var attempts = pinAttempts.get(id) || { count: 0, until: 0 };
  var pin = byId('debtPin').value;
  byId('debtPin').value = '';
  if (attempts.until > now) return showToast('Terlalu banyak percobaan. Tunggu satu menit.', true);
  if (attempts.until) attempts = { count: 0, until: 0 };
  if (!/^\d+$/.test(pin) || pin.length < PIN_MIN || pin.length > PIN_MAX) {
    return showToast('Masukkan PIN ' + PIN_MIN + '–' + PIN_MAX + ' digit.', true);
  }
  revokePin();
  var token = pinGeneration;
  var expected = member.pinHash;
  try {
    var hash = await hashPin(id, pin);
    var current = findMember(id);
    if (token !== pinGeneration || uiState.debtMember !== id || !current ||
        current.pinHash !== expected || current.status === 'INACTIVE') return;
    if (hash === expected) {
      pinProof = { id: id, hash: hash, until: Date.now() + 120000, session: cloud.session() };
      pinAttempts.delete(id);
      uiState.debtVerified = true;
      uiState.pinFails = 0;
      renderDebtMember();
      return;
    }
    uiState.pinFails = ++attempts.count;
    if (attempts.count >= PIN_MAX_FAILS) attempts.until = Date.now() + 60000;
    pinAttempts.set(id, attempts);
    if (attempts.until) clearPickedMember();
    showToast(attempts.until ? 'PIN salah berulang. Tunggu satu menit.' : 'PIN salah.', true);
    byId('debtPin').focus();
  } catch (err) {
    showToast(err.message, true);
  }
}

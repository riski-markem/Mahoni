'use strict';

var STORAGE_KEY = 'mahoniDesk.data.v1';
var STORAGE_VERSION = 1;
var DATA_COLLECTIONS = ['shifts', 'cooperativeProducts', 'consignmentItems', 'transactions', 'members'];

var cachedData = null;

function createEmptyData() {
  return {
    version: STORAGE_VERSION,
    shifts: [],
    cooperativeProducts: [],
    consignmentItems: [],
    transactions: [],
    members: []
  };
}

function normalizeData(raw) {
  var base = createEmptyData();
  if (!raw || typeof raw !== 'object') return base;
  DATA_COLLECTIONS.forEach(function (key) {
    base[key] = Array.isArray(raw[key]) ? raw[key] : [];
  });
  return base;
}

function readLegacyData() {
  try {
    var text = window.localStorage.getItem(STORAGE_KEY);
    return text ? normalizeData(JSON.parse(text)) : null;
  } catch (err) {
    return null;
  }
}

function hasLegacyContent(data) {
  return !!data && DATA_COLLECTIONS.some(function (key) {
    return data[key].length > 0;
  });
}

function clearLocalCache() {
  cachedData = createEmptyData();
}

function loadData() {
  if (!cachedData) clearLocalCache();
  return cachedData;
}

function getData() {
  return cachedData || loadData();
}

function findRecord(collection, id) {
  return getData()[collection].find(function (row) { return row.id === id; }) || null;
}

loadData();

var saving = false;

function canSave() {
  if (saving) return false;
  if (cloud.canWrite()) return true;
  showToast('Koneksi terputus. Tunggu tersambung kembali sebelum menyimpan.', true);
  return false;
}

function setSaving(value) {
  saving = value;
  document.body.inert = value;
  byId('checkoutBtn').disabled = value || !cloud.canWrite() || !getActiveShift() || !uiState.cart.length;
  byId('checkoutBtn').textContent = value ? 'Menunggu server…' : 'Konfirmasi Bayar';
  byId('syncNotice').hidden = !cloud.isReady() || (!value && cloud.canWrite());
  var pending = cloud.canWrite() ? 'Menunggu konfirmasi server.' : 'Koneksi terputus saat menyimpan. Tunggu jaringan kembali.';
  byId('syncNotice').textContent = value ? pending + ' Jangan tutup aplikasi.' : 'Koneksi terputus. Penyimpanan dijeda.';
}

function commitRecord(collection, row) {
  return commit(null, collection, row);
}

async function commit(data, collection, row, replace) {
  if (saving) return false;
  if (!canSave()) {
    cloud.restoreView();
    renderActivePage();
    return false;
  }
  var ticket = cloud.session();
  setSaving(true);
  var message = 'Data berubah di perangkat lain. Periksa kembali sebelum menyimpan.';
  try {
    var accepted = collection
      ? await cloud.pushRecord(collection, row)
      : await cloud.push(data || getData(), replace);
    if (ticket !== cloud.session()) return false;
    if (accepted) return true;
  } catch (err) {
    message = /permission.denied/i.test(String(err.code) + String(err.message))
      ? 'Firebase menolak akses. Periksa izin baca dan tulis.'
      : 'Penyimpanan belum terkonfirmasi. Periksa laporan sebelum mencoba lagi.';
  } finally {
    setSaving(false);
  }
  if (ticket === cloud.session()) {
    cloud.restoreView();
    renderActivePage();
    showToast(message, true);
  }
  return false;
}

window.addEventListener('beforeunload', function (event) {
  if (saving) {
    event.preventDefault();
    event.returnValue = '';
  }
});

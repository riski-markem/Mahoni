'use strict';

function exportBackupJSON() {
  if (saving) return;
  var payload = JSON.stringify(getData(), null, 2);
  triggerDownload('kasir-mahoni-space-backup-' + timestampForFilename() + '.json', payload, 'application/json');
}

function validateBackup(raw) {
  function requireValid(valid, label) {
    if (!valid) throw new Error('Backup ditolak. Periksa ' + label + '.');
  }
  function amount(n) { return Number.isSafeInteger(n) && n >= 0; }
  function text(s) { return typeof s === 'string' && !!s.trim(); }
  function validId(s) { return typeof s === 'string' && /^[A-Za-z0-9_-]+$/.test(s) && !(s in Object.prototype); }
  function date(value) {
    return text(value) && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(value) && Number.isFinite(Date.parse(value));
  }
  function inspect(value, depth) {
    requireValid(depth < 25, 'kedalaman data');
    if (!value || typeof value !== 'object') return;
    Object.keys(value).forEach(function (key) {
      requireValid(key && !/[.#$/\[\]\u0000-\u001f\u007f]/.test(key) &&
        !['__proto__','prototype','constructor'].includes(key), 'nama kolom');
      inspect(value[key], depth + 1);
    });
  }
  requireValid(raw && raw.version === STORAGE_VERSION, 'versi data');
  inspect(raw, 0);
  var ids = new Set();
  DATA_COLLECTIONS.forEach(function (key) {
    requireValid(Array.isArray(raw[key]), 'koleksi ' + key);
    raw[key].forEach(function (row) {
      requireValid(row && validId(row.id) && !ids.has(row.id), 'ID ' + key);
      ids.add(row.id);
      requireValid(!row.photo || safePhoto(row.photo), 'foto ' + key);
    });
  });
  requireValid(hasLegacyContent(raw), 'isi file kosong');
  requireValid(raw.shifts.filter(function (s) { return s.status === 'OPEN'; }).length <= 1, 'jumlah shift aktif');
  var shifts = new Set();
  raw.shifts.forEach(function (s) {
    requireValid(['OPEN','CLOSED'].includes(s.status) && amount(s.openingCash) &&
      amount(s.shiftNumber) && text(s.cashierName) && date(s.openedAt), 'shift');
    shifts.add(s.id);
  });
  raw.cooperativeProducts.forEach(function (p) {
    requireValid(text(p.name) && amount(p.price) && amount(p.stock) && amount(p.minStock), 'produk koperasi');
  });
  raw.consignmentItems.forEach(function (i) {
    requireValid(text(i.itemName) && text(i.depositorName) && amount(i.price) &&
      (i.costPrice == null || amount(i.costPrice)) && amount(i.initialQty) && amount(i.soldQty) &&
      amount(i.returnedQty) && i.soldQty + i.returnedQty <= i.initialQty &&
      ['ACTIVE','CARRIED_OVER','RETURNED'].includes(i.status), 'stok titipan');
    requireValid(i.paidQty == null || (amount(i.paidQty) && i.paidQty <= i.soldQty), 'pembayaran titipan');
    requireValid(i.payments == null || (Array.isArray(i.payments) && i.payments.every(function (pay) {
      return pay && date(pay.at) && amount(pay.qty) && amount(pay.amount);
    })), 'riwayat pembayaran titipan');
  });
  var members = new Set();
  var numbers = new Set();
  var niks = new Set();
  raw.members.forEach(function (m) {
    requireValid(text(m.name) && text(m.memberNo) && text(m.nik) && text(m.foundation) &&
      (m.limit == null || amount(m.limit)) && (!m.pinHash || /^[a-f0-9]{64}$/.test(m.pinHash)), 'member');
    requireValid(!numbers.has(m.memberNo) && !niks.has(m.nik.toLowerCase()), 'nomor member atau NIK ganda');
    numbers.add(m.memberNo);
    niks.add(m.nik.toLowerCase());
    members.add(m.id);
  });
  raw.transactions.forEach(function (t) {
    requireValid(shifts.has(t.shiftId) && date(t.timestamp) && (!t.paidAt || date(t.paidAt)) && amount(t.totalAmount) &&
      ['CASH','QR','HUTANG'].includes(t.paymentMethod) && Array.isArray(t.items) && t.items.length, 'transaksi');
    var sum = 0;
    t.items.forEach(function (line) {
      requireValid(line && ['COOP','CONSIGNMENT'].includes(line.type) && validId(line.refId) &&
        text(line.name) && amount(line.qty) && line.qty && amount(line.price) &&
        (line.cost == null || amount(line.cost)), 'rincian transaksi');
      sum += line.qty * line.price;
    });
    requireValid(sum === t.totalAmount, 'total transaksi');
    if (t.paymentMethod === 'HUTANG' && t.memberId) requireValid(members.has(t.memberId), 'referensi member');
  });
  return normalizeData(raw);
}

async function readBackup(file) {
  if (!file) throw new Error('File belum dipilih.');
  var raw;
  try { raw = JSON.parse(await file.text()); }
  catch (err) { throw new Error('File tidak terbaca atau format JSON salah.'); }
  return validateBackup(raw);
}

async function replaceData(data, message) {
  if (!await commit(data, null, null, true)) return false;
  uiState.cart = [];
  resetPaymentFields();
  salesCache.key = '';
  resetProductForm();
  resetMemberForm();
  resetConsignForm();
  renderAll();
  showToast(message);
  return true;
}

async function importBackup(event) {
  var file = event.target.files && event.target.files[0];
  event.target.value = '';
  if (!file || !canSave()) return;
  var revision = cloud.revision();
  try {
    var data = await readBackup(file);
    if (cloud.revision() !== revision || !canSave()) throw new Error('Data berubah. Pilih kembali file backup.');
    var summary = DATA_COLLECTIONS.map(function (key, i) {
      return ['Shift','Produk','Titipan','Transaksi','Member'][i] + ' ' + getData()[key].length + ' → ' + data[key].length;
    }).join('\n');
    if (!await confirmAction('Pulihkan backup', file.name + '\n' + summary +
      '\nSeluruh data akan diganti. Pastikan cadangan terbaru sudah disimpan.', 'Pulihkan', true)) return;
    if (cloud.revision() !== revision) throw new Error('Data berubah. Periksa kembali sebelum memulihkan.');
    await replaceData(data, 'Backup berhasil dipulihkan.');
  } catch (err) { showToast(err.message, true); }
}

async function confirmResetData() {
  if (!canSave()) return;
  var revision = cloud.revision();
  if (!await confirmAction('Hapus semua data', 'Semua data termasuk member dan foto akan dihapus permanen. Unduh backup lebih dulu bila perlu.', 'Hapus Semua', true)) return;
  if (revision !== cloud.revision()) return showToast('Data berubah. Periksa kembali.', true);
  await replaceData(createEmptyData(), 'Semua data dihapus.');
}

async function offerLegacyUpload(cloudEmpty) {
  if (!cloudEmpty) return;
  var legacy = readLegacyData();
  if (!hasLegacyContent(legacy)) return;
  var revision = cloud.revision();
  if (!await confirmAction('Data lama ditemukan', 'Unggah data lama dari perangkat ini ke server kosong?', 'Unggah')) return;
  if (revision !== cloud.revision() || hasLegacyContent(getData())) return showToast('Data server sudah berubah.', true);
  try { await replaceData(validateBackup(legacy), 'Data lama berhasil diunggah.'); }
  catch (err) { showToast(err.message, true); }
}

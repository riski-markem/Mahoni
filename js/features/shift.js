'use strict';

function getActiveShift() {
  return getData().shifts.find(function (shift) {
    return shift.status === 'OPEN';
  }) || null;
}

function findShift(id) {
  return findRecord('shifts', id);
}

function emptyShiftTotals() {
  return { cash: 0, qr: 0, hutang: 0, coop: 0, coopCost: 0, coopProfit: 0, coopNoCost: 0, consignment: 0, consignPayable: 0, consignProfit: 0, total: 0, count: 0 };
}

function indexShifts(shifts) {
  var index = new Map();
  shifts.forEach(function (shift) {
    if (!index.has(shift.id)) index.set(shift.id, shift);
  });
  return index;
}

function shiftTotals(shiftId) {
  return totalsForShifts([shiftId]).get(shiftId);
}

function totalsForShifts(ids) {
  var grouped = new Map();
  ids.forEach(function (id) { grouped.set(id, emptyShiftTotals()); });
  if (!grouped.size) return grouped;
  getData().transactions.forEach(function (trx) {
    var totals = grouped.get(trx.shiftId);
    if (!totals) return;
    totals.count += 1;
    totals.total += trx.totalAmount;
    if (trx.paymentMethod === 'CASH') totals.cash += trx.totalAmount;
    else if (trx.paymentMethod === 'QR') totals.qr += trx.totalAmount;
    else if (trx.paymentMethod === 'HUTANG') totals.hutang += trx.totalAmount;
    trx.items.forEach(function (line) {
      var value = line.price * line.qty;
      if (line.type === 'COOP') {
        totals.coop += value;
        if (typeof line.cost === 'number') {
          totals.coopCost += line.cost * line.qty;
          totals.coopProfit += (line.price - line.cost) * line.qty;
        } else {
          totals.coopNoCost += value;
        }
        return;
      }
      totals.consignment += value;
      if (typeof line.cost === 'number') {
        totals.consignPayable += line.cost * line.qty;
        totals.consignProfit += (line.price - line.cost) * line.qty;
      }
    });
  });
  return grouped;
}

function expectedCash(shift, totals) {
  return shift.openingCash + totals.cash;
}

function updateClock() {
  byId('clockText').textContent = new Date().toLocaleString('id-ID', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit'
  });
}

function renderShiftState() {
  var shift = getActiveShift();
  var badge = byId('shiftBadge');
  if (shift) {
    badge.textContent = 'Shift ' + shift.shiftNumber + ' • ' + shift.cashierName;
    badge.className = 'shift-badge shift-open';
  } else {
    badge.textContent = 'Shift belum dibuka';
    badge.className = 'shift-badge shift-closed';
  }
  byId('noShiftNotice').hidden = !!shift;
}

async function openShift(event) {
  event.preventDefault();
  if (!canSave()) return;
  if (getActiveShift()) {
    showToast('Masih ada shift yang aktif.', true);
    return;
  }
  var cashier = byId('openCashier').value.trim();
  if (!cashier) {
    showToast('Nama kasir wajib diisi.', true);
    return;
  }
  var number = parseInt(byId('openShiftNumber').value, 10);
  var opening = toAmount(byId('openingCash').value);
  var previous = lastClosedShift();
  var handedOver = previous && typeof previous.physicalCash === 'number';
  if (handedOver && opening !== previous.physicalCash) {
    var gap = opening - previous.physicalCash;
    var proceed = await confirmAction(
      'Modal awal berbeda',
      'Uang fisik shift sebelumnya: ' + formatRupiah(previous.physicalCash) +
        '\nModal awal yang diisi: ' + formatRupiah(opening) +
        '\nSelisih: ' + signedRupiah(gap) +
        '\n\nPastikan uang di laci sudah dihitung bersama kasir sebelumnya.',
      'Tetap Buka Shift',
      true
    );
    if (!proceed) return;
    if (!canSave() || getActiveShift()) return;
  }
  var data = getData();
  var baseId = generateShiftId(number);
  var id = baseId;
  var suffix = 2;
  while (data.shifts.some(function (s) { return s.id === id; })) {
    id = baseId + '-' + suffix;
    suffix += 1;
  }
  var created = {
    id: id,
    shiftNumber: number,
    cashierName: cashier,
    openedAt: toLocalISO(),
    openingCash: opening,
    closedAt: null,
    physicalCash: null,
    status: 'OPEN'
  };
  if (handedOver) {
    created.previousShiftId = previous.id;
    created.handoverGap = opening - previous.physicalCash;
  }
  data.shifts.push(created);
  if (!await commit()) return;
  byId('openingCash').value = '';
  delete byId('openShiftPanel').dataset.dirty;
  renderActivePage();
  showToast('Shift ' + number + ' dibuka oleh ' + cashier + '.');
}

function lastClosedShift() {
  return getData().shifts.filter(function (shift) {
    return shift.status === 'CLOSED' && shift.closedAt;
  }).sort(function (a, b) {
    return a.closedAt < b.closedAt ? 1 : -1;
  })[0] || null;
}

function renderHandoverInfo() {
  var node = byId('handoverInfo');
  var previous = lastClosedShift();
  if (!previous || typeof previous.physicalCash !== 'number') {
    node.hidden = true;
    node.innerHTML = '';
    return;
  }
  node.hidden = false;
  node.innerHTML =
    summaryLine('Serah terima dari', 'Shift ' + previous.shiftNumber + ' · ' + previous.cashierName) +
    summaryLine('Ditutup', formatDateTime(previous.closedAt)) +
    summaryLine('Uang fisik di laci', formatRupiah(previous.physicalCash), true) +
    (previous.cashDiff ? summaryLine('Selisih kas shift itu', signedRupiah(previous.cashDiff)) : '') +
    (previous.handoverNote ? summaryLine('Catatan', previous.handoverNote) : '');
  if (byId('openingCash').value === '' && !byId('openShiftPanel').dataset.dirty) setMoney('openingCash', previous.physicalCash);
}

function renderShiftPanel() {
  var shift = getActiveShift();
  byId('openShiftPanel').hidden = !!shift;
  byId('activeShiftPanel').hidden = !shift;
  if (!shift) {
    renderHandoverInfo();
    return;
  }

  var totals = shiftTotals(shift.id);
  byId('activeShiftInfo').innerHTML =
    infoCard('Kasir', shift.cashierName) +
    infoCard('Shift', 'Shift ' + shift.shiftNumber) +
    infoCard('Dibuka', formatDateTime(shift.openedAt)) +
    infoCard('Modal awal', formatRupiah(shift.openingCash));

  byId('closeSummary').innerHTML =
    summaryLine('Transaksi', String(totals.count)) +
    summaryLine('Cash', formatRupiah(totals.cash)) +
    summaryLine('Transfer / QR', formatRupiah(totals.qr)) +
    summaryLine('Hutang', formatRupiah(totals.hutang)) +
    summaryLine('Total omzet', formatRupiah(totals.total), true) +
    summaryLine('Uang tunai seharusnya (modal + cash)', formatRupiah(expectedCash(shift, totals)), true);

  updateCloseDiff(totals);
}

function updateCloseDiff(totals) {
  var shift = getActiveShift();
  var node = byId('cashDiff');
  var raw = byId('physicalCash').value;
  node.classList.remove('is-positive', 'is-negative');
  if (!shift || raw === '') {
    node.textContent = formatRupiah(0);
    return;
  }
  var diff = toAmount(raw) - expectedCash(shift, totals || shiftTotals(shift.id));
  node.textContent = signedRupiah(diff);
  if (diff > 0) node.classList.add('is-positive');
  if (diff < 0) node.classList.add('is-negative');
}

function closeShift() {
  var shift = getActiveShift();
  if (!shift) return;
  var raw = byId('physicalCash').value;
  if (raw === '') {
    showToast('Isi uang tunai fisik di laci terlebih dahulu.', true);
    byId('physicalCash').focus();
    return;
  }
  var physical = toAmount(raw);
  var totals = shiftTotals(shift.id);
  var expected = expectedCash(shift, totals);
  var diff = physical - expected;
  var note = byId('handoverNote').value.trim().slice(0, 300);

  confirmAction(
    'Tutup Shift ' + shift.shiftNumber,
    'Uang seharusnya: ' + formatRupiah(expected) + '\nUang fisik: ' + formatRupiah(physical) + '\nSelisih: ' + signedRupiah(diff) +
      '\nModal awal shift berikutnya: ' + formatRupiah(physical) +
      '\n\nShift tidak bisa dibuka lagi setelah ditutup.',
    'Tutup Shift',
    true
  ).then(async function (ok) {
    if (!canSave()) return;
    if (!ok) return;
    var current = getActiveShift();
    if (!current || current.id !== shift.id || expectedCash(current, shiftTotals(current.id)) !== expected ||
        JSON.stringify(shiftTotals(current.id)) !== JSON.stringify(totals)) {
      return showToast('Shift berubah. Periksa ulang kas sebelum menutup.', true);
    }
    current.status = 'CLOSED';
    current.closedAt = toLocalISO();
    current.physicalCash = physical;
    current.expectedCash = expected;
    current.cashDiff = diff;
    current.totals = shiftTotals(current.id);
    if (note) current.handoverNote = note;
    if (!await commit()) return;
    byId('physicalCash').value = '';
    byId('handoverNote').value = '';
    renderActivePage();
    openModal({
      title: 'Shift ditutup',
      message: 'Total omzet: ' + formatRupiah(current.totals.total) + '\nSelisih kas: ' + signedRupiah(diff) + '\nSerahkan uang ' + formatRupiah(physical) + ' ke kasir berikutnya.',
      confirmLabel: 'Selesai',
      showCancel: false
    });
  });
}

function currentReportRange() {
  var periodInput = byId('reportPeriod');
  return periodRange(periodInput ? periodInput.value : 'DAY', byId('reportDate').value);
}

function shiftsForReportDate(date) {
  var range = date ? periodRange('DAY', date) : currentReportRange();
  return getData().shifts.filter(function (shift) {
    var day = shift.openedAt.slice(0, 10);
    return day >= range.from && day <= range.to;
  }).sort(function (a, b) {
    return a.openedAt < b.openedAt ? -1 : 1;
  });
}

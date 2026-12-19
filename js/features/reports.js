'use strict';

function renderReports() {
  var range = currentReportRange();
  var shifts = shiftsForReportDate();
  var grouped = totalsForShifts(shifts.map(function (shift) { return shift.id; }));
  var sum = emptyShiftTotals();
  var diffTotal = 0;
  var hasClosed = false;

  var rows = shifts.map(function (shift) {
    var t = grouped.get(shift.id);
    Object.keys(sum).forEach(function (key) { sum[key] += t[key]; });
    if (shift.status === 'CLOSED') {
      diffTotal += shift.cashDiff || 0;
      hasClosed = true;
    }
    return '<tr>' +
      '<td>Shift ' + shift.shiftNumber + (range.single ? '' : ' · ' + formatDateOnly(shift.openedAt).slice(0, 5)) + (shift.status === 'OPEN' ? ' <span class="badge badge-success">Aktif</span>' : '') + '</td>' +
      '<td>' + escapeHtml(shift.cashierName) + '</td>' +
      '<td class="num">' + formatRupiah(t.cash) + '</td>' +
      '<td class="num">' + formatRupiah(t.qr) + '</td>' +
      '<td class="num">' + formatRupiah(t.hutang) + '</td>' +
      '<td class="num">' + formatRupiah(t.coop) + '</td>' +
      '<td class="num">' + formatRupiah(t.consignment) + '</td>' +
      '<td class="num">' + formatRupiah(t.total) + '</td>' +
      '</tr>';
  });

  byId('shiftReportBody').innerHTML = rows.length
    ? rows.join('')
    : '<tr><td colspan="8" class="empty">Tidak ada shift pada periode ini.</td></tr>';

  byId('dailySummary').innerHTML =
    infoCard('Periode', periodLabel(range)) +
    infoCard('Total penjualan', formatRupiah(sum.total)) +
    infoCard('Cash', formatRupiah(sum.cash)) +
    infoCard('Transfer / QR', formatRupiah(sum.qr)) +
    infoCard('Hutang', formatRupiah(sum.hutang)) +
    infoCard('Omzet koperasi', formatRupiah(sum.coop)) +
    infoCard('Modal terjual', formatRupiah(sum.coopCost)) +
    infoCard('Laba koperasi', signedRupiah(sum.coopProfit)) +
    (sum.coopNoCost > 0 ? infoCard('Omzet tanpa modal', formatRupiah(sum.coopNoCost)) : '') +
    infoCard('Omzet titipan', formatRupiah(sum.consignment)) +
    infoCard('Untung titipan', formatRupiah(sum.consignProfit)) +
    infoCard('Hak penitip', formatRupiah(sum.consignPayable)) +
    infoCard('Total pendapatan koperasi', signedRupiah(sum.coopProfit + sum.consignProfit)) +
    infoCard('Jumlah transaksi', String(sum.count)) +
    infoCard('Selisih kas', hasClosed ? signedRupiah(diffTotal) : '-');
}

var PAYMENT_LABELS = { CASH: 'Cash', QR: 'Transfer / QR', HUTANG: 'Hutang' };
var CONSIGN_STATUS_LABELS = { ACTIVE: 'Aktif', CARRIED_OVER: 'Ditinggal', RETURNED: 'Diambil' };

function exportSalesCSV() {
  var range = currentReportRange();
  var selected = indexShifts(shiftsForReportDate());
  var rows = [];
  getData().transactions.forEach(function (trx) {
    var shift = selected.get(trx.shiftId);
    if (!shift) return;
    trx.items.forEach(function (line) {
      rows.push([
        formatDateTime(trx.timestamp),
        trx.id,
        shift ? 'Shift ' + shift.shiftNumber : '',
        shift ? shift.cashierName : '',
        PAYMENT_LABELS[trx.paymentMethod] || trx.paymentMethod,
        line.type === 'COOP' ? 'Koperasi' : 'Titipan',
        line.name,
        line.price,
        line.qty,
        line.price * line.qty,
        typeof line.cost === 'number' ? line.cost : '',
        typeof line.cost === 'number' ? (line.price - line.cost) * line.qty : '',
        trx.debtorName || ''
      ]);
    });
  });
  if (!rows.length) {
    showToast('Tidak ada transaksi pada periode ini.', true);
    return;
  }
  var fileSuffix = range.single ? range.from : range.from + '_sd_' + range.to;
  var sheetName = range.single ? 'Penjualan ' + range.from : 'Penjualan ' + range.from.slice(5) + ' sd ' + range.to.slice(5);
  exportXLSX('mahoni-penjualan-' + fileSuffix + '.xlsx', sheetName, [
    { header: 'Waktu', width: 19 },
    { header: 'ID Transaksi', width: 24 },
    { header: 'Shift', width: 10 },
    { header: 'Kasir', width: 16 },
    { header: 'Metode Bayar', width: 15 },
    { header: 'Jenis', width: 12 },
    { header: 'Barang', width: 30 },
    { header: 'Harga', width: 14, type: 'money' },
    { header: 'Qty', width: 8, type: 'count', total: true },
    { header: 'Subtotal', width: 16, type: 'money', total: true },
    { header: 'Modal / Harga Setor', width: 19, type: 'money' },
    { header: 'Laba Koperasi', width: 16, type: 'money', total: true },
    { header: 'Pembeli', width: 20 }
  ], rows);
}

function exportDebtCSV() {
  var index = indexShifts(getData().shifts);
  var rows = debtTransactions().map(function (trx) {
    return [
      trx.debtorName,
      trx.memberNo || '',
      trx.debtorNote || '',
      formatDateTime(trx.timestamp),
      shiftLabelOf(trx.shiftId, index),
      trx.totalAmount,
      trx.debtStatus === 'LUNAS' ? 'Lunas' : 'Belum Lunas',
      trx.paidAt ? formatDateTime(trx.paidAt) : ''
    ];
  });
  if (!rows.length) {
    showToast('Belum ada data hutang.', true);
    return;
  }
  exportXLSX('mahoni-hutang-' + todayDate() + '.xlsx', 'Hutang', [
    { header: 'Nama', width: 24 },
    { header: 'No. Member', width: 14 },
    { header: 'Catatan', width: 26 },
    { header: 'Tanggal', width: 19 },
    { header: 'Shift', width: 10 },
    { header: 'Nominal', width: 16, type: 'money', total: true },
    { header: 'Status', width: 14 },
    { header: 'Tanggal Lunas', width: 19 }
  ], rows);
}

function exportConsignmentCSV() {
  var rows = getData().consignmentItems.map(function (item) {
    var known = typeof item.costPrice === 'number';
    return [
      item.depositorName,
      item.itemName,
      item.price,
      known ? item.costPrice : '',
      known ? item.price - item.costPrice : '',
      item.initialQty,
      item.soldQty,
      item.soldQty * item.price,
      known ? item.soldQty * item.costPrice : '',
      known ? consignPaidAmount(item) : '',
      known ? consignOwed(item) : '',
      known ? item.soldQty * (item.price - item.costPrice) : '',
      item.returnedQty,
      item.status === 'CARRIED_OVER' ? consignRemaining(item) : 0,
      consignRemaining(item),
      CONSIGN_STATUS_LABELS[item.status] || item.status,
      !known || item.soldQty === 0 ? '' : consignUnpaidQty(item) > 0 ? 'Belum dibayar' : 'Lunas'
    ];
  });
  if (!rows.length) {
    showToast('Belum ada data titipan.', true);
    return;
  }
  exportXLSX('mahoni-titipan-' + todayDate() + '.xlsx', 'Titipan', [
    { header: 'Penitip', width: 18 },
    { header: 'Barang', width: 28 },
    { header: 'Harga Jual', width: 14, type: 'money' },
    { header: 'Harga Setor', width: 14, type: 'money' },
    { header: 'Untung/Unit', width: 14, type: 'money' },
    { header: 'Jumlah Awal', width: 12, type: 'count', total: true },
    { header: 'Terjual', width: 10, type: 'count', total: true },
    { header: 'Nilai Terjual', width: 16, type: 'money', total: true },
    { header: 'Hak Penitip', width: 16, type: 'money', total: true },
    { header: 'Sudah Dibayar', width: 16, type: 'money', total: true },
    { header: 'Belum Dibayar', width: 16, type: 'money', total: true },
    { header: 'Untung Koperasi', width: 17, type: 'money', total: true },
    { header: 'Diambil', width: 10, type: 'count', total: true },
    { header: 'Ditinggal', width: 11, type: 'count', total: true },
    { header: 'Sisa', width: 8, type: 'count', total: true },
    { header: 'Status', width: 13 },
    { header: 'Status Bayar', width: 15 }
  ], rows);
}

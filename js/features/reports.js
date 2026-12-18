'use strict';

function renderReports() {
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
      '<td>Shift ' + shift.shiftNumber + (shift.status === 'OPEN' ? ' <span class="badge badge-success">Aktif</span>' : '') + '</td>' +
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
    : '<tr><td colspan="8" class="empty">Tidak ada shift pada tanggal ini.</td></tr>';

  byId('dailySummary').innerHTML =
    infoCard('Total penjualan', formatRupiah(sum.total)) +
    infoCard('Cash', formatRupiah(sum.cash)) +
    infoCard('Transfer / QR', formatRupiah(sum.qr)) +
    infoCard('Hutang', formatRupiah(sum.hutang)) +
    infoCard('Omzet koperasi', formatRupiah(sum.coop)) +
    infoCard('Omzet titipan', formatRupiah(sum.consignment)) +
    infoCard('Untung titipan', formatRupiah(sum.consignProfit)) +
    infoCard('Hak penitip', formatRupiah(sum.consignPayable)) +
    infoCard('Jumlah transaksi', String(sum.count)) +
    infoCard('Selisih kas', hasClosed ? signedRupiah(diffTotal) : '-');
}

function exportSalesCSV() {
  var date = byId('reportDate').value;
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
        trx.paymentMethod,
        line.type === 'COOP' ? 'Koperasi' : 'Titipan',
        line.name,
        line.price,
        line.qty,
        line.price * line.qty,
        trx.debtorName || ''
      ]);
    });
  });
  if (!rows.length) {
    showToast('Tidak ada transaksi pada tanggal ini.', true);
    return;
  }
  exportCSV(
    'mahoni-penjualan-' + date + '.csv',
    ['Waktu', 'ID Transaksi', 'Shift', 'Kasir', 'Metode Bayar', 'Jenis', 'Barang', 'Harga', 'Qty', 'Subtotal', 'Pembeli'],
    rows
  );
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
  exportCSV('mahoni-hutang-' + todayDate() + '.csv', ['Nama', 'No. Member', 'Catatan', 'Tanggal', 'Shift', 'Nominal', 'Status', 'Tanggal Lunas'], rows);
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
      known ? item.soldQty * (item.price - item.costPrice) : '',
      item.returnedQty,
      item.status === 'CARRIED_OVER' ? consignRemaining(item) : 0,
      consignRemaining(item),
      item.status
    ];
  });
  if (!rows.length) {
    showToast('Belum ada data titipan.', true);
    return;
  }
  exportCSV(
    'mahoni-titipan-' + todayDate() + '.csv',
    ['Penitip', 'Barang', 'Harga Jual', 'Harga Setor', 'Untung/Unit', 'Jumlah Awal', 'Terjual', 'Nilai Terjual', 'Hak Penitip', 'Untung Koperasi', 'Diambil', 'Ditinggal', 'Sisa', 'Status'],
    rows
  );
}

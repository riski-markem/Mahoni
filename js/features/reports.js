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

var REPORT_LOGO_URL = 'icons/logo-koperasi.jpg';
var MONTHLY_SECTIONS = [
  { key: 'MINUMAN', label: 'Minuman', costLabel: 'Modal', profitLabel: 'Laba' },
  { key: 'MAKANAN', label: 'Makanan', costLabel: 'Modal', profitLabel: 'Laba' },
  { key: 'ROKOK', label: 'Rokok', costLabel: 'Modal', profitLabel: 'Laba' },
  { key: 'TITIPAN', label: 'Titipan', costLabel: 'Setor Penitip', profitLabel: 'Untung Koperasi' }
];

function monthlyReportLabel(range) {
  var parts = range.from.split('-');
  return new Date(Number(parts[0]), Number(parts[1]) - 1, 1).toLocaleString('id-ID', { month: 'long', year: 'numeric' });
}

function monthlyReportData() {
  var dateInput = byId('reportDate');
  var range = periodRange('MONTH', dateInput ? dateInput.value : '');
  var shifts = getData().shifts.filter(function (shift) {
    var day = shift.openedAt.slice(0, 10);
    return day >= range.from && day <= range.to;
  });
  var selected = indexShifts(shifts);
  var totals = emptyShiftTotals();
  var grouped = totalsForShifts(shifts.map(function (shift) { return shift.id; }));
  grouped.forEach(function (t) {
    Object.keys(totals).forEach(function (key) { totals[key] += t[key]; });
  });

  var sections = {};
  MONTHLY_SECTIONS.forEach(function (section) {
    sections[section.key] = { meta: section, map: new Map(), noCost: 0 };
  });

  getData().transactions.forEach(function (trx) {
    if (!selected.has(trx.shiftId)) return;
    trx.items.forEach(function (line) {
      var key = 'TITIPAN';
      if (line.type === 'COOP') {
        var product = findRecord('cooperativeProducts', line.refId);
        key = product ? productCategory(product) : guessCategory(line.name);
      }
      var bucket = sections[key] || sections.MAKANAN;
      var id = line.type + ':' + line.refId;
      var row = bucket.map.get(id);
      if (!row) {
        row = { name: line.name, qty: 0, sales: 0, cost: 0, profit: 0 };
        bucket.map.set(id, row);
      }
      var value = line.price * line.qty;
      row.qty += line.qty;
      row.sales += value;
      if (typeof line.cost === 'number') {
        row.cost += line.cost * line.qty;
        row.profit += (line.price - line.cost) * line.qty;
      } else {
        bucket.noCost += value;
      }
    });
  });

  var list = MONTHLY_SECTIONS.map(function (section) {
    var bucket = sections[section.key];
    var rows = Array.from(bucket.map.values()).sort(function (a, b) {
      return b.sales - a.sales;
    });
    var sum = { qty: 0, sales: 0, cost: 0, profit: 0 };
    rows.forEach(function (row) {
      Object.keys(sum).forEach(function (field) { sum[field] += row[field]; });
    });
    return { meta: section, rows: rows, sum: sum, noCost: bucket.noCost };
  });

  return {
    range: range,
    label: monthlyReportLabel(range),
    shiftCount: shifts.length,
    totals: totals,
    sections: list,
    noCost: list.reduce(function (acc, item) { return acc + (item.meta.key === 'TITIPAN' ? 0 : item.noCost); }, 0)
  };
}

function monthlySummaryRows(data) {
  var t = data.totals;
  return [
    ['Total penjualan', t.total],
    ['Penjualan cash', t.cash],
    ['Penjualan transfer / QR', t.qr],
    ['Penjualan hutang gajian', t.hutang],
    ['Omzet produk koperasi', t.coop],
    ['Modal terjual', t.coopCost],
    ['Laba produk koperasi', t.coopProfit],
    ['Omzet titipan', t.consignment],
    ['Hak penitip', t.consignPayable],
    ['Untung titipan', t.consignProfit],
    ['Total pendapatan koperasi', t.coopProfit + t.consignProfit]
  ];
}

function printMonthlyReport() {
  var data = monthlyReportData();
  if (!data.totals.count) {
    showToast('Tidak ada transaksi pada bulan ini.', true);
    return;
  }

  var summary = monthlySummaryRows(data).map(function (row, index, all) {
    var last = index === all.length - 1;
    return '<tr' + (last ? ' class="print-subtotal"' : '') + '><td>' + escapeHtml(row[0]) + '</td><td class="num">' + formatRupiah(row[1]) + '</td></tr>';
  }).join('');

  var sections = data.sections.filter(function (item) {
    return item.rows.length;
  }).map(function (item) {
    var body = item.rows.map(function (row, index) {
      return '<tr>' +
        '<td>' + (index + 1) + '</td>' +
        '<td>' + escapeHtml(row.name) + '</td>' +
        '<td class="num">' + row.qty + '</td>' +
        '<td class="num">' + formatRupiah(row.sales) + '</td>' +
        '<td class="num">' + formatRupiah(row.cost) + '</td>' +
        '<td class="num">' + formatRupiah(row.profit) + '</td>' +
        '</tr>';
    }).join('');
    return '<h2 class="print-section">' + escapeHtml(item.meta.label) + '</h2>' +
      '<table class="print-table"><thead><tr><th>No</th><th>Barang</th><th class="num">Terjual</th><th class="num">Omzet</th><th class="num">' + escapeHtml(item.meta.costLabel) + '</th><th class="num">' + escapeHtml(item.meta.profitLabel) + '</th></tr></thead>' +
      '<tbody>' + body +
      '<tr class="print-subtotal"><td></td><td>Subtotal ' + escapeHtml(item.meta.label) + '</td><td class="num">' + item.sum.qty + '</td><td class="num">' + formatRupiah(item.sum.sales) + '</td><td class="num">' + formatRupiah(item.sum.cost) + '</td><td class="num">' + formatRupiah(item.sum.profit) + '</td></tr>' +
      '</tbody></table>';
  }).join('');

  var note = data.noCost > 0
    ? '<p class="print-hint">Omzet ' + formatRupiah(data.noCost) + ' berasal dari produk yang modalnya belum diisi, sehingga tidak masuk perhitungan laba.</p>'
    : '';

  printDocument(
    '<section class="print-doc">' +
    '<header class="print-head print-brand">' +
    '<img class="print-logo" src="' + REPORT_LOGO_URL + '" alt="">' +
    '<div><h1>Laporan Penjualan Bulanan</h1><p>' + escapeHtml(ORG_NAME) + ' · ' + escapeHtml(APP_NAME) + '</p></div>' +
    '</header>' +
    '<dl class="print-meta">' +
    '<div><dt>Periode</dt><dd>' + escapeHtml(data.label) + '</dd></div>' +
    '<div><dt>Tanggal</dt><dd>' + periodLabel(data.range) + '</dd></div>' +
    '<div><dt>Jumlah shift</dt><dd>' + data.shiftCount + '</dd></div>' +
    '<div><dt>Transaksi</dt><dd>' + data.totals.count + '</dd></div>' +
    '<div><dt>Dicetak</dt><dd>' + formatDateTime(toLocalISO()) + '</dd></div>' +
    '</dl>' +
    '<h2 class="print-section">Ringkasan</h2>' +
    '<table class="print-table print-summary"><tbody>' + summary + '</tbody></table>' +
    sections + note +
    '<div class="print-sign"><div><span>Kasir</span></div><div><span>Pengurus Koperasi</span></div></div>' +
    '</section>'
  );
}

function exportMonthlyReportXLSX() {
  var data = monthlyReportData();
  if (!data.totals.count) {
    showToast('Tidak ada transaksi pada bulan ini.', true);
    return;
  }
  var sheets = [{
    name: 'Ringkasan',
    columns: [{ header: 'Keterangan', width: 34 }, { header: data.label, width: 22, type: 'money' }],
    rows: [['Periode', periodLabel(data.range)], ['Jumlah shift', String(data.shiftCount)], ['Jumlah transaksi', String(data.totals.count)]].concat(monthlySummaryRows(data))
  }];
  data.sections.forEach(function (item) {
    sheets.push({
      name: item.meta.label,
      columns: [
        { header: 'Barang', width: 34 },
        { header: 'Terjual', width: 10, type: 'count', total: true },
        { header: 'Omzet', width: 16, type: 'money', total: true },
        { header: item.meta.costLabel, width: 18, type: 'money', total: true },
        { header: item.meta.profitLabel, width: 18, type: 'money', total: true }
      ],
      rows: item.rows.map(function (row) {
        return [row.name, row.qty, row.sales, row.cost, row.profit];
      })
    });
  });
  exportWorkbook('mahoni-laporan-bulanan-' + data.range.from.slice(0, 7) + '.xlsx', sheets);
}

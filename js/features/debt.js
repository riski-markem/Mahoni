'use strict';

function debtPeriodRange() {
  var periodInput = byId('debtPeriod');
  var period = periodInput ? periodInput.value : 'ALL';
  if (period !== 'WEEK' && period !== 'MONTH') return null;
  var dateInput = byId('debtDate');
  return periodRange(period, dateInput && dateInput.value ? dateInput.value : todayDate());
}

function debtTransactions() {
  var range = debtPeriodRange();
  return getData().transactions.filter(function (trx) {
    if (trx.paymentMethod !== 'HUTANG') return false;
    if (!range) return true;
    var day = trx.timestamp.slice(0, 10);
    return day >= range.from && day <= range.to;
  }).sort(function (a, b) {
    return a.timestamp < b.timestamp ? 1 : -1;
  });
}

function shiftLabelOf(shiftId, index) {
  var shift = index ? index.get(shiftId) : findShift(shiftId);
  return shift ? 'Shift ' + shift.shiftNumber : '-';
}

function debtorLabel(trx) {
  return trx.memberNo ? trx.debtorName + ' · ' + trx.memberNo : trx.debtorName;
}

function debtorSubline(trx) {
  var parts = [trx.memberNo, trx.debtorNote].filter(Boolean);
  return parts.length ? '<br><small>' + escapeHtml(parts.join(' · ')) + '</small>' : '';
}

function renderDebts() {
  var all = debtTransactions();
  var index = indexShifts(getData().shifts);
  var filter = byId('debtFilter').value;
  var rows = all.filter(function (trx) {
    if (filter === 'UNPAID') return trx.debtStatus !== 'LUNAS';
    if (filter === 'PAID') return trx.debtStatus === 'LUNAS';
    return true;
  });

  var range = debtPeriodRange();
  var unpaidByName = Object.create(null);
  var unpaidTotal = 0;
  var paidTotal = 0;
  all.forEach(function (trx) {
    if (trx.debtStatus === 'LUNAS') {
      paidTotal += trx.totalAmount;
      return;
    }
    var label = debtorLabel(trx);
    unpaidByName[label] = (unpaidByName[label] || 0) + trx.totalAmount;
    unpaidTotal += trx.totalAmount;
  });
  var names = Object.keys(unpaidByName).sort();
  var periodLines = range
    ? summaryLine('Periode', periodLabel(range)) +
      summaryLine('Hutang tercatat', formatRupiah(unpaidTotal + paidTotal)) +
      summaryLine('Sudah lunas', formatRupiah(paidTotal))
    : '';
  byId('debtTotal').innerHTML = periodLines + (names.length
    ? names.map(function (name) { return summaryLine(name, formatRupiah(unpaidByName[name])); }).join('') +
      summaryLine('Total belum lunas', formatRupiah(unpaidTotal), true)
    : '');

  byId('debtBody').innerHTML = rows.length
    ? rows.map(function (trx) {
        var paid = trx.debtStatus === 'LUNAS';
        return '<tr>' +
          '<td>' + escapeHtml(trx.debtorName) + debtorSubline(trx) + '</td>' +
          '<td>' + formatDateTime(trx.timestamp) + '</td>' +
          '<td>' + shiftLabelOf(trx.shiftId, index) + '</td>' +
          '<td class="num">' + formatRupiah(trx.totalAmount) + '</td>' +
          '<td>' + (paid ? '<span class="badge badge-success">Lunas</span>' : '<span class="badge badge-danger">Belum lunas</span>') + '</td>' +
          '<td>' + (paid ? formatDateOnly(trx.paidAt) : '<button type="button" class="btn btn-small btn-primary" onclick="markDebtPaid(\'' + safeId(trx.id) + '\')">Tandai Lunas</button>') + '</td>' +
          '</tr>';
      }).join('')
    : '<tr><td colspan="6" class="empty">' + (range ? 'Tidak ada hutang pada periode ini.' : 'Tidak ada data hutang.') + '</td></tr>';
}

function markDebtPaid(id) {
  var trx = findRecord('transactions', id);
  if (!trx || trx.paymentMethod !== 'HUTANG' || trx.debtStatus === 'LUNAS') return;
  var original = JSON.stringify(trx);
  confirmAction('Tandai lunas', trx.debtorName + ' - ' + formatRupiah(trx.totalAmount) + '\nTransaksi ' + trx.id + ' ditandai lunas.', 'Tandai Lunas').then(async function (ok) {
    if (!canSave()) return;
    if (!ok) return;
    if (original !== JSON.stringify(findRecord('transactions', id))) return showToast('Data berubah. Periksa kembali.', true);
    var current = findRecord('transactions', id);
    if (!current) return;
    current.debtStatus = 'LUNAS';
    current.paidAt = toLocalISO();
    if (!await commitRecord('transactions', current)) return;
    renderActivePage();
    showToast('Hutang ' + current.debtorName + ' lunas.');
  });
}

function memberUnpaidTotal(memberId) {
  var total = 0;
  getData().transactions.forEach(function (trx) {
    if (trx.paymentMethod === 'HUTANG' && trx.memberId === memberId && trx.debtStatus !== 'LUNAS') {
      total += trx.totalAmount;
    }
  });
  return total;
}

function unpaidByMember(transactions) {
  var sums = new Map();
  transactions.forEach(function (trx) {
    if (trx.paymentMethod !== 'HUTANG' || trx.debtStatus === 'LUNAS') return;
    var previous = sums.has(trx.memberId) ? sums.get(trx.memberId) : 0;
    sums.set(trx.memberId, previous + trx.totalAmount);
  });
  return sums;
}

function memberRemainingLimit(member, unpaid) {
  if (!member || !member.limit) return null;
  if (unpaid === undefined) unpaid = memberUnpaidTotal(member.id);
  return Math.max(0, member.limit - unpaid);
}

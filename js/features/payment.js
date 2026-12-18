'use strict';

var paymentQuote = null;

function quoteFor(lines, shift) {
  return JSON.stringify([shift.id, lines.map(function (row) {
    return [row.type, row.refId, row.name, row.qty, row.price, row.cost, row.sub];
  })]);
}

// A missing acknowledgement must not turn into another sale on retry.
var pendingSaleId = null;
async function verifyPreviousSale() {
  var id = pendingSaleId;
  var ticket = cloud.session();
  setSaving(true);
  try {
    var recorded = await cloud.saleExists(id);
    if (ticket !== cloud.session() || id !== pendingSaleId) return;
    pendingSaleId = null;
    renderCart();
    if (recorded) {
      clearCart();
      showToast(id + ' sudah tersimpan. Jangan bayar ulang.');
    } else {
      showToast('Transaksi belum tercatat. Tinjau keranjang lalu tekan Bayar.');
    }
  } catch (err) {
    if (ticket === cloud.session()) showToast('Status ' + id + ' belum pasti. Periksa koneksi lalu tekan Cek status.', true);
  } finally {
    setSaving(false);
  }
}

function openPayment() {
  if (!canSave()) return;
  if (pendingSaleId) return verifyPreviousSale();
  if (!getActiveShift()) {
    showToast('Buka shift terlebih dahulu.', true);
    return;
  }
  if (!syncCart().length) {
    showToast('Keranjang masih kosong.', true);
    return;
  }
  resetPaymentFields();
  paymentQuote = quoteFor(syncCart(), getActiveShift());
  selectPayment('CASH');
  renderCart();
  byId('paySheet').hidden = false;
  document.body.classList.add('sheet-open');
}

function closePaymentSheet() {
  paymentQuote = null;
  revokePin();
  byId('debtPin').value = '';
  byId('paySheet').hidden = true;
  document.body.classList.remove('sheet-open');
}

function renderQuickCash(total) {
  var options = [];
  if (total > 0) {
    options.push(total);
    QUICK_CASH_STEPS.forEach(function (step) {
      var rounded = Math.ceil(total / step) * step;
      if (options.indexOf(rounded) === -1) options.push(rounded);
    });
  }
  byId('quickCash').innerHTML = options.slice(0, 4).map(function (amount, index) {
    return '<button type="button" class="chip" onclick="setQuickCash(' + amount + ')">' +
      (index === 0 ? 'Uang pas' : formatRupiah(amount)) + '</button>';
  }).join('');
}

function setQuickCash(amount) {
  setMoney('cashReceived', amount);
  calcChange();
}

function selectPayment(method) {
  uiState.payment = method;
  document.querySelectorAll('.pay-btn').forEach(function (btn) {
    btn.classList.toggle('is-active', btn.getAttribute('data-method') === method);
  });
  byId('cashFields').hidden = method !== 'CASH';
  byId('qrFields').hidden = method !== 'QR';
  byId('debtFields').hidden = method !== 'HUTANG';
  byId('changeRow').hidden = method !== 'CASH';
  calcChange();
}

function calcChange(total) {
  if (total === undefined) total = cartTotal(syncCart());
  var received = toAmount(byId('cashReceived').value);
  var row = byId('cashChange').parentElement;
  var label = row.firstElementChild;
  var short = received > 0 && received < total;
  row.classList.toggle('is-short', short);
  label.textContent = short ? 'Kurang' : 'Kembalian';
  byId('cashChange').textContent = formatRupiah(short ? total - received : Math.max(0, received - total));
}

function resetPaymentFields() {
  byId('cashReceived').value = '';
  byId('qrNote').value = '';
  byId('debtorNote').value = '';
  byId('memberSearch').value = '';
  byId('memberResults').innerHTML = '';
  byId('debtPin').value = '';
  uiState.debtMember = null;
  revokePin();
  uiState.pinFails = 0;
  renderDebtMember();
}

async function checkout() {
  if (!canSave() || !paymentQuote || byId('paySheet').hidden) return;
  var shift = getActiveShift();
  if (!shift) {
    showToast('Buka shift terlebih dahulu.', true);
    return;
  }
  var lines = syncCart();
  if (!lines.length) {
    showToast('Keranjang masih kosong.', true);
    return;
  }

  if (paymentQuote !== quoteFor(lines, shift)) {
    closePaymentSheet();
    renderActivePage();
    showToast('Harga, jumlah, atau shift berubah. Tinjau keranjang kembali.', true);
    return;
  }
  var data = getData();
  var total = cartTotal(lines);
  if (!Number.isSafeInteger(total) || total < 0) {
    showToast('Total transaksi tidak valid. Periksa harga dan jumlah barang.', true);
    return;
  }
  var method = uiState.payment;
  var trx = {
    id: generateId('TRX'),
    shiftId: shift.id,
    timestamp: toLocalISO(),
    paymentMethod: method,
    totalAmount: total,
    items: lines.map(function (line) {
      var entry = { type: line.type, refId: line.refId, name: line.name, price: line.price, qty: line.qty };
      if (line.type === 'CONSIGNMENT' && typeof line.cost === 'number') entry.cost = line.cost;
      return entry;
    })
  };

  if (method === 'CASH') {
    var received = toAmount(byId('cashReceived').value);
    if (received < total) {
      showToast('Uang diterima kurang dari total tagihan.', true);
      byId('cashReceived').focus();
      return;
    }
    trx.cashReceived = received;
    trx.changeAmount = received - total;
  } else if (method === 'QR') {
    trx.paymentNote = byId('qrNote').value.trim();
  } else {
    var member = findMember(uiState.debtMember);
    if (!member) {
      showToast('Pilih member untuk transaksi hutang.', true);
      byId('memberSearch').focus();
      return;
    }
    if (member.status === 'INACTIVE') {
      showToast('Member nonaktif tidak bisa berhutang.', true);
      return;
    }
    if (!pinVerifiedFor(member)) {
      revokePin();
      renderDebtMember();
      showToast('Verifikasi PIN member terlebih dahulu.', true);
      byId('debtPin').focus();
      return;
    }
    var remainingLimit = memberRemainingLimit(member);
    if (remainingLimit !== null && total > remainingLimit) {
      showToast('Melebihi plafon. Sisa plafon ' + formatRupiah(remainingLimit) + '.', true);
      return;
    }
    trx.memberId = member.id;
    trx.memberNo = member.memberNo;
    trx.debtorName = member.name;
    trx.debtorNote = byId('debtorNote').value.trim();
    trx.debtStatus = 'BELUM_LUNAS';
    trx.paidAt = null;
  }

  // Siapkan perubahan tanpa mengurangi stok atau mencatat penjualan sebelum konfirmasi.
  var draft = Object.assign({}, data, {
    cooperativeProducts: data.cooperativeProducts.slice(),
    consignmentItems: data.consignmentItems.slice(),
    transactions: data.transactions.concat(trx)
  });
  for (var line of lines) {
    var coop = line.type === 'COOP';
    var list = coop ? draft.cooperativeProducts : draft.consignmentItems;
    var index = list.findIndex(function (row) { return row.id === line.refId; });
    if (index < 0 || !Number.isSafeInteger(line.qty) || line.qty < 1) return;
    var item = Object.assign({}, list[index]);
    if (coop) {
      if (item.stock < line.qty) return;
      item.stock -= line.qty;
    } else {
      if (!isConsignSellable(item) || consignRemaining(item) < line.qty) return;
      item.soldQty += line.qty;
      if (item.status === 'CARRIED_OVER') item.carriedOverQty = consignRemaining(item);
    }
    list[index] = item;
  }
  var ticket = cloud.session();
  if (!await commit(draft)) {
    if (ticket !== cloud.session() || !getActiveShift() || getActiveShift().id !== shift.id) return;
    pendingSaleId = trx.id;
    renderCart();
    closePaymentSheet();
    resetPaymentFields();
    if (cloud.canWrite()) await verifyPreviousSale();
    return;
  }
  uiState.cart = [];
  resetPaymentFields();
  closePaymentSheet();
  renderActivePage();
  showToast(method === 'CASH' && trx.changeAmount > 0
    ? trx.id + ' selesai. Kembalian ' + formatRupiah(trx.changeAmount)
    : trx.id + ' selesai.');
}

function searchMembers() {
  var query = byId('memberSearch').value.trim().toLowerCase();
  var box = byId('memberResults');
  if (!query) {
    box.innerHTML = '';
    return;
  }
  var matches = getData().members.filter(function (member) {
    return [member.name, member.memberNo].join(' ').toLowerCase().indexOf(query) !== -1;
  }).sort(function (a, b) {
    return a.name.toLowerCase() < b.name.toLowerCase() ? -1 : 1;
  }).slice(0, 6);
  box.innerHTML = matches.length
    ? matches.map(function (member) {
        var inactive = member.status === 'INACTIVE';
        return '<button type="button" class="member-option"' + (inactive ? ' disabled' : '') + ' onclick="pickMember(\'' + safeId(member.id) + '\')">' +
          '<strong>' + escapeHtml(member.name) + '</strong>' +
          '<span>' + escapeHtml(member.memberNo) + ' · ' + escapeHtml(member.foundation) + (inactive ? ' · Nonaktif' : '') + '</span></button>';
      }).join('')
    : '<div class="empty">Member tidak ditemukan. Daftarkan dulu di menu Member.</div>';
}

function pickMember(id) {
  var member = findMember(id);
  if (!member || member.status === 'INACTIVE') return;
  uiState.debtMember = member.id;
  revokePin();
  uiState.pinFails = 0;
  byId('memberSearch').value = '';
  byId('memberResults').innerHTML = '';
  byId('debtPin').value = '';
  renderDebtMember();
  byId('debtPin').focus();
}

function clearPickedMember() {
  uiState.debtMember = null;
  revokePin();
  uiState.pinFails = 0;
  byId('debtPin').value = '';
  renderDebtMember();
  byId('memberSearch').focus();
}

function renderDebtMember() {
  var member = findMember(uiState.debtMember);
  if (uiState.debtVerified && !pinVerifiedFor(member)) revokePin();
  byId('memberSearchWrap').hidden = !!member;
  byId('memberPicked').hidden = !member;
  if (!member) {
    byId('memberPickedInfo').innerHTML = '';
    return;
  }
  var remaining = memberRemainingLimit(member);
  byId('memberPickedInfo').innerHTML =
    '<strong>' + escapeHtml(member.name) + '</strong>' +
    '<span>' + escapeHtml(member.memberNo) + ' · ' + escapeHtml(member.foundation) + '</span>' +
    '<span>Sisa plafon: ' + (remaining === null ? 'Tanpa batas' : formatRupiah(remaining)) + '</span>';
  byId('debtPinRow').hidden = uiState.debtVerified;
  byId('debtVerified').hidden = !uiState.debtVerified;
}

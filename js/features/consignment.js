'use strict';

const CONSIGN_MARGIN_PERCENT = 10;

function consignCoopShare(price) {
  return Math.round(price * CONSIGN_MARGIN_PERCENT / 100);
}

function consignRemaining(item) {
  return Math.max(0, item.initialQty - item.soldQty - item.returnedQty);
}

function isConsignSellable(item) {
  return item.status !== 'RETURNED' && consignRemaining(item) > 0;
}

var showDepositorArchive = false;

function consignUnpaidQty(item) {
  if (typeof item.costPrice !== 'number') return 0;
  return Math.max(0, item.soldQty - (item.paidQty || 0));
}

function consignOwed(item) {
  return consignUnpaidQty(item) * (item.costPrice || 0);
}

function consignPaidAmount(item) {
  if (typeof item.costPrice !== 'number') return 0;
  return Math.min(item.soldQty, item.paidQty || 0) * item.costPrice;
}

function isConsignSettled(item) {
  return !isConsignSellable(item) && consignUnpaidQty(item) === 0;
}

function consignPaymentBadge(item) {
  if (consignUnpaidQty(item) > 0) return '<span class="badge badge-warning">Belum dibayar</span>';
  if (item.soldQty > 0) return '<span class="badge badge-success">Lunas</span>';
  return '';
}

function updateConsignProfit() {
  var price = toAmount(byId('consignPrice').value);
  var share = consignCoopShare(price);
  var node = byId('consignProfit');
  node.textContent = formatRupiah(share);
  node.classList.toggle('is-positive', share > 0);
  byId('consignPayout').textContent = formatRupiah(price - share);
}

function matchDepositor(name) {
  var key = name.toLowerCase();
  var known = getData().consignmentItems.find(function (item) {
    return item.depositorName.toLowerCase() === key;
  });
  return known ? known.depositorName : name;
}

async function saveConsignment(event) {
  event.preventDefault();
  if (!canSave()) return;
  var depositor = matchDepositor(byId('depositorName').value.trim());
  var itemName = byId('consignItemName').value.trim();
  var category = byId('consignCategory').value === 'MINUMAN' ? 'MINUMAN' : 'MAKANAN';
  var price = toAmount(byId('consignPrice').value);
  var qty = toAmount(byId('consignQty').value);
  if (!depositor || !itemName || price < 1 || qty < 1) {
    showToast('Lengkapi nama penitip, barang, harga jual, dan jumlah.', true);
    return;
  }
  var data = getData();
  var editingId = byId('consignId').value;
  if (editingId && !editStillCurrent('consign', findRecord('consignmentItems', editingId))) return;
  var fields = {
    depositorName: depositor,
    itemName: itemName,
    category: category,
    price: price,
    costPrice: price - consignCoopShare(price),
    initialQty: qty
  };
  if (editingId) {
    var existing = findConsignment(editingId);
    if (!existing) {
      resetConsignForm();
      showToast('Titipan tidak ditemukan.', true);
      return;
    }
    var used = existing.soldQty + existing.returnedQty;
    if (qty < used) {
      showToast('Jumlah awal tidak boleh kurang dari ' + used + ' (sudah terjual atau diambil).', true);
      byId('consignQty').focus();
      return;
    }
    Object.assign(existing, fields);
    if (existing.status === 'CARRIED_OVER') existing.carriedOverQty = consignRemaining(existing);
    applyPhotoChange(existing, uiState.photos.consign);
  } else {
    var created = Object.assign({ id: generateId('TTP') }, fields, {
      soldQty: 0,
      returnedQty: 0,
      carriedOverQty: 0,
      status: 'ACTIVE',
      createdAt: toLocalISO()
    });
    applyPhotoChange(created, uiState.photos.consign);
    data.consignmentItems.push(created);
  }
  var saved = editingId && uiState.photos.consign === undefined
    ? await commitRecord('consignmentItems', existing) : await commit();
  if (!saved) return;
  resetConsignForm();
  renderActivePage();
  setConsignView('list');
  showToast('Titipan ' + itemName + (editingId ? ' diperbarui.' : ' dari ' + depositor + ' disimpan.'));
}

function resetConsignForm() {
  resetEntryForm('consign', 'Input Barang Titipan', 'Simpan Titipan');
  updateConsignProfit();
}

function cancelEditConsign() {
  resetConsignForm();
  setConsignView('list');
}

function editConsignment(id) {
  var item = findConsignment(id);
  if (!item) return;
  rememberEdit('consign', item);
  byId('consignId').value = item.id;
  byId('depositorName').value = item.depositorName;
  byId('consignItemName').value = item.itemName;
  byId('consignCategory').value = consignCategory(item);
  setMoney('consignPrice', item.price);
  setMoney('consignQty', item.initialQty);
  showEditControls('consign', 'Ubah Barang Titipan', item.photo);
  updateConsignProfit();
  setConsignView('form');
}

function consignStatusBadge(item) {
  if (item.status === 'RETURNED') return '<span class="badge badge-muted">Diambil sisanya</span>';
  if (consignRemaining(item) === 0) return '<span class="badge badge-success">Habis terjual</span>';
  if (item.status === 'CARRIED_OVER') return '<span class="badge badge-warning">Ditinggal / lanjut</span>';
  return '<span class="badge badge-consign">Aktif</span>';
}

function consignUnitProfit(item) {
  return typeof item.costPrice === 'number' ? item.price - item.costPrice : null;
}

function renderConsignments() {
  var data = getData();
  var filter = byId('consignFilter').value;
  var rows = data.consignmentItems.slice().reverse().filter(function (item) {
    var query = byId('consignQuery').value.trim().toLowerCase();
    if (!(item.itemName + ' ' + item.depositorName).toLowerCase().includes(query)) return false;
    if (filter === 'ACTIVE') return isConsignSellable(item);
    if (filter === 'UNPAID') return consignUnpaidQty(item) > 0;
    if (filter === 'DONE') return isConsignSettled(item);
    return true;
  });

  byId('consignList').innerHTML = rows.length
    ? rows.map(function (item) {
        var remaining = consignRemaining(item);
        var unitProfit = consignUnitProfit(item);
        var thumb = stockThumbnail(item.photo, item.itemName);
        var actions = '<div class="stock-actions">' +
          '<button type="button" class="btn btn-small btn-ghost" onclick="editConsignment(\'' + safeId(item.id) + '\')">Ubah</button>' +
          (consignUnpaidQty(item) > 0
            ? '<button type="button" class="btn btn-small btn-primary" onclick="payConsignment(\'' + safeId(item.id) + '\')">Bayar</button>'
            : '') +
          (isConsignSellable(item)
            ? '<button type="button" class="btn btn-small btn-ghost" onclick="takeRemaining(\'' + safeId(item.id) + '\')">Ambil Sisa</button>' +
              '<button type="button" class="btn btn-small btn-ghost" onclick="carryOver(\'' + safeId(item.id) + '\')">Tinggal</button>'
            : '') +
          '</div>';
        return '<article class="stock-card">' +
          '<div class="stock-main">' + thumb +
          '<div class="stock-info"><span class="stock-name">' + escapeHtml(item.itemName) + '</span>' +
          '<span class="stock-meta">Penitip: ' + escapeHtml(item.depositorName) + '</span>' +
          '<span class="stock-meta"><span class="badge badge-muted">' + CATEGORY_LABELS[consignCategory(item)] + '</span>' + consignStatusBadge(item) + consignPaymentBadge(item) + '</span></div>' +
          '<div class="stock-qty"><strong>' + remaining + '</strong><span>Sisa</span></div></div>' +
          '<dl class="stat-grid">' +
          statCell('Harga jual', formatRupiah(item.price)) +
          statCell('Harga setor', unitProfit === null ? '-' : formatRupiah(item.costPrice)) +
          statCell('Untung/unit', unitProfit === null ? '-' : formatRupiah(unitProfit)) +
          statCell('Awal / Terjual', item.initialQty + ' / ' + item.soldQty) +
          statCell('Belum dibayar', formatRupiah(consignOwed(item))) +
          statCell('Sudah dibayar', formatRupiah(consignPaidAmount(item))) +
          '</dl>' + actions + '</article>';
      }).join('')
    : '<div class="empty">Belum ada data titipan.</div>';

  renderNameOptions('depositorList', data.consignmentItems.map(function (row) { return row.depositorName; }));

  var grouped = Object.create(null);
  data.consignmentItems.forEach(function (item) {
    var key = item.depositorName;
    if (!grouped[key]) grouped[key] = { sold: 0, value: 0, owed: 0, paid: 0, profit: 0, returned: 0, carried: 0, live: 0, unpaidItems: 0 };
    var group = grouped[key];
    group.sold += item.soldQty;
    group.value += item.soldQty * item.price;
    group.owed += consignOwed(item);
    group.paid += consignPaidAmount(item);
    if (consignUnpaidQty(item) > 0) group.unpaidItems += 1;
    if (typeof item.costPrice === 'number') group.profit += item.soldQty * (item.price - item.costPrice);
    group.returned += item.returnedQty;
    if (item.status === 'CARRIED_OVER') group.carried += consignRemaining(item);
    if (isConsignSellable(item)) group.live += consignRemaining(item);
  });

  var names = Object.keys(grouped).sort(function (a, b) {
    return (grouped[b].owed - grouped[a].owed) || (a < b ? -1 : a > b ? 1 : 0);
  });
  var archived = names.filter(function (name) { return grouped[name].owed === 0 && grouped[name].live === 0; });
  var visible = showDepositorArchive ? names : names.filter(function (name) { return archived.indexOf(name) === -1; });

  var toggle = archived.length
    ? '<button type="button" class="btn btn-small btn-ghost" onclick="toggleDepositorArchive()">' +
      (showDepositorArchive ? 'Sembunyikan arsip' : 'Tampilkan arsip (' + archived.length + ')') + '</button>'
    : '';

  byId('consignSummaryList').innerHTML = toggle + (visible.length
    ? visible.map(function (name) {
        var g = grouped[name];
        return '<article class="stock-card">' +
          '<div class="stock-main"><div class="stock-info"><span class="stock-name">' + escapeHtml(name) + '</span>' +
          '<span class="stock-meta">' + (g.owed > 0
            ? '<span class="badge badge-warning">Belum dibayar</span>'
            : g.live > 0 ? '<span class="badge badge-consign">Barang masih dijual</span>' : '<span class="badge badge-success">Lunas</span>') +
          '</span></div></div>' +
          '<dl class="stat-grid">' +
          statCell('Belum dibayar', formatRupiah(g.owed)) +
          statCell('Sudah dibayar', formatRupiah(g.paid)) +
          statCell('Terjual', g.sold) +
          statCell('Nilai terjual', formatRupiah(g.value)) +
          statCell('Untung koperasi', formatRupiah(g.profit)) +
          statCell('Sisa dijual', g.live) +
          statCell('Diambil / Ditinggal', g.returned + ' / ' + g.carried) +
          '</dl>' +
          (g.owed > 0
            ? '<div class="stock-actions"><button type="button" class="btn btn-small btn-primary" onclick="payDepositorBy(\'' + depositorToken(name) + '\')">Bayar Penitip</button></div>'
            : '') +
          '</article>';
      }).join('')
    : '<div class="empty">Tidak ada penitip yang perlu diurus.</div>');
}

function toggleDepositorArchive() {
  showDepositorArchive = !showDepositorArchive;
  renderConsignments();
}

function depositorToken(name) {
  return encodeURIComponent(name).replace(/'/g, '%27');
}

function payDepositorBy(token) {
  var name = decodeURIComponent(token);
  var items = getData().consignmentItems.filter(function (item) {
    return item.depositorName === name && consignUnpaidQty(item) > 0;
  });
  if (!items.length) {
    showToast('Tidak ada hak penitip yang belum dibayar.', true);
    return;
  }
  settleConsignments(name, items);
}

function payConsignment(id) {
  var item = findConsignment(id);
  if (!item || consignUnpaidQty(item) < 1) return;
  settleConsignments(item.depositorName, [item]);
}

function settleConsignments(name, items) {
  var ids = items.map(function (item) { return item.id; });
  var snapshot = JSON.stringify(items);
  var total = items.reduce(function (sum, item) { return sum + consignOwed(item); }, 0);
  confirmAction('Bayar penitip', name + '\n' + items.length + ' barang terjual belum dibayar.\nTotal dibayar: ' + formatRupiah(total), 'Bayar').then(async function (ok) {
    if (!canSave()) return;
    if (!ok) return;
    var current = ids.map(findConsignment).filter(Boolean);
    if (current.length !== ids.length || JSON.stringify(current) !== snapshot) {
      showToast('Data berubah. Periksa kembali.', true);
      return;
    }
    var at = toLocalISO();
    current.forEach(function (item) {
      var qty = consignUnpaidQty(item);
      item.payments = (item.payments || []).concat({ at: at, qty: qty, amount: qty * item.costPrice });
      item.paidQty = item.soldQty;
    });
    var saved = current.length === 1 ? await commitRecord('consignmentItems', current[0]) : await commit();
    if (!saved) return;
    renderActivePage();
    showToast('Pembayaran ' + formatRupiah(total) + ' untuk ' + name + ' tercatat.');
  });
}

function findConsignment(id) {
  return findRecord('consignmentItems', id);
}

function takeRemaining(id) {
  var item = findConsignment(id);
  if (!item) return;
  var original = JSON.stringify(item);
  var remaining = consignRemaining(item);
  if (remaining < 1) return;
  openModal({
    title: 'Ambil sisa titipan',
    message: item.depositorName + ' - ' + item.itemName + '\nSisa tersedia: ' + remaining +
      '. Berapa unit yang diambil kembali? Sisanya tetap dijual di sesi berikutnya.',
    confirmLabel: 'Simpan',
    input: { min: 0, max: remaining, value: remaining }
  }).then(async function (taken) {
    if (!canSave()) return;
    if (taken === null) return;
    if (original !== JSON.stringify(findConsignment(id))) return showToast('Data berubah. Periksa kembali.', true);
    var current = findConsignment(id);
    if (!current) return;
    var left = consignRemaining(current);
    var qty = Math.min(taken, left);
    current.returnedQty += qty;
    var rest = left - qty;
    if (rest === 0) {
      current.status = 'RETURNED';
      current.carriedOverQty = 0;
    } else {
      current.status = 'CARRIED_OVER';
      current.carriedOverQty = rest;
    }
    if (!await commitRecord('consignmentItems', current)) return;
    renderActivePage();
    showToast(rest === 0 ? 'Sisa titipan diambil penitip.' : qty + ' unit diambil, ' + rest + ' unit ditinggal.');
  });
}

function carryOver(id) {
  var item = findConsignment(id);
  if (!item) return;
  var original = JSON.stringify(item);
  var remaining = consignRemaining(item);
  if (remaining < 1) return;
  confirmAction('Tinggalkan sisa titipan', item.depositorName + ' - ' + item.itemName + '\n' + remaining + ' unit tetap dijual di sesi berikutnya.', 'Tinggalkan').then(async function (ok) {
    if (!canSave()) return;
    if (!ok) return;
    if (original !== JSON.stringify(findConsignment(id))) return showToast('Data berubah. Periksa kembali.', true);
    var current = findConsignment(id);
    if (!current) return;
    current.status = 'CARRIED_OVER';
    current.carriedOverQty = consignRemaining(current);
    if (!await commitRecord('consignmentItems', current)) return;
    renderActivePage();
    showToast('Sisa titipan ditinggal untuk sesi berikutnya.');
  });
}

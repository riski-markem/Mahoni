'use strict';

function consignRemaining(item) {
  return Math.max(0, item.initialQty - item.soldQty - item.returnedQty);
}

function isConsignSellable(item) {
  return item.status !== 'RETURNED' && consignRemaining(item) > 0;
}

function updateConsignProfit() {
  var profit = toAmount(byId('consignPrice').value) - toAmount(byId('consignCost').value);
  var node = byId('consignProfit');
  node.textContent = formatRupiah(profit);
  node.classList.toggle('is-positive', profit > 0);
  node.classList.toggle('is-negative', profit < 0);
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
  var cost = toAmount(byId('consignCost').value);
  var qty = toAmount(byId('consignQty').value);
  if (!depositor || !itemName || qty < 1) {
    showToast('Lengkapi nama penitip, barang, dan jumlah.', true);
    return;
  }
  if (cost > price) {
    showToast('Harga setor tidak boleh lebih besar dari harga jual.', true);
    byId('consignCost').focus();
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
    costPrice: cost,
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
  if (typeof item.costPrice === 'number') setMoney('consignCost', item.costPrice);
  else byId('consignCost').value = '';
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
    var active = isConsignSellable(item);
    if (filter === 'ACTIVE') return active;
    if (filter === 'DONE') return !active;
    return true;
  });

  byId('consignList').innerHTML = rows.length
    ? rows.map(function (item) {
        var remaining = consignRemaining(item);
        var unitProfit = consignUnitProfit(item);
        var thumb = stockThumbnail(item.photo, item.itemName);
        var actions = '<div class="stock-actions">' +
          '<button type="button" class="btn btn-small btn-ghost" onclick="editConsignment(\'' + safeId(item.id) + '\')">Ubah</button>' +
          (isConsignSellable(item)
            ? '<button type="button" class="btn btn-small btn-ghost" onclick="takeRemaining(\'' + safeId(item.id) + '\')">Ambil Sisa</button>' +
              '<button type="button" class="btn btn-small btn-ghost" onclick="carryOver(\'' + safeId(item.id) + '\')">Tinggal</button>'
            : '') +
          '</div>';
        return '<article class="stock-card">' +
          '<div class="stock-main">' + thumb +
          '<div class="stock-info"><span class="stock-name">' + escapeHtml(item.itemName) + '</span>' +
          '<span class="stock-meta">Penitip: ' + escapeHtml(item.depositorName) + '</span>' +
          '<span class="stock-meta"><span class="badge badge-muted">' + CATEGORY_LABELS[consignCategory(item)] + '</span>' + consignStatusBadge(item) + '</span></div>' +
          '<div class="stock-qty"><strong>' + remaining + '</strong><span>Sisa</span></div></div>' +
          '<dl class="stat-grid">' +
          statCell('Harga jual', formatRupiah(item.price)) +
          statCell('Harga setor', unitProfit === null ? '-' : formatRupiah(item.costPrice)) +
          statCell('Untung/unit', unitProfit === null ? '-' : formatRupiah(unitProfit)) +
          statCell('Awal / Terjual', item.initialQty + ' / ' + item.soldQty) +
          '</dl>' + actions + '</article>';
      }).join('')
    : '<div class="empty">Belum ada data titipan.</div>';

  renderNameOptions('depositorList', data.consignmentItems.map(function (row) { return row.depositorName; }));

  var grouped = Object.create(null);
  data.consignmentItems.forEach(function (item) {
    var key = item.depositorName;
    if (!grouped[key]) grouped[key] = { initial: 0, sold: 0, value: 0, payable: 0, profit: 0, returned: 0, carried: 0 };
    var group = grouped[key];
    group.initial += item.initialQty;
    group.sold += item.soldQty;
    group.value += item.soldQty * item.price;
    if (typeof item.costPrice === 'number') {
      group.payable += item.soldQty * item.costPrice;
      group.profit += item.soldQty * (item.price - item.costPrice);
    }
    group.returned += item.returnedQty;
    if (item.status === 'CARRIED_OVER') group.carried += consignRemaining(item);
  });

  var names = Object.keys(grouped).sort();
  byId('consignSummaryList').innerHTML = names.length
    ? names.map(function (name) {
        var g = grouped[name];
        return '<article class="stock-card">' +
          '<div class="stock-main"><div class="stock-info"><span class="stock-name">' + escapeHtml(name) + '</span></div></div>' +
          '<dl class="stat-grid">' +
          statCell('Awal', g.initial) +
          statCell('Terjual', g.sold) +
          statCell('Nilai terjual', formatRupiah(g.value)) +
          statCell('Hak penitip', formatRupiah(g.payable)) +
          statCell('Untung koperasi', formatRupiah(g.profit)) +
          statCell('Diambil / Ditinggal', g.returned + ' / ' + g.carried) +
          '</dl></article>';
      }).join('')
    : '<div class="empty">Belum ada rekap.</div>';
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

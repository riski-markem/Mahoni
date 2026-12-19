'use strict';

function isLowStock(product) {
  return product.stock <= product.minStock;
}

function renderLowStock() {
  var low = getData().cooperativeProducts.filter(isLowStock);
  var banner = byId('lowStockBanner');
  banner.hidden = low.length === 0;
  byId('lowStockList').textContent = low.length + ' produk menipis atau habis';
  byId('lowStockCount').textContent = low.length + ' menipis';
}

function hasCost(product) {
  return typeof product.cost === 'number' && product.cost >= 0;
}

function productCostLine(product) {
  if (!hasCost(product)) return '<span class="badge badge-muted">Modal belum diisi</span>';
  var margin = product.price - product.cost;
  return '<span>Modal ' + formatRupiah(product.cost) + '</span>' +
    (margin < 0
      ? '<span class="badge badge-danger">Rugi ' + formatRupiah(-margin) + '</span>'
      : '<span class="badge badge-success">Laba ' + formatRupiah(margin) + '</span>');
}

function renderProducts() {
  var q = byId('stockQuery').value.trim().toLowerCase();
  var filter = byId('stockFilter').value;
  var products = getData().cooperativeProducts.filter(p => p.name.toLowerCase().includes(q) &&
    (filter === 'all' || (filter === 'low' ? isLowStock(p) : p.stock === 0)));
  byId('productBody').innerHTML = products.length
    ? products.map(function (product) {
        var low = isLowStock(product);
        var id = safeId(product.id);
        var thumb = stockThumbnail(product.photo, product.name);
        return '<article class="stock-card' + (low ? ' is-low' : '') + '">' +
          '<div class="stock-main">' + thumb +
          '<div class="stock-info"><span class="stock-name">' + escapeHtml(product.name) + '</span>' +
          '<span class="stock-meta"><span class="badge badge-muted">' + CATEGORY_LABELS[productCategory(product)] + '</span>' +
          (product.stock === 0 ? '<span class="sold">Habis</span>' : low ? '<span class="badge badge-warning">Menipis</span>' : '') + '</span>' +
          '<span class="stock-meta"><span class="stock-price">' + formatRupiah(product.price) + '</span><span>Min ' + product.minStock + '</span></span>' +
          '<span class="stock-meta">' + productCostLine(product) + '</span></div>' +
          '<div class="stock-qty"><strong>' + product.stock + '</strong><span>Stok</span></div></div>' +
          '<div class="stock-actions">' +
          '<button type="button" class="btn btn-small btn-primary" onclick="restockProduct(\'' + id + '\')">+ Restock</button>' +
          '<button type="button" class="btn btn-small ' + (product.quick ? 'btn-primary' : 'btn-ghost') + '" onclick="toggleQuick(\'' + id + '\')">' + (product.quick ? '★ Cepat' : '☆ Cepat') + '</button>' +
          '<button type="button" class="btn btn-small btn-ghost" onclick="editProduct(\'' + id + '\')">Ubah</button>' +
          '<button type="button" class="btn btn-small btn-ghost" onclick="deleteProduct(\'' + id + '\')">Hapus</button>' +
          '</div></article>';
      }).join('')
    : '<div class="empty">Tidak ada produk untuk ditampilkan.</div>';
}

async function toggleQuick(id) {
  if (!canSave()) return;
  var product = findRecord('cooperativeProducts', id);
  if (!product) return;
  product.quick = !product.quick;
  if (!await commitRecord('cooperativeProducts', product)) return;
  renderActivePage();
  showToast(product.quick ? product.name + ' masuk menu cepat.' : product.name + ' keluar dari menu cepat.');
}

function resetProductForm() {
  resetEntryForm('product', 'Tambah Produk Koperasi', 'Simpan Produk');
}

function cancelEditProduct() {
  resetProductForm();
  setStockView('list');
}

async function saveProduct(event) {
  event.preventDefault();
  if (!canSave()) return;
  var name = byId('productName').value.trim();
  if (!name) {
    showToast('Nama produk wajib diisi.', true);
    return;
  }
  var data = getData();
  var editingId = byId('productId').value;
  if (editingId && !editStillCurrent('product', findRecord('cooperativeProducts', editingId))) return;
  var fields = {
    name: name,
    category: byId('productCategory').value,
    price: toAmount(byId('productPrice').value),
    stock: toAmount(byId('productStock').value),
    minStock: toAmount(byId('productMinStock').value)
  };
  var costRaw = byId('productCost').value.trim();
  var cost = costRaw === '' ? null : toAmount(costRaw);

  var photo = uiState.photos.product;
  if (editingId) {
    var existing = findRecord('cooperativeProducts', editingId);
    if (existing) {
      Object.assign(existing, fields);
      if (cost === null) delete existing.cost;
      else existing.cost = cost;
      applyPhotoChange(existing, photo);
    }
  } else {
    var created = Object.assign({ id: generateId('PRD') }, fields);
    if (cost !== null) created.cost = cost;
    applyPhotoChange(created, photo);
    data.cooperativeProducts.push(created);
  }

  var saved = editingId && photo === undefined
    ? await commitRecord('cooperativeProducts', existing) : await commit();
  if (!saved) return;
  resetProductForm();
  renderActivePage();
  setStockView('list');
  showToast(editingId ? 'Produk diperbarui.' : 'Produk ditambahkan.');
}

function editProduct(id) {
  var product = findRecord('cooperativeProducts', id);
  if (!product) return;
  rememberEdit('product', product);
  byId('productId').value = product.id;
  byId('productName').value = product.name;
  byId('productCategory').value = productCategory(product);
  setMoney('productPrice', product.price);
  if (hasCost(product)) setMoney('productCost', product.cost);
  else byId('productCost').value = '';
  setMoney('productStock', product.stock);
  setMoney('productMinStock', product.minStock);
  showEditControls('product', 'Ubah Produk Koperasi', product.photo);
  setStockView('form');
}

function restockProduct(id) {
  var product = findRecord('cooperativeProducts', id);
  if (!product) return;
  openModal({
    title: 'Tambah stok masuk',
    message: product.name + '\nStok saat ini: ' + product.stock,
    confirmLabel: 'Tambah',
    input: { min: 1, max: MAX_QTY, value: '' }
  }).then(async function (qty) {
    if (!canSave()) return;
    if (qty === null) return;
    var current = findRecord('cooperativeProducts', id);
    if (!current) return;
    current.stock += qty;
    if (!await commitRecord('cooperativeProducts', current)) return;
    renderActivePage();
    showToast('Stok ' + current.name + ' menjadi ' + current.stock + '.');
  });
}

function deleteProduct(id) {
  var product = findRecord('cooperativeProducts', id);
  if (!product) return;
  var original = JSON.stringify(product);
  confirmAction('Hapus produk', 'Hapus ' + product.name + ' dari daftar? Riwayat transaksi tidak ikut terhapus.', 'Hapus', true).then(async function (ok) {
    if (!canSave()) return;
    if (!ok) return;
    if (original !== JSON.stringify(findRecord('cooperativeProducts', id))) return showToast('Data berubah. Periksa kembali.', true);
    var data = getData();
    data.cooperativeProducts = data.cooperativeProducts.filter(function (p) { return p.id !== id; });
    if (!await commit()) return;
    if (byId('productId').value === id) resetProductForm();
    renderActivePage();
    showToast('Produk dihapus.');
  });
}

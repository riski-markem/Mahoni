'use strict';

function guessCategory(name) {
  var text = String(name || '').toLowerCase();
  if (/rokok|kretek|filter|surya|sampoerna|djarum|marlboro|gudang garam|mild/.test(text)) return 'ROKOK';
  if (/teh|kopi|mineral|\bair\b|susu|jus|nipis|madu|\bes\b|cola|soda|minum|energi|pocari|mizone|aqua/.test(text)) return 'MINUMAN';
  return 'MAKANAN';
}

function productCategory(product) {
  return CATEGORY_LABELS[product.category] ? product.category : guessCategory(product.name);
}

function consignCategory(item) {
  if (item.category === 'MINUMAN' || item.category === 'MAKANAN') return item.category;
  var guess = guessCategory(item.itemName);
  return guess === 'MINUMAN' ? 'MINUMAN' : 'MAKANAN';
}

function getSalesCounts() {
  var list = getData().transactions;
  var key = list.length + ':' + (list.length ? list[list.length - 1].id : '');
  if (salesCache.key === key) return salesCache.counts;
  var counts = {};
  list.forEach(function (trx) {
    trx.items.forEach(function (line) {
      if (line.type === 'COOP') counts[line.refId] = (counts[line.refId] || 0) + line.qty;
    });
  });
  salesCache = { key: key, counts: counts };
  return counts;
}

function quickProducts() {
  var products = getData().cooperativeProducts;
  var picked = products.filter(function (p) { return p.quick; });
  var slots = QUICK_LIMIT - picked.length;
  if (slots <= 0) return picked;
  var counts = getSalesCounts();
  var auto = products.filter(function (p) {
    return !p.quick && p.stock > 0 && counts[p.id] > 0;
  }).sort(function (a, b) {
    return counts[b.id] - counts[a.id];
  }).slice(0, slots);
  return picked.concat(auto);
}

function setCategory(category) {
  uiState.category = category;
  byId('catalogSearch').value = '';
  document.querySelectorAll('.chip[data-category]').forEach(function (chip) {
    chip.classList.toggle('is-active', chip.getAttribute('data-category') === category);
  });
  renderCatalog();
  byId('catalogGrid').scrollTop = 0;
}

function coopTile(product) {
  return catalogTile('COOP', product, product.name, product.stock, isLowStock(product));
}

function consignTile(item) {
  return catalogTile('CONSIGNMENT', item, item.itemName, consignRemaining(item), false);
}

function catalogTile(type, item, label, available, low) {
  var consign = type === 'CONSIGNMENT';
  var inCart = cartQtyOf(type, item.id);
  var soldOut = !consign && available < 1;
  var disabled = soldOut || inCart >= available;
  var photo = safePhoto(item.photo);
  var classes = 'catalog-item' + (photo ? ' has-photo' : '') + (low ? ' is-low' : '') + (inCart ? ' is-picked' : '');
  var title = consign ? ' title="' + escapeHtml('Titipan ' + item.depositorName) + '"' : '';
  var owner = consign ? '<span class="catalog-stock">oleh ' + escapeHtml(item.depositorName) + '</span>' : '';
  var name = '<span class="catalog-name">' + escapeHtml(label) + '</span>';
  var price = '<span class="catalog-price">' + formatRupiah(item.price) + '</span>';
  var stockText = soldOut ? 'Habis' : 'Sisa ' + available;
  var media = photo ? '<img class="catalog-photo" alt="" loading="lazy" src="' + photo + '">' : '<span class="placeholder" aria-hidden="true">' + escapeHtml(label.slice(0,1).toUpperCase()) + '</span>';
  return '<button type="button" class="' + classes + '"' + (disabled ? ' disabled' : '') + title +
    ' onclick="addToCart(\'' + type + '\', \'' + safeId(item.id) + '\')">' +
    (inCart ? '<span class="catalog-qty">' + inCart + '</span>' : '') +
    '<span class="catalog-media">' + media + '</span>' +
    '<span class="catalog-pill' + (soldOut ? ' sold' : '') + '">' + stockText + '</span>' +
    '<span class="catalog-info">' + name + owner + price + '</span></button>';
}

function renderCatalog() {
  byId('clearQuery').hidden = !byId('catalogSearch').value;
  var data = getData();
  var grid = byId('catalogGrid');
  var previousScroll = grid.scrollTop;
  var query = byId('catalogSearch').value.trim().toLowerCase();
  var entries = [];
  var hint = 'Tidak ada item di kategori ini.';

  if (query) {
    hint = 'Tidak ada item yang cocok.';
    data.cooperativeProducts.forEach(function (product) {
      if (product.name.toLowerCase().indexOf(query) !== -1) entries.push({ name: product.name, html: coopTile(product) });
    });
    data.consignmentItems.forEach(function (item) {
      if (!isConsignSellable(item)) return;
      if ((item.itemName + ' ' + item.depositorName).toLowerCase().indexOf(query) !== -1) entries.push({ name: item.itemName, html: consignTile(item) });
    });
  } else if (uiState.category === 'quick') {
    hint = 'Belum ada menu cepat. Bintangi produk di menu Stok, atau mulai berjualan agar barang terlaris muncul di sini.';
    quickProducts().forEach(function (product) { entries.push({ name: product.name, html: coopTile(product) }); });
  } else {
    data.cooperativeProducts.forEach(function (product) {
      if (productCategory(product) === uiState.category) entries.push({ name: product.name, html: coopTile(product) });
    });
    data.consignmentItems.forEach(function (item) {
      if (isConsignSellable(item) && consignCategory(item) === uiState.category) entries.push({ name: item.itemName, html: consignTile(item) });
    });
  }

  entries.sort(function (a, b) {
    return String(a.name).localeCompare(String(b.name), 'id', { sensitivity: 'base', numeric: true });
  });

  grid.innerHTML = entries.length
    ? entries.map(function (entry) { return entry.html; }).join('')
    : '<div class="empty" style="grid-column: 1 / -1">' + escapeHtml(hint) + '</div>';
  grid.scrollTop = previousScroll;
}

'use strict';

function lookupItem(type, refId) {
  if (type === 'COOP') {
    var product = findRecord('cooperativeProducts', refId);
    if (!product) return null;
    var coopLine = { name: product.name, price: product.price, available: product.stock, sub: 'Koperasi' };
    if (hasCost(product)) coopLine.cost = product.cost;
    return coopLine;
  }
  var item = findRecord('consignmentItems', refId);
  if (!item) return null;
  return {
    name: item.itemName,
    price: item.price,
    available: isConsignSellable(item) ? consignRemaining(item) : 0,
    sub: 'Titipan ' + item.depositorName,
    cost: item.costPrice
  };
}

function syncCart() {
  var lines = [];
  var kept = [];
  uiState.cart.forEach(function (entry) {
    var ref = lookupItem(entry.type, entry.refId);
    if (!ref || ref.available < 1) return;
    var qty = Math.min(entry.qty, ref.available);
    kept.push({ type: entry.type, refId: entry.refId, qty: qty });
    lines.push({ type: entry.type, refId: entry.refId, qty: qty, name: ref.name, price: ref.price, available: ref.available, sub: ref.sub, cost: ref.cost });
  });
  if (!saving && (kept.length !== uiState.cart.length || kept.some((row,i) => row.qty !== uiState.cart[i].qty)))
    showToast('Stok berubah. Periksa kembali isi keranjang.', true);
  uiState.cart = kept;
  return lines;
}

function cartTotal(lines) {
  return lines.reduce(function (sum, line) {
    return sum + line.price * line.qty;
  }, 0);
}

function findCartEntry(type, refId) {
  return uiState.cart.find(function (entry) {
    return entry.type === type && entry.refId === refId;
  });
}

function cartQtyOf(type, refId) {
  var found = findCartEntry(type, refId);
  return found ? found.qty : 0;
}

function addToCart(type, refId) {
  if (pendingSaleId) return showToast('Tekan Cek status untuk memeriksa transaksi sebelumnya.', true);
  if (!getActiveShift()) return showToast("Buka shift dahulu untuk menambahkan barang.", true);
  var ref = lookupItem(type, refId);
  if (!ref || ref.available < 1) {
    showToast('Item tidak tersedia.', true);
    return;
  }
  var entry = findCartEntry(type, refId);
  if (entry) {
    if (entry.qty >= ref.available) {
      showToast('Stok tidak mencukupi.', true);
      return;
    }
    entry.qty += 1;
  } else {
    uiState.cart.push({ type: type, refId: refId, qty: 1 });
  }
  uiState.stickCart = true;
  renderCatalog();
  renderCart();
}

function changeQty(index, delta) {
  if (pendingSaleId) return showToast('Tekan Cek status untuk memeriksa transaksi sebelumnya.', true);
  var entry = uiState.cart[index];
  if (!entry) return;
  var ref = lookupItem(entry.type, entry.refId);
  var next = entry.qty + delta;
  if (next < 1) {
    uiState.cart.splice(index, 1);
  } else if (ref && next > ref.available) {
    showToast('Stok tidak mencukupi.', true);
    return;
  } else {
    entry.qty = next;
  }
  renderCatalog();
  renderCart();
}

function clearCart() {
  uiState.cart = [];
  renderCatalog();
  renderCart();
}

function renderCart() {
  var lines = syncCart();
  var total = cartTotal(lines);
  var count = lines.reduce(function (sum, line) { return sum + line.qty; }, 0);
  var list = byId('cartList');
  var previousScroll = list.scrollTop;

  byId('unitCount').textContent = count + ' item';
  if (!count) toggleCart(false);
  else toggleCart(document.querySelector(".pos-cart").classList.contains("expanded"));
  byId('cartCount').textContent = String(count);
  byId('cartTotal').textContent = formatRupiah(total);
  byId('payTotal').textContent = formatRupiah(total);

  list.innerHTML = lines.length
    ? lines.map(function (line, index) {
        var item = findRecord(line.type === 'COOP' ? 'cooperativeProducts' : 'consignmentItems',line.refId);
        return '<div class="cart-row">' + stockThumbnail(item.photo, line.name) +
          '<div class="cart-row-info"><div class="cart-row-name">' + escapeHtml(line.name) + '</div>' +
          '<div class="cart-row-sub">' + formatRupiah(line.price) +
          (line.type === 'CONSIGNMENT' ? ' • ' + escapeHtml(line.sub) : '') + '</div></div>' +
          '<div class="qty-controls">' +
          '<button type="button" class="qty-btn" aria-label="Kurangi" onclick="changeQty(' + index + ', -1)">−</button>' +
          '<span class="qty-value">' + line.qty + '</span>' +
          '<button type="button" class="qty-btn" aria-label="Tambah" onclick="changeQty(' + index + ', 1)">+</button>' +
          '</div>' +
          '<div class="cart-row-total">' + formatRupiah(line.price * line.qty) + '</div>' +
          '</div>';
      }).join('')
    : '<div class="cart-empty">Ketuk barang untuk menambah.</div>';

  list.scrollTop = uiState.stickCart ? list.scrollHeight : previousScroll;
  uiState.stickCart = false;

  renderQuickCash(total);
  calcChange(total);
  var blocked = !getActiveShift() || lines.length === 0;
  byId('payOpenBtn').disabled = blocked && !pendingSaleId;
  byId('payOpenBtn').textContent = pendingSaleId ? 'Cek status' : 'Bayar';
  byId('checkoutBtn').disabled = blocked || saving || !cloud.canWrite();
}

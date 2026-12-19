'use strict';

function updateHeader(name) {
  const home = name === 'dashboard';
  document.body.classList.toggle('home-mode',home);
  byId('pageTitle').textContent = {dashboard:APP_NAME, kasir:'Kasir', stok:'Stok', titipan:'Titipan', member:'Member', laporan:'Shift & Laporan'}[name];
  byId('backBtn').hidden = home;
  byId('accountBtn').hidden = byId('storeIcon').hidden = !home;
  byId('shiftBadge').hidden = home;
  toggleCart(false);
}
function openReport(view) {
  setReportView(view);
  switchTab('laporan');
}
function renderDashboard() {
  const now = new Date(), hour = now.getHours(), shift = getActiveShift();
  const account = byId('accountEmail').textContent.split('@')[0];
  const name = shift ? shift.cashierName : account;
  const greeting = hour < 11 ? 'pagi' : hour < 15 ? 'siang' : hour < 18 ? 'sore' : 'malam';
  byId('greeting').textContent = 'Selamat ' + greeting + ', ' + name;
  byId('accountBtn').textContent = (account[0] || 'M').toUpperCase();
  byId('localDate').textContent = now.toLocaleDateString('id-ID',{weekday:'long',day:'numeric',month:'long',year:'numeric'});
  byId('shiftStatus').textContent = shift ? '●  Shift ' + shift.shiftNumber + ' aktif' : 'Belum ada shift aktif';
  byId('startShift').hidden = !!shift;
  const ids = shiftsForReportDate(todayDate()).map(s => s.id);
  let sales = 0, count = 0;
  totalsForShifts(ids).forEach(t => { sales += t.total; count += t.count; });
  byId('dailySales').textContent = formatRupiah(sales);
  byId('dailyCount').textContent = count;
}
setInterval(() => {
  if (cloud.isReady() && uiState.activeTab === 'dashboard') renderDashboard();
}, 60000);

function showLowStock() {
  byId('stockQuery').value = '';
  byId('stockFilter').value = 'low';
  setStockView('list');
  switchTab('stok');
}
function searchCatalog() {
  renderCatalog();
  byId('catalogGrid').scrollTop = 0;
}
function clearQueryText() {
  byId('catalogSearch').value = '';
  searchCatalog();
  byId('catalogSearch').focus();
}
function toggleCart(open) {
  const cart = document.querySelector('.pos-cart');
  if (open === undefined) open = !cart.classList.contains('expanded');
  cart.classList.toggle('expanded',open);
  byId('cartToggle').setAttribute('aria-expanded',String(open));
  byId('cartToggle').setAttribute('aria-label',(open?'Tutup':'Buka')+' keranjang, '+byId('unitCount').textContent);
}
async function askClearCart() {
  if (pendingSaleId) return verifyPreviousSale();
  if (uiState.cart.length && await confirmAction('Kosongkan keranjang?', 'Semua item dalam pesanan ini akan dihapus.', 'Kosongkan', true)) clearCart();
}
let touchStart;
const panel = document.querySelector('.pos-cart');
panel.addEventListener('touchstart', e => {
  touchStart = e.target.closest('.cart-foot,.cart-head') ? e.touches[0].clientY : null;
},{passive:true});
panel.addEventListener('touchend', e => {
  if (touchStart == null) return;
  const dy = e.changedTouches[0].clientY - touchStart;
  if (Math.abs(dy)>40) toggleCart(dy<0);
  touchStart = null;
},{passive:true});

let orderShift;
function clearOrderSession() {
  pendingSaleId = null;
  uiState.cart = [];
  byId('catalogSearch').value = '';
  byId('memberQuery').value = '';
  closePaymentSheet();
  resetPaymentFields();
  setCategory('quick');
  toggleCart(false);
}
function checkOrderContext() {
  const active = getActiveShift();
  const id = active ? active.id : null;
  if (orderShift !== undefined && id !== orderShift) {
    if (uiState.cart.length) showToast('Shift berubah. Keranjang telah dikosongkan.');
    clearOrderSession();
    renderCart();
  }
  orderShift = id;
}
function resetDesk() {
  byId("openShiftPanel").reset();
  orderShift = undefined;
  clearOrderSession();
  ['consignQuery','stockQuery','physicalCash','openingCash','openCashier'].forEach(id=>byId(id).value='');
  byId('stockFilter').value='all';
  byId('consignFilter').value='ACTIVE';
  setStockView('list');
  setMemberView('list');
  setConsignView('list');
  setReportView('shift');
}
const entryViews = {
  stok:['stock','product',cancelEditProduct],
  member:['member','member',cancelEditMember],
  titipan:['consign','consign',cancelEditConsign]
};
let listScroll = 0;
document.addEventListener('input', e => {
  if (e.target.form) e.target.form.dataset.dirty = '1';
});
document.addEventListener('reset', e => { delete e.target.dataset.dirty; });
function currentForm() {
  const entry = entryViews[uiState.activeTab];
  if (entry && uiState[entry[0]+'View']==='form') return byId(entry[1]+'Form');
  if (uiState.activeTab==='laporan' && uiState.reportView==='shift' && !getActiveShift()) return byId('openShiftPanel');
}
async function discardEdits() {
  const form = currentForm();
  if (form && form.dataset.dirty) {
    if (!await confirmAction('Buang perubahan?', 'Perubahan yang belum disimpan akan hilang.', 'Buang',true)) return false;
    form.reset();
  }
  return true;
}
async function goBack() {
  if (!byId('paySheet').hidden) return closePaymentSheet();
  if (panel.classList.contains('expanded') && byId('cartToggle').offsetWidth) return toggleCart(false);
  if (!await discardEdits()) return;
  const entry = entryViews[uiState.activeTab];
  if (entry && uiState[entry[0]+'View']==='form') {
    entry[2]();
    window.scrollTo(0,listScroll);
  } else if (uiState.activeTab==='titipan' && uiState.consignView==='summary') setConsignView('list');
  else switchTab('dashboard');
}
document.addEventListener('click', async e => {
  const btn = e.target.closest('button[data-view],button[id$="CancelBtn"]');
  const form = currentForm();
  if (!btn || !form || !form.dataset.dirty || btn.classList.contains('is-active')) return;
  e.stopImmediatePropagation();
  if (!await discardEdits()) return;
  const entry = entryViews[uiState.activeTab];
  if (entry) entry[2]();
  if (btn.dataset.view) btn.click();
},true);

// The on-screen keyboard may resize only the visual viewport on phones.
if (window.visualViewport) {
  const resizeVisibleArea = () => {
    const viewport = window.visualViewport;
    if (viewport.scale !== 1) return;
    document.documentElement.style.setProperty('--visible-h',viewport.height+'px');
    document.documentElement.style.setProperty('--visible-top',viewport.offsetTop+'px');
  };
  window.visualViewport.addEventListener('resize',resizeVisibleArea);
  window.visualViewport.addEventListener('scroll',resizeVisibleArea);
  resizeVisibleArea();
}

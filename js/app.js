'use strict';

function renderReportPane() {
  if (uiState.reportView === 'sales') renderReports();
  else if (uiState.reportView === 'debt') renderDebts();
  else if (uiState.reportView === 'shift') renderShiftPanel();
}

// Panel tersembunyi membaca data terbaru saat pengguna membukanya.
function renderActivePage() {
  checkOrderContext();
  if (uiState.activeTab === 'dashboard') renderDashboard();
  renderShiftState();
  renderLowStock();
  if (uiState.activeTab === 'kasir' || !byId('paySheet').hidden) {
    renderCart();
    renderCatalog();
    if (uiState.debtMember) renderDebtMember();
  } else if (uiState.cart.length) {
    syncCart();
  }
  switch (uiState.activeTab) {
    case 'stok': renderProducts(); break;
    case 'titipan': renderConsignments(); break;
    case 'member': renderMembers(); break;
    case 'laporan': renderReportPane(); break;
  }
}

// Saat keluar atau mengganti seluruh data, bersihkan juga panel tersembunyi.
function renderAll() {
  renderShiftState();
  renderLowStock();
  renderCatalog();
  renderCart();
  renderConsignments();
  renderProducts();
  renderShiftPanel();
  renderReports();
  renderDebts();
  renderMembers();
}

function startCloud() {
  showAuth('loading');
  var started = cloud.start(FIREBASE_CONFIG, {
    onSignedIn: function (user) {
      byId('accountEmail').textContent = displayAccount(user.email);
      showAuth('loading');
    },
    onSignedOut: function () {
      resetDesk();
      uiState.cart = [];
      resetPaymentFields();
      resetMemberForm();
      resetProductForm();
      resetConsignForm();
      byId('memberQuery').value = '';
      byId('modalMessage').textContent = '';
      byId('activeShiftInfo').innerHTML = '';
      byId('closeSummary').innerHTML = '';
      byId('loginPassword').value = '';
      byId('printRoot').innerHTML = '';
      byId('syncNotice').hidden = true;
      if (uiState.modal) closeModal(false);
      closePaymentSheet();
      byId('accountEmail').textContent = '-';
      renderAll();
      showAuth('login');
    },
    onReady: function (cloudEmpty) {
      salesCache.key = '';
      resetDesk();
      switchTab('dashboard');
      showAuth('hidden');
      setSaving(saving);
      offerLegacyUpload(cloudEmpty);
    },
    onSalesChange: function () {
      // Perubahan isi transaksi lama tidak selalu mengubah jumlah atau ID terakhir.
      salesCache.key = '';
    },
    onChange: function () {
      if (cloud.isReady()) renderActivePage();
    },
    onStatus: function () {
      if (cloud.isReady()) setSaving(saving);
    },
    onError: function (err) {
      var denied = !!err && (err.code === 'PERMISSION_DENIED' || /permission_denied/i.test(String(err.message)));
      if (!cloud.isReady()) {
        showAuth('error', denied
          ? 'Akses database ditolak. Periksa aturan (Rules) Realtime Database.'
          : 'Gagal memuat data. Periksa koneksi internet.');
        return;
      }
      showToast(denied ? 'Akses ditolak oleh database.' : 'Perubahan belum tersimpan ke server.', true);
    }
  });
  if (!started) showAuth('error', 'Layanan data tidak dapat dimuat. Periksa koneksi internet.');
}

function initApp() {
  bindMoneyInputs();
  byId('reportDate').value = todayDate();
  updateClock();
  setInterval(updateClock, 30000);
  selectPayment('CASH');
  renderAll();
  updateInstallButton();
  registerServiceWorker();

  document.addEventListener('keydown', function (event) {
    if (saving || event.key !== 'Escape') return;
    if (uiState.modal) closeModal(false);
    else if (!byId('paySheet').hidden) closePaymentSheet();
  });

  byId('paySheet').addEventListener('click', function (event) {
    if (event.target === byId('paySheet')) closePaymentSheet();
  });

  byId('debtPin').addEventListener('keydown', function (event) {
    if (event.key !== 'Enter') return;
    event.preventDefault();
    verifyMemberPin();
  });

  byId('modalRoot').addEventListener('click', function (event) {
    if (event.target === byId('modalRoot')) closeModal(false);
  });

  startCloud();
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', initApp);
} else {
  initApp();
}

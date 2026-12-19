'use strict';

function showToast(message, isError) {
  var node = byId('toast');
  node.textContent = message;
  node.classList.toggle('is-error', !!isError);
  node.classList.add('is-visible');
  clearTimeout(uiState.toastTimer);
  uiState.toastTimer = setTimeout(function () {
    node.classList.remove('is-visible');
  }, isError ? 4200 : 2600);
}

function openModal(options) {
  return new Promise(function (resolve) {
    if (uiState.modal) closeModal(false);
    var confirmBtn = byId('modalConfirm');
    var cancelBtn = byId('modalCancel');
    byId('modalTitle').textContent = options.title || '';
    byId('modalMessage').textContent = options.message || '';
    confirmBtn.textContent = options.confirmLabel || 'OK';
    confirmBtn.className = 'btn ' + (options.danger ? 'btn-danger' : 'btn-primary');
    cancelBtn.textContent = options.cancelLabel || 'Batal';
    cancelBtn.hidden = options.showCancel === false;

    var wrapper = null;
    var input = null;
    if (options.input) {
      wrapper = document.createElement('div');
      wrapper.className = 'field';
      wrapper.style.marginTop = '12px';
      input = document.createElement('input');
      input.type = 'text';
      input.className = 'input';
      input.inputMode = 'numeric';
      input.autocomplete = 'off';
      input.setAttribute('data-money', '');
      input.value = options.input.value === undefined ? '' : groupThousands(digitsOnly(options.input.value));
      input.addEventListener('keydown', function (event) {
        if (event.key === 'Enter') {
          event.preventDefault();
          closeModal(true);
        }
      });
      wrapper.appendChild(input);
      byId('modalMessage').insertAdjacentElement('afterend', wrapper);
    }

    uiState.modal = { resolve: resolve, input: input, wrapper: wrapper, options: options };
    byId('modalRoot').hidden = false;
    (input || confirmBtn).focus();
    if (input) input.select();
  });
}

function closeModal(accepted) {
  var modal = uiState.modal;
  if (!modal) return;
  var result = !!accepted;

  if (modal.input) {
    result = null;
    if (accepted) {
      var number = parseMoney(modal.input.value);
      var limits = modal.options.input;
      if (!isFinite(number) || number < limits.min || number > limits.max) {
        showToast('Isi angka antara ' + limits.min + ' dan ' + limits.max + '.', true);
        modal.input.focus();
        return;
      }
      result = number;
    }
  }

  if (modal.wrapper && modal.wrapper.parentNode) modal.wrapper.parentNode.removeChild(modal.wrapper);
  byId('modalRoot').hidden = true;
  uiState.modal = null;
  modal.resolve(result);
}

function confirmAction(title, message, confirmLabel, danger) {
  return openModal({ title: title, message: message, confirmLabel: confirmLabel || 'Ya, lanjut', danger: !!danger });
}

function resetEntryForm(prefix, title, label) {
  editSnapshots.delete(prefix);
  byId(prefix + 'Form').reset();
  byId(prefix + 'Id').value = '';
  byId(prefix + 'FormTitle').textContent = title;
  byId(prefix + 'SubmitBtn').textContent = label;
  byId(prefix + 'CancelBtn').hidden = true;
  resetPhotoField(prefix);
}

function showEditControls(prefix, title, photo) {
  uiState.photos[prefix] = undefined;
  showPhotoPreview(prefix, safePhoto(photo));
  byId(prefix + 'FormTitle').textContent = title;
  byId(prefix + 'SubmitBtn').textContent = 'Simpan Perubahan';
  byId(prefix + 'CancelBtn').hidden = false;
}

// Simpan isi saat form dibuka agar perubahan perangkat lain tidak tertimpa.
var editSnapshots = new Map();

function rememberEdit(prefix, row) {
  editSnapshots.set(prefix, JSON.stringify(row));
}

function editStillCurrent(prefix, row) {
  if (row && editSnapshots.get(prefix) === JSON.stringify(row)) return true;
  showToast('Data sudah berubah. Buka ulang formulir dari daftar terbaru.', true);
  return false;
}

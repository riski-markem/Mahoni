'use strict';

function safePhoto(value) {
  return typeof value === 'string' && /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+\/=]+$/.test(value) ? value : '';
}

function compressPhoto(file) {
  return new Promise(function (resolve, reject) {
    if (!file.type || file.type.indexOf('image/') !== 0) {
      reject(new Error('File harus berupa gambar.'));
      return;
    }
    var url = URL.createObjectURL(file);
    var img = new Image();
    img.onload = function () {
      URL.revokeObjectURL(url);
      var canvas = document.createElement('canvas');
      canvas.width = PHOTO_SIZE;
      canvas.height = PHOTO_SIZE;
      var ctx = canvas.getContext('2d');
      var side = Math.min(img.naturalWidth, img.naturalHeight);
      var sx = (img.naturalWidth - side) / 2;
      var sy = (img.naturalHeight - side) / 2;
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, PHOTO_SIZE, PHOTO_SIZE);
      ctx.drawImage(img, sx, sy, side, side, 0, 0, PHOTO_SIZE, PHOTO_SIZE);
      resolve(canvas.toDataURL('image/jpeg', PHOTO_QUALITY));
    };
    img.onerror = function () {
      URL.revokeObjectURL(url);
      reject(new Error('Foto tidak bisa dibaca. Coba format JPG atau PNG.'));
    };
    img.src = url;
  });
}

function showPhotoPreview(target, src) {
  var preview = byId(target + 'PhotoPreview');
  if (src) {
    preview.src = src;
  } else {
    preview.removeAttribute('src');
  }
  preview.hidden = !src;
  byId(target + 'PhotoClear').hidden = !src;
}

function handlePhotoInput(event, target) {
  var input = event.target;
  var file = input.files && input.files[0];
  if (!file) return;
  compressPhoto(file).then(function (dataUrl) {
    uiState.photos[target] = dataUrl;
    showPhotoPreview(target, dataUrl);
  }).catch(function (err) {
    showToast(err.message, true);
  }).then(function () {
    input.value = '';
  });
}

// undefined mempertahankan foto lama, string kosong menghapusnya.
function applyPhotoChange(record, photo) {
  if (photo === '') delete record.photo;
  else if (photo) record.photo = photo;
}

function clearPhoto(target) {
  uiState.photos[target] = '';
  byId(target + 'Photo').value = '';
  showPhotoPreview(target, '');
}

function resetPhotoField(target) {
  uiState.photos[target] = undefined;
  byId(target + 'Photo').value = '';
  showPhotoPreview(target, '');
}

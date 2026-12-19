'use strict';

function stockThumbnail(photo, name) {
  var src = safePhoto(photo);
  return src
    ? '<img class="stock-thumb" alt="" src="' + src + '">'
    : '<span class="stock-thumb" aria-hidden="true">' + escapeHtml(String(name).trim().charAt(0).toUpperCase()) + '</span>';
}

function renderNameOptions(id, values) {
  byId(id).innerHTML = Array.from(new Set(values)).sort().map(function (name) {
    return '<option value="' + escapeHtml(name) + '"></option>';
  }).join('');
}

function statCell(label, value) {
  return '<div class="stat-cell"><dt>' + escapeHtml(label) + '</dt><dd>' + escapeHtml(value) + '</dd></div>';
}

function summaryLine(label, value, isTotal) {
  return '<div class="summary-line' + (isTotal ? ' is-total' : '') + '"><span>' + escapeHtml(label) + '</span><span>' + escapeHtml(value) + '</span></div>';
}

function infoCard(label, value) {
  return '<div class="info-card"><span>' + escapeHtml(label) + '</span><strong>' + escapeHtml(value) + '</strong></div>';
}

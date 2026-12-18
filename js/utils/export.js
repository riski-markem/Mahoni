'use strict';

function triggerDownload(filename, content, mimeType) {
  var blob = new Blob([content], { type: mimeType });
  var url = URL.createObjectURL(blob);
  var link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
}

function timestampForFilename() {
  var d = new Date();
  return dateStamp(d) + '-' + pad(d.getHours(), 2) + pad(d.getMinutes(), 2);
}

function csvEscape(value) {
  var text = value === null || value === undefined ? '' : String(value);
  return /[",\n\r]/.test(text) ? '"' + text.replace(/"/g, '""') + '"' : text;
}

function exportCSV(filename, headers, rows) {
  var lines = [headers.map(csvEscape).join(',')];
  rows.forEach(function (row) {
    lines.push(row.map(csvEscape).join(','));
  });
  triggerDownload(filename, '\ufeff' + lines.join('\r\n'), 'text/csv;charset=utf-8');
}

'use strict';

function pad(value, size) {
  var text = String(value);
  while (text.length < size) text = '0' + text;
  return text;
}

function dateStamp(d) {
  return d.getFullYear() + pad(d.getMonth() + 1, 2) + pad(d.getDate(), 2);
}

function generateId(prefix) {
  var d = new Date();
  var stamp = dateStamp(d) + '-' +
    pad(d.getHours(), 2) + pad(d.getMinutes(), 2) + pad(d.getSeconds(), 2);
  var tail = Math.floor(Math.random() * 1296).toString(36).toUpperCase();
  return prefix + '-' + stamp + '-' + pad(tail, 2);
}

function toLocalISO(date) {
  var d = date || new Date();
  var offset = -d.getTimezoneOffset();
  var sign = offset >= 0 ? '+' : '-';
  var abs = Math.abs(offset);
  return (
    d.getFullYear() + '-' + pad(d.getMonth() + 1, 2) + '-' + pad(d.getDate(), 2) +
    'T' + pad(d.getHours(), 2) + ':' + pad(d.getMinutes(), 2) + ':' + pad(d.getSeconds(), 2) +
    sign + pad(Math.floor(abs / 60), 2) + ':' + pad(abs % 60, 2)
  );
}

function generateShiftId(shiftNumber, date) {
  var d = date || new Date();
  var stamp = dateStamp(d);
  return 'SHF-' + stamp + '-' + shiftNumber;
}

function nextMemberNumber(members) {
  var highest = 0;
  (members || []).forEach(function (member) {
    var match = /^MBR-(\d+)$/.exec(member && member.memberNo || '');
    if (match) highest = Math.max(highest, parseInt(match[1], 10));
  });
  return 'MBR-' + pad(highest + 1, 4);
}

function maskNik(nik) {
  var value = String(nik == null ? '' : nik).trim();
  return value.length > 4 ? '••••' + value.slice(-4) : value.replace(/./g, '•');
}

function byId(id) {
  return document.getElementById(id);
}

function escapeHtml(value) {
  var map = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
  return String(value === null || value === undefined ? '' : value).replace(/[&<>"']/g, function (c) {
    return map[c];
  });
}

function safeId(id) {
  return String(id).replace(/[^A-Za-z0-9_-]/g, '');
}

function todayDate() {
  return toLocalISO().slice(0, 10);
}

function dateKey(date) {
  return date.getFullYear() + '-' + pad(date.getMonth() + 1, 2) + '-' + pad(date.getDate(), 2);
}

function periodRange(period, value) {
  var parts = String(value || todayDate()).split('-');
  var base = new Date(Number(parts[0]), Number(parts[1]) - 1, Number(parts[2]));
  if (isNaN(base.getTime())) base = new Date();
  var y = base.getFullYear();
  var m = base.getMonth();
  var d = base.getDate();
  var from = base;
  var to = base;
  if (period === 'WEEK') {
    var back = (base.getDay() + 6) % 7;
    from = new Date(y, m, d - back);
    to = new Date(y, m, d - back + 6);
  } else if (period === 'MONTH') {
    from = new Date(y, m, 1);
    to = new Date(y, m + 1, 0);
  }
  return { from: dateKey(from), to: dateKey(to), single: period !== 'WEEK' && period !== 'MONTH' };
}

function periodLabel(range) {
  return range.single ? formatDateOnly(range.from) : formatDateOnly(range.from) + ' - ' + formatDateOnly(range.to);
}

function formatDateTime(iso) {
  if (!iso) return '-';
  return formatDateOnly(iso) + ' ' + iso.slice(11, 16);
}

function formatDateOnly(iso) {
  if (!iso) return '-';
  return iso.slice(8, 10) + '/' + iso.slice(5, 7) + '/' + iso.slice(0, 4);
}

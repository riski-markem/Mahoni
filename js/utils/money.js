'use strict';

function formatRupiah(value) {
  var number = Math.round(Number(value) || 0);
  var negative = number < 0;
  var digits = groupThousands(String(Math.abs(number)));
  return (negative ? '-Rp ' : 'Rp ') + digits;
}

function digitsOnly(value) {
  return String(value === null || value === undefined ? '' : value).replace(/\D/g, '');
}

function parseMoney(value) {
  var digits = digitsOnly(value);
  return digits === '' ? NaN : parseInt(digits.slice(0, MONEY_MAX_DIGITS), 10);
}

function toAmount(value) {
  if (typeof value === 'number') {
    var rounded = Math.round(value);
    return isFinite(rounded) && rounded > 0 ? rounded : 0;
  }
  var parsed = parseMoney(value);
  return isFinite(parsed) && parsed > 0 ? parsed : 0;
}

function groupThousands(digits) {
  return digits.replace(/\B(?=(\d{3})+(?!\d))/g, '.');
}

function setMoney(id, value) {
  var amount = toAmount(value);
  byId(id).value = amount > 0 || value === 0 ? groupThousands(String(amount)) : '';
}

function formatMoneyField(input) {
  var raw = input.value;
  var caret = input.selectionStart === null ? raw.length : input.selectionStart;
  var digitsBefore = digitsOnly(raw.slice(0, caret)).length;
  var digits = digitsOnly(raw).slice(0, MONEY_MAX_DIGITS).replace(/^0+(?=\d)/, '');
  var formatted = groupThousands(digits);
  if (formatted === raw) return;
  input.value = formatted;
  var position = 0;
  var seen = 0;
  while (position < formatted.length && seen < digitsBefore) {
    if (formatted.charAt(position) !== '.') seen += 1;
    position += 1;
  }
  try {
    input.setSelectionRange(position, position);
  } catch (err) {
    return;
  }
}

function bindMoneyInputs() {
  document.addEventListener('beforeinput', function (event) {
    var target = event.target;
    if (!target || !target.matches || !target.matches('[data-money]')) return;
    if (event.inputType === 'insertText' && event.data && /\D/.test(event.data)) event.preventDefault();
  }, true);
  document.addEventListener('input', function (event) {
    var target = event.target;
    if (target && target.matches && target.matches('[data-money]')) formatMoneyField(target);
  }, true);
}

function signedRupiah(value) {
  return (value > 0 ? '+' : '') + formatRupiah(value);
}

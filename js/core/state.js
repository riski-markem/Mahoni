'use strict';

const uiState = {
  activeTab: 'dashboard',
  cart: [],
  payment: 'CASH',
  category: 'quick',
  consignView: 'list',
  stockView: 'list',
  reportView: 'shift',
  memberView: 'list',
  debtMember: null,
  debtVerified: false,
  pinFails: 0,
  searchOpen: false,
  stickCart: false,
  photos: { product: undefined, consign: undefined, member: undefined },
  installPrompt: null,
  installed: false,
  modal: null,
  toastTimer: null
};

var salesCache = { key: '', counts: {} };

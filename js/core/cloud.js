'use strict';

var cloud = (function () {
  var ROOT_PATH = 'mahoniSpace';
  var COLLECTIONS = ['shifts', 'cooperativeProducts', 'consignmentItems', 'transactions', 'members'];
  var connected = false;
  var session = 0;
  var userId = null;
  var listenerFailed = false;
  var revision = 0;
  var CHANGE_DELAY = 80;

  var handlers = {
    onSignedIn: function () {},
    onSignedOut: function () {},
    onReady: function () {},
    onChange: function () {},
    onSalesChange: function () {},
    onStatus: function () {},
    onError: function () {}
  };
  var auth = null;
  var db = null;
  var root = null;
  var attached = [];
  var synced = emptySynced();
  // Indeks ini hanya berlaku selama pembacaan awal, sebelum pengguna bisa mengedit data.
  var loadingIndex = null;
  var active = false;
  var ready = false;
  var changeTimer = null;

  function emptySynced() {
    var state = Object.create(null);
    COLLECTIONS.concat('photos').forEach(function (key) { state[key] = Object.create(null); });
    return state;
  }

  function clone(value) {
    return JSON.parse(JSON.stringify(value));
  }

  function clean(entity) {
    // Foto base64 disimpan terpisah. Hindari serialisasi foto dalam salinan data.
    var fields = entity;
    if (entity.photo !== undefined) {
      fields = Object.assign(Object.create(null), entity);
      delete fields.photo;
    }
    var copy = clone(fields);
    delete copy.id;
    Object.keys(copy).forEach(function (key) {
      if (copy[key] === null) delete copy[key];
    });
    return copy;
  }

  function same(a, b) {
    if (a === b) return true;
    if (!a || !b || typeof a !== 'object' || typeof b !== 'object') return false;
    var keys = Object.keys(a);
    return keys.length === Object.keys(b).length && keys.every(function (key) {
      return Object.prototype.hasOwnProperty.call(b, key) && same(a[key], b[key]);
    });
  }

  function findById(list, id) {
    for (var i = 0; i < list.length; i += 1) {
      if (list[i] && list[i].id === id) return list[i];
    }
    return null;
  }

  function sortList(list) {
    list.sort(function (a, b) {
      return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
    });
  }

  function scheduleChange() {
    revision += 1;
    if (changeTimer) return;
    changeTimer = setTimeout(function () {
      changeTimer = null;
      handlers.onChange();
    }, CHANGE_DELAY);
  }

  function listen(ref, event, callback) {
    var ticket = session;
    function receive(snapshot) {
      if (ticket === session && active && !listenerFailed) callback(snapshot);
    }
    ref.on(event, receive, function (err) {
      if (ticket !== session || !active) return;
      listenerFailed = true;
      ready = false;
      handlers.onError(err);
    });
    attached.push({ ref: ref, event: event, callback: receive });
  }

  function applyEntity(collection, snap) {
    var value = snap.val();
    if (!value || typeof value !== 'object') return;
    var id = snap.key;
    var fresh = clone(value);
    fresh.id = id;
    if (synced.photos[id]) fresh.photo = synced.photos[id];
    synced[collection][id] = clone(value);

    var list = getData()[collection];
    var existing = loadingIndex ? loadingIndex[collection].get(id) : findById(list, id);
    if (existing) {
      Object.keys(existing).forEach(function (key) { delete existing[key]; });
      Object.assign(existing, fresh);
    } else {
      list.push(fresh);
      if (loadingIndex) loadingIndex[collection].set(id, fresh);
      if (ready) sortList(list);
    }
    if (collection === 'transactions') handlers.onSalesChange();
    scheduleChange();
  }

  function removeEntity(collection, id) {
    var list = getData()[collection];
    for (var i = list.length - 1; i >= 0; i -= 1) {
      if (list[i] && list[i].id === id) list.splice(i, 1);
    }
    if (loadingIndex) loadingIndex[collection].delete(id);
    delete synced[collection][id];
    delete synced.photos[id];
    if (collection === 'transactions') handlers.onSalesChange();
    scheduleChange();
  }

  function applyPhoto(id, value) {
    if (value) synced.photos[id] = value;
    else delete synced.photos[id];
    ['cooperativeProducts', 'consignmentItems', 'members'].forEach(function (collection) {
      var entity = loadingIndex ? loadingIndex[collection].get(id) : findById(getData()[collection], id);
      if (!entity) return;
      if (value) entity.photo = value;
      else delete entity.photo;
    });
    scheduleChange();
  }

  function isCloudEmpty() {
    return COLLECTIONS.every(function (collection) {
      return Object.keys(synced[collection]).length === 0;
    });
  }

  function attach() {
    if (active) return;
    var ticket = ++session;
    listenerFailed = false;
    active = true;
    ready = false;
    synced = emptySynced();

    loadingIndex = Object.create(null);
    COLLECTIONS.forEach(function (collection) {
      var index = new Map();
      getData()[collection].forEach(function (entity) { index.set(entity.id, entity); });
      loadingIndex[collection] = index;
    });
    COLLECTIONS.forEach(function (collection) {
      var ref = root.child(collection);
      listen(ref, 'child_added', function (snap) { applyEntity(collection, snap); });
      listen(ref, 'child_changed', function (snap) { applyEntity(collection, snap); });
      listen(ref, 'child_removed', function (snap) { removeEntity(collection, snap.key); });
    });

    var photoRef = root.child('photos');
    listen(photoRef, 'child_added', function (snap) { applyPhoto(snap.key, snap.val()); });
    listen(photoRef, 'child_changed', function (snap) { applyPhoto(snap.key, snap.val()); });
    listen(photoRef, 'child_removed', function (snap) { applyPhoto(snap.key, ''); });

    listen(db.ref('.info/connected'), 'value', function (snap) {
      connected = !!snap.val();
      handlers.onStatus(connected ? 'online' : 'offline');
    });

    var refs = COLLECTIONS.map(function (collection) { return root.child(collection); }).concat([photoRef]);
    Promise.all(refs.map(function (ref) { return ref.once('value'); })).then(function () {
      if (!active || ticket !== session || listenerFailed) return;
      COLLECTIONS.forEach(function (collection) { sortList(getData()[collection]); });
      loadingIndex = null;
      ready = true;
      handlers.onReady(isCloudEmpty());
    }).catch(function (err) {
      if (ticket === session && active) handlers.onError(err);
    });
  }

  function detach() {
    attached.forEach(function (entry) {
      entry.ref.off(entry.event, entry.callback);
    });
    session += 1;
    revision += 1;
    connected = false;
    clearTimeout(changeTimer);
    changeTimer = null;
    attached = [];
    loadingIndex = null;
    active = false;
    ready = false;
    synced = emptySynced();
    clearLocalCache();
  }

  function restoreView() {
    var data = createEmptyData();
    COLLECTIONS.forEach(function (key) {
      data[key] = Object.keys(synced[key]).sort().map(function (id) {
        var row = clone(synced[key][id]);
        row.id = id;
        if (synced.photos[id]) row.photo = synced.photos[id];
        return row;
      });
    });
    cachedData = data;
    handlers.onSalesChange();
  }

  function project(data) {
    var out = emptySynced();
    COLLECTIONS.forEach(function (key) {
      data[key].forEach(function (row) {
        if (!row.id || out[key][row.id]) throw new Error('ID data tidak valid atau ganda.');
        out[key][row.id] = clean(row);
        if (row.photo) out.photos[row.id] = row.photo;
      });
    });
    return out;
  }

  // Bandingkan keadaan saat kasir menekan Simpan dengan setiap percobaan Firebase.
  // Fungsi transaksi tidak boleh mengubah objek UI atau menjalankan efek samping.
  async function push(data, replace) {
    var ticket = session;
    var keys = COLLECTIONS.concat('photos');
    var before = emptySynced();
    keys.forEach(function (key) { Object.assign(before[key], synced[key]); });
    var next = project(data);
    // Pertahankan foto di luar data yang dikelola saat melakukan penyimpanan biasa.
    if (!replace) {
      Object.keys(before.photos).forEach(function (id) {
        if (!COLLECTIONS.some(function (key) { return before[key][id]; })) next.photos[id] = before.photos[id];
      });
    }
    // Konversi peta internal ke objek biasa untuk Firebase Compat.
    keys.forEach(function (key) { next[key] = Object.fromEntries(Object.entries(next[key])); });
    function matches(current) {
      return keys.every(function (key) { return same(current[key] || {}, before[key]); });
    }
    return transact(root, ticket, function (current) {
      current = current || {};
      if (!matches(current)) return;
      keys.forEach(function (key) {
        if (Object.keys(next[key]).length) current[key] = next[key];
        else delete current[key];
      });
      return Object.keys(current).length ? current : null;
    });
  }

  // Hanya untuk satu entitas lama tanpa perubahan foto atau ketergantungan lintas koleksi.
  function pushRecord(collection, row) {
    var before = synced[collection][row.id];
    if (!before || !/^[A-Za-z0-9_-]+$/.test(row.id)) return false;
    var after = clean(row);
    return transact(root.child(collection).child(row.id), session, function (current) {
      if (same(current, before)) return after;
    });
  }

  async function transact(ref, ticket, transform) {
    function validSession() { return ready && active && ticket === session; }
    var hold = function () {};
    ref.on('value', hold, function () {});
    try {
      await ref.once('value');
      if (!connected || !validSession()) return false;
      var result = await ref.transaction(function (current) {
        if (validSession()) return transform(current);
      }, undefined, false);
      return validSession() && result.committed;
    } finally {
      ref.off('value', hold);
    }
  }

  function start(config, callbacks) {
    Object.keys(callbacks || {}).forEach(function (key) {
      handlers[key] = callbacks[key];
    });
    if (typeof firebase === 'undefined') return false;
    firebase.initializeApp(config);
    auth = firebase.auth();
    db = firebase.database();
    root = db.ref(ROOT_PATH);
    auth.onAuthStateChanged(function (user) {
      var id = user && (user.uid || user.email);
      if (active && user && id === userId) return;
      if (active && user) {
        detach();
        handlers.onSignedOut();
      }
      userId = id;
      if (user) {
        handlers.onSignedIn(user);
        attach();
      } else {
        detach();
        handlers.onSignedOut();
      }
    });
    return true;
  }

  return {
    start: start,
    push: push,
    saleExists: async function (id) {
      var ticket = session;
      if (!active || !connected || !ready) throw new Error('offline');
      var snap = await root.child('transactions').child(id).get();
      if (!active || !connected || !ready || session !== ticket) throw new Error('session');
      return snap.exists();
    },
    pushRecord: pushRecord,
    restoreView: restoreView,
    session: function () { return session; },
    revision: function () { return revision; },
    canWrite: function () { return active && ready && connected; },
    isReady: function () { return active && ready; },
    signIn: function (email, password) { return auth.signInWithEmailAndPassword(email, password); },
    signOut: function () { return auth.signOut(); }
  };
}());

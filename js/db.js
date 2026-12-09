// iPhone の中（IndexedDB）にデータを保存する。外部には送らない。
const DB = (() => {
  const NAME = 'tenken-photo-album';
  const OLD_NAME = 'soyokaze-photo-album';   // 0.4.0 までの保存先。あれば中身を引き継ぐ
  const STORES = ['facilities', 'inspections', 'photos', 'settings'];
  const VERSION = 1;
  let dbp = null;

  function rawOpen(name) {
    return new Promise((resolve, reject) => {
      const req = indexedDB.open(name, VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        // facilities: 施設（設備構成を覚える）
        // inspections: 点検（写真帳1冊分）
        // photos: 写真本体（縮小済みJPEGとサムネイル）
        // settings: 設定
        for (const s of ['facilities', 'inspections', 'photos']) {
          if (!db.objectStoreNames.contains(s)) db.createObjectStore(s, { keyPath: 'id' });
        }
        if (!db.objectStoreNames.contains('settings')) db.createObjectStore('settings', { keyPath: 'key' });
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
  }

  // 古い保存先のデータを新しい保存先へ写す（1回だけ）
  async function migrate(db) {
    if (!indexedDB.databases) return;
    const list = await indexedDB.databases();
    if (!list.some(d => d.name === OLD_NAME)) return;
    const old = await rawOpen(OLD_NAME);
    for (const s of STORES) {
      const rows = await wrap(old.transaction(s).objectStore(s).getAll());
      const st = db.transaction(s, 'readwrite').objectStore(s);
      for (const r of rows) await wrap(st.put(r));
    }
    old.close();
    await new Promise(r => { const q = indexedDB.deleteDatabase(OLD_NAME); q.onsuccess = q.onerror = q.onblocked = r; });
  }

  function open() {
    if (dbp) return dbp;
    dbp = rawOpen(NAME).then(async db => {
      try { await migrate(db); } catch (e) { console.error('引き継ぎに失敗', e); }
      return db;
    });
    return dbp;
  }

  function wrap(req) {
    return new Promise((resolve, reject) => {
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
  }

  async function store(name, mode = 'readonly') {
    const db = await open();
    return db.transaction(name, mode).objectStore(name);
  }

  return {
    async get(name, id) { return wrap((await store(name)).get(id)); },
    async all(name) { return wrap((await store(name)).getAll()); },
    async put(name, obj) { return wrap((await store(name, 'readwrite')).put(obj)); },
    async del(name, id) { return wrap((await store(name, 'readwrite')).delete(id)); },
    async getSetting(key, def = '') {
      const r = await this.get('settings', key);
      return r ? r.value : def;
    },
    async setSetting(key, value) { return this.put('settings', { key, value }); },
  };
})();

function newId() {
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
}

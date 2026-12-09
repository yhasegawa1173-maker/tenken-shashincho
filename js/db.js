// iPhone の中（IndexedDB）にデータを保存する。外部には送らない。
const DB = (() => {
  const NAME = 'soyokaze-photo-album';
  const VERSION = 1;
  let dbp = null;

  function open() {
    if (dbp) return dbp;
    dbp = new Promise((resolve, reject) => {
      const req = indexedDB.open(NAME, VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        // facilities: 施設（設備構成を覚える）
        // inspections: 点検（写真帳1冊分）
        // photos: 写真本体（縮小済みJPEGとサムネイル）
        // settings: 既定の点検者名など
        for (const s of ['facilities', 'inspections', 'photos']) {
          if (!db.objectStoreNames.contains(s)) db.createObjectStore(s, { keyPath: 'id' });
        }
        if (!db.objectStoreNames.contains('settings')) db.createObjectStore('settings', { keyPath: 'key' });
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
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

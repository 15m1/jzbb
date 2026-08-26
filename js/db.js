// IndexedDB 数据层封装 —— 全部数据存于本地，绝不上传云端
const DB_NAME = 'jizhang_local';
const DB_VERSION = 3;

const STORES = {
  accounts: 'keyPath',
  categories: 'keyPath',
  transactions: 'keyPath',
  budgets: 'keyPath',
  recurring: 'keyPath',
  templates: 'keyPath',
  ledgers: 'keyPath',
};

function openDb() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = (e) => {
      const db = e.target.result;
      if (!db.objectStoreNames.contains('accounts')) {
        const st = db.createObjectStore('accounts', { keyPath: 'id' });
        st.createIndex('sort', 'sort');
      }
      if (!db.objectStoreNames.contains('categories')) {
        const st = db.createObjectStore('categories', { keyPath: 'id' });
        st.createIndex('type', 'type');
      }
      if (!db.objectStoreNames.contains('transactions')) {
        const st = db.createObjectStore('transactions', { keyPath: 'id' });
        st.createIndex('date', 'date');
        st.createIndex('type', 'type');
      }
      if (!db.objectStoreNames.contains('budgets')) {
        db.createObjectStore('budgets', { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains('recurring')) {
        db.createObjectStore('recurring', { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains('templates')) {
        db.createObjectStore('templates', { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains('ledgers')) {
        db.createObjectStore('ledgers', { keyPath: 'id' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

let _dbPromise = null;
export function getDb() {
  if (!_dbPromise) _dbPromise = openDb();
  return _dbPromise;
}

function tx(store, mode) {
  return getDb().then((db) => {
    const t = db.transaction(store, mode);
    const os = t.objectStore(store);
    // 立即返回对象存储，让调用方在事务活动期内排队请求；
    // 同时返回 done 信号，供批量操作等待事务真正结束。
    const done = new Promise((resolve, reject) => {
      t.oncomplete = () => resolve();
      t.onerror = () => reject(t.error);
      t.onabort = () => reject(t.error);
    });
    os._done = done;
    return os;
  });
}

function reqToPromise(req) {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export const put = async (store, value) => {
  const os = await tx(store, 'readwrite');
  return reqToPromise(os.put(value));
};

export const putMany = async (store, values) => {
  if (!values.length) return;
  const os = await tx(store, 'readwrite');
  values.forEach((v) => os.put(v));
  await os._done;
};

export const get = async (store, key) => {
  const os = await tx(store, 'readonly');
  return reqToPromise(os.get(key));
};

export const getAll = async (store) => {
  const os = await tx(store, 'readonly');
  return reqToPromise(os.getAll());
};

export const del = async (store, key) => {
  const os = await tx(store, 'readwrite');
  return reqToPromise(os.delete(key));
};

export const clear = async (store) => {
  const os = await tx(store, 'readwrite');
  return reqToPromise(os.clear());
};

// 按索引获取全部
export const getAllByIndex = async (store, indexName) => {
  const os = await tx(store, 'readonly');
  const idx = os.index(indexName);
  return reqToPromise(idx.getAll());
};

export const getByIndex = async (store, indexName, key) => {
  const os = await tx(store, 'readonly');
  const idx = os.index(indexName);
  return reqToPromise(idx.getAll(key));
};

export const deleteMany = async (store, keys) => {
  if (!keys.length) return;
  const os = await tx(store, 'readwrite');
  keys.forEach((k) => os.delete(k));
  await os._done;
};

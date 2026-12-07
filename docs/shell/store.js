// Tiny IndexedDB file store: the user's game data and saved games survive reloads without the page ever uploading anything.  Everything stays in this
// browser's storage.  createStore(name): one database per game.

const STORE = 'files';

export function createStore(db) {
  const open = () => new Promise((resolve, reject) => {
    const req = indexedDB.open(db, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });

  async function tx(mode, fn) {
    const handle = await open();
    return new Promise((resolve, reject) => {
      const t = handle.transaction(STORE, mode);
      const s = t.objectStore(STORE);
      const out = fn(s);
      t.oncomplete = () => { handle.close(); resolve(out && 'result' in out ? out.result : undefined); };
      t.onerror = t.onabort = () => { handle.close(); reject(t.error); };
    });
  }

  return {
    /** @returns {Promise<Map<string, Uint8Array>>} every stored file */
    async loadAll() {
      const handle = await open();
      return new Promise((resolve, reject) => {
        const files = new Map();
        const req = handle.transaction(STORE, 'readonly').objectStore(STORE).openCursor();
        req.onsuccess = () => {
          const c = req.result;
          if (c) { files.set(c.key, new Uint8Array(c.value)); c.continue(); }
          else { handle.close(); resolve(files); }
        };
        req.onerror = () => { handle.close(); reject(req.error); };
      });
    },
    put: (name, bytes) => tx('readwrite', (s) => s.put(bytes.slice().buffer, name)),
    remove: (name) => tx('readwrite', (s) => s.delete(name)),
    clear: () => tx('readwrite', (s) => s.clear()),
  };
}

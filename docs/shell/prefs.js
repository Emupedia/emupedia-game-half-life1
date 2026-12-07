// The choices kept in this browser's localStorage, every one under the game's own prefix (<id>.name), so that two games served from one address do not
// read each other's.  The page works without them (private mode, no quota): a read then gives the default and a write is dropped.

export function createPrefs(id) {
  const key = (name) => `${id}.${name}`;
  return {
    key,
    get(name, dflt) { try { const v = localStorage.getItem(key(name)); return v === null ? dflt : v; } catch { return dflt; } },
    set(name, value) { try { localStorage.setItem(key(name), value); } catch { /* the browser keeps nothing: the choice lasts until the page closes */ } },
    del(name) { try { localStorage.removeItem(key(name)); } catch { /* the same */ } },
  };
}

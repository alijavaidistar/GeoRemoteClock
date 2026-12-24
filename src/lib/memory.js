export function createMemory(clock = Date.now) {
  const kept = new Map();

  function keep(key, at, value) {
    const entry = { at, value };
    kept.set(key, entry);
    value.catch(() => {
      if (kept.get(key) === entry) kept.delete(key);
    });
    return value;
  }

  return {
    load(key, keepMs, read) {
      const hit = kept.get(key);
      if (hit && clock() - hit.at < keepMs) return hit.value;
      return keep(key, clock(), read());
    },
    change(key, update) {
      const hit = kept.get(key);
      kept.clear();
      if (hit) keep(key, hit.at, hit.value.then(update));
    },
    clear() {
      kept.clear();
    }
  };
}

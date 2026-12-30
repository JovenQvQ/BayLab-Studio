// The start page opens exercises in separate tabs. Give each completion its
// own key, so two answers can never overwrite each other. Read existing v2
// arrays as well. Neither predictions nor worked-answer visibility is shared.
export const key = 'baylab-lessons-v2';
export const flags = Array.from({ length: 8 }, (_, i) => key + '-' + (i + 1));
export function lessonProgress(getStorage = () => localStorage) {
  let memory = flags.map(() => false);
  const pending = new Set();
  function read() {
    try {
      const storage = getStorage();
      let legacy;
      try {
        legacy = JSON.parse(storage.getItem(key));
      } catch {}
      memory = flags.map((flag, i) =>
        pending.has(i)
          ? memory[i]
          : (Array.isArray(legacy) && legacy[i] === true) || storage.getItem(flag) === '1',
      );
    } catch {
      // Some browsers deny access to local storage for offline files.
    }
    return memory;
  }
  function complete(i) {
    memory[i] = true;
    try {
      getStorage().setItem(flags[i], '1');
      pending.delete(i);
    } catch {
      pending.add(i);
    }
    return read();
  }
  function reset() {
    memory = flags.map(() => false);
    pending.clear();
    try {
      const storage = getStorage();
      storage.removeItem(key);
      for (const flag of flags) storage.removeItem(flag);
    } catch {
      flags.forEach((_, i) => pending.add(i));
    }
    return memory;
  }
  return { read, complete, reset };
}

const MAX_CACHED_IMAGES = 5;

export function createTimelineImageCache() {
  const entries = new Map();

  function discard(id) {
    const entry = entries.get(id);
    entries.delete(id);
    entry?.cancel();
  }

  function load(id, source, priority = 'auto') {
    const cached = entries.get(id);
    if (cached) {
      if (priority === 'high') cached.image.fetchPriority = priority;
      entries.delete(id);
      entries.set(id, cached);
      return cached.promise;
    }

    const image = new Image();
    image.fetchPriority = priority;
    let cancel;
    const loaded = new Promise((resolve, reject) => {
      cancel = () => {
        image.onload = image.onerror = null;
        image.removeAttribute('src');
        reject(new DOMException('Timeline image request canceled', 'AbortError'));
      };
      image.onload = resolve;
      image.onerror = reject;
      if (typeof source === 'string') image.src = source;
      else Promise.resolve().then(source).then(url => {
        if (entries.get(id)?.image === image) image.src = url;
      }, reject);
    });
    const promise = loaded.then(async () => {
      await image.decode?.().catch(() => {});
      return image;
    }).finally(() => { image.onload = image.onerror = null; });
    const entry = { image, promise, cancel };
    entries.set(id, entry);
    promise.catch(() => { if (entries.get(id) === entry) entries.delete(id); });
    if (entries.size > MAX_CACHED_IMAGES) discard(entries.keys().next().value);
    return promise;
  }

  return {
    load,
    discard,
    clear() { for (const id of entries.keys()) discard(id); },
  };
}

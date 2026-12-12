export const POOL_STORAGE_KEY = 'portfolio-image-pools-v2';
export const LEGACY_CHOICES_KEY = 'portfolio-frame-choices-v1';

const unique = values => [...new Set(values)];

function mergeSourceImages(sourceIds, customIds, savedOrder) {
  const allowed = new Set([...sourceIds, ...customIds]);
  const order = unique(savedOrder).filter(id => allowed.has(id));
  const present = new Set(order);
  for (const [index, id] of sourceIds.entries()) {
    if (present.has(id)) continue;
    // Add new studies beside their source neighbors without resetting a curated order.
    const previous = sourceIds.slice(0, index).findLast(value => present.has(value));
    const next = sourceIds.slice(index + 1).find(value => present.has(value));
    const position = previous ? order.indexOf(previous) + 1 : next ? order.indexOf(next) : 0;
    order.splice(position, 0, id);
    present.add(id);
  }
  for (const id of customIds) if (!present.has(id)) { order.push(id); present.add(id); }
  return order;
}

export function normalizePool(projectId, sourceIds, saved = {}, legacy = {}) {
  const custom = Array.isArray(saved.custom) ? saved.custom.filter(frame => typeof frame.id === 'string' && frame.id.startsWith('upload-') && typeof frame.label === 'string') : [];
  const ids = unique([...sourceIds, ...custom.map(frame => frame.id)]);
  const allowed = new Set(ids);
  const order = mergeSourceImages(unique(sourceIds), custom.map(frame => frame.id), Array.isArray(saved.order) ? saved.order : []);
  const removed = unique(Array.isArray(saved.removed) ? saved.removed : []).filter(id => allowed.has(id));
  const used = Object.fromEntries(ids.map(id => [id, typeof saved.used?.[id] === 'boolean' ? saved.used[id] : legacy[`${projectId}:${id}`] !== false]));
  const available = order.filter(id => !removed.includes(id));
  return { schemaVersion: 2, projectId, order, used, removed, custom, selectedId: available.includes(saved.selectedId) ? saved.selectedId : available[0] || null };
}

export function moveImage(pool, id, position) {
  const removed = new Set(pool.removed);
  const active = pool.order.filter(value => !removed.has(value));
  const from = active.indexOf(id);
  if (from < 0 || !Number.isFinite(Number(position))) return pool;
  active.splice(from, 1);
  active.splice(Math.max(0, Math.min(active.length, Math.trunc(Number(position)))), 0, id);
  let index = 0;
  return { ...pool, order: pool.order.map(value => removed.has(value) ? value : active[index++]) };
}

export function poolRows(pool) {
  let visible = 0;
  let timeline = 0;
  return pool.order.map((id, orderIndex) => {
    const removed = pool.removed.includes(id);
    const used = !removed && pool.used[id] !== false;
    return { id, orderIndex, poolIndex: removed ? null : visible++, timelineIndex: used ? timeline++ : null, used, removed };
  });
}

export function readPool(project, storage) {
  let saved = {}, legacy = {};
  try { saved = JSON.parse(storage.getItem(POOL_STORAGE_KEY))?.[project.id] || {}; } catch { /* A damaged record starts from the source pool. */ }
  try { legacy = JSON.parse(storage.getItem(LEGACY_CHOICES_KEY)) || {}; } catch { /* Original inclusion choices are optional. */ }
  return normalizePool(project.id, project.tracks.flatMap(track => track.frames.map(frame => frame.id)), saved, legacy);
}

export function savePool(pool, storage) {
  let collections = {};
  try { collections = JSON.parse(storage.getItem(POOL_STORAGE_KEY)) || {}; } catch { /* Replace only an unreadable record. */ }
  collections[pool.projectId] = { ...pool, updatedAt: new Date().toISOString(), images: poolRows(pool) };
  storage.setItem(POOL_STORAGE_KEY, JSON.stringify(collections));
}

let database;
function openImages() {
  if (!database) database = new Promise((resolve, reject) => {
    const request = indexedDB.open('portfolio-image-files-v1', 1);
    request.onupgradeneeded = () => request.result.createObjectStore('images');
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  }).catch(error => {
    database = undefined;
    throw error;
  });
  return database;
}
export async function storeImages(entries) {
  if (!entries.length) return;
  const db = await openImages();
  await new Promise((resolve, reject) => {
    const transaction = db.transaction('images', 'readwrite');
    transaction.oncomplete = resolve;
    transaction.onerror = () => reject(transaction.error);
    transaction.onabort = () => reject(transaction.error);
    try {
      const store = transaction.objectStore('images');
      for (const [id, blob] of entries) store.put(blob, id);
    } catch (error) {
      transaction.abort();
      reject(error);
    }
  });
}
export function storeImage(id, blob) { return storeImages([[id, blob]]); }
export async function readImage(id) {
  const db = await openImages();
  return new Promise((resolve, reject) => {
    const request = db.transaction('images').objectStore('images').get(id);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}
export const imageDataURL = blob => new Promise((resolve, reject) => {
  const reader = new FileReader();
  reader.onload = () => resolve(reader.result);
  reader.onerror = () => reject(reader.error);
  reader.readAsDataURL(blob);
});

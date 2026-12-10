import { test } from 'node:test';
import assert from 'node:assert/strict';
import { normalizePool, moveImage, poolRows, readPool, savePool, POOL_STORAGE_KEY, LEGACY_CHOICES_KEY } from '../src/work/image-pool.js';

const ids = ['early', 'middle', 'late'];
test('saved order and exclusions survive new source images and stale source IDs', () => {
  const saved = { order: ['late', 'retired', 'early'], used: { early: false }, removed: ['late', 'retired'], selectedId: 'late', custom: [{ id: 'upload-local', label: 'My detail' }] };
  const pool = normalizePool('aer0lith', ids, saved);
  assert.deepEqual(pool.order, ['late', 'early', 'middle', 'upload-local']);
  assert.deepEqual(pool.removed, ['late']);
  assert.equal(pool.used.early, false);
  assert.equal(pool.selectedId, 'early');
  assert.equal(pool.used.middle, true);
});

test('reordering keeps removed slots and produces contiguous used timeline indexes', () => {
  let pool = normalizePool('cyberia', ids);
  pool.removed = ['middle']; pool.used.early = false;
  pool = moveImage(pool, 'late', 0);
  assert.deepEqual(pool.order, ['late', 'middle', 'early']);
  assert.deepEqual(poolRows(pool), [
    { id: 'late', orderIndex: 0, poolIndex: 0, timelineIndex: 0, used: true, removed: false },
    { id: 'middle', orderIndex: 1, poolIndex: null, timelineIndex: null, used: false, removed: true },
    { id: 'early', orderIndex: 2, poolIndex: 1, timelineIndex: null, used: false, removed: false },
  ]);
  pool.removed = [];
  assert.equal(poolRows(pool)[1].timelineIndex, 1);
});

test('local storage retains independent projects, current frame, order, and legacy choices', () => {
  const data = new Map([[LEGACY_CHOICES_KEY, JSON.stringify({ 'aer0lith:middle': false })]]);
  const storage = { getItem: key => data.get(key), setItem: (key,value) => data.set(key,value) };
  const project = id => ({ id, tracks: [{ frames: ids.map(id => ({ id })) }] });
  let aer = readPool(project('aer0lith'), storage);
  assert.equal(aer.used.middle, false);
  aer = moveImage(aer, 'late', 0); aer.selectedId = 'late'; savePool(aer, storage);
  const cyber = readPool(project('cyberia'), storage); savePool(cyber, storage);
  assert.equal(readPool(project('aer0lith'), storage).selectedId, 'late');
  assert.deepEqual(readPool(project('aer0lith'), storage).order, ['late', 'early', 'middle']);
  assert.equal(JSON.parse(storage.getItem(POOL_STORAGE_KEY)).aer0lith.images[0].timelineIndex, 0);
  assert.equal(readPool(project('cyberia'), storage).used.middle, true);
});

test('new intermediate studies join their source neighbors while existing curation survives', () => {
  const saved = {
    order: ['early', 'upload-detail', 'middle', 'late'],
    custom: [{ id: 'upload-detail', label: 'My detail' }],
    used: { early: false, 'upload-detail': false }, removed: ['middle'], selectedId: 'late',
  };
  const expanded = ['before', 'early', 'early-detail', 'middle', 'middle-detail', 'late', 'after'];
  const pool = normalizePool('aer0lith', expanded, saved);
  assert.deepEqual(pool.order, ['before', 'early', 'early-detail', 'upload-detail', 'middle', 'middle-detail', 'late', 'after']);
  assert.deepEqual(pool.order.filter(id => saved.order.includes(id)), saved.order);
  assert.deepEqual(pool.removed, ['middle']);
  assert.equal(pool.used.early, false);
  assert.equal(pool.used['upload-detail'], false);
  assert.equal(pool.selectedId, 'late');
  assert.deepEqual(poolRows(pool).filter(row => row.used).map(row => row.timelineIndex), [0, 1, 2, 3, 4]);
  assert.deepEqual(normalizePool('aer0lith', expanded, pool), pool);
});

test('adding studies preserves a deliberately reversed order and custom image placement', () => {
  const saved = { order: ['late', 'upload-detail', 'early'], custom: [{ id: 'upload-detail', label: 'Detail' }] };
  const pool = normalizePool('cyberia', ['early', 'middle', 'late'], saved);
  assert.deepEqual(pool.order, ['late', 'upload-detail', 'early', 'middle']);
});

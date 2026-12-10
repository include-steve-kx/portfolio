import assert from 'node:assert/strict';
import test from 'node:test';
import { BoxGeometry, Group, Mesh, MeshBasicMaterial, ShaderMaterial, Vector3 } from 'three';
import { ExhibitModel } from '../src/home/gallery/ExhibitModel.js';
import { applyModelMapping, createMediaView, createProjectMappings, mappingValues } from '../src/home/gallery/ProjectMapping.js';

function memoryStorage() {
  const records = new Map();
  return {
    getItem: key => records.get(key) ?? null,
    setItem: (key, value) => records.set(key, value),
  };
}

test('tuned project defaults work in a fresh browser and allow local overrides', () => {
  const mappings = createProjectMappings(() => memoryStorage());
  const pond = mappings.forExhibit('pond');
  assert.equal(createMediaView(pond.read('media'), pond.defaults.media).gamma, 0.8);
  assert.equal(createMediaView({ gamma: 1.3 }, pond.defaults.media).gamma, 1.3);
  assert.equal(createMediaView({ gamma: 'invalid' }, pond.defaults.media).gamma, 0.8);
  const dora = mappings.forExhibit('dora');
  const layer = { opts: { offset: new Vector3(), yaw: -0.12 } };
  applyModelMapping(layer, dora.read('model'), dora.defaults.model);
  assert.equal(layer.opts.lightIntensity, 0.3);
  assert.equal(layer.opts.yaw, -0.12);
  const draft = mappings.forExhibit('pond', { name: 'draft.png' });
  assert.equal(createMediaView(draft.read('media'), draft.defaults?.media).gamma, 1);
});

test('edits follow project IDs through exhibit recreation and page reload', () => {
  const storage = memoryStorage();
  const mappings = createProjectMappings(() => storage);
  const pond = { fit: 'cover', gamma: 2.15, scale: 0.8, flipX: true };
  const dora = { scale: 1.4, offset: { x: 0.75 }, lightIntensity: 0, faceScreen: true };
  mappings.forExhibit('pond').write('media', pond);
  mappings.forExhibit('dora').write('model', dora);

  assert.deepEqual(mappings.forExhibit('pond').read('media'), pond);
  assert.equal(mappings.forExhibit('dora').read('media'), null, 'poster fallbacks use their own mapping');
  assert.equal(mappings.forExhibit('reer').read('model'), null);
  assert.equal(mappings.flush(), true);

  const reloaded = createProjectMappings(() => storage);
  const reloadedView = createMediaView(reloaded.forExhibit('pond').read('media'));
  assert.deepEqual(reloadedView, { orientation: 'front', fit: 'cover', gamma: 2.15, scale: 0.8, flipX: true, intensity: 1, offset: 0 });
  assert.deepEqual(reloaded.forExhibit('dora').read('model'), dora);
});

test('local file mappings survive a carousel revisit without editing the project', () => {
  const storage = memoryStorage();
  const mappings = createProjectMappings(() => storage);
  const file = { name: 'draft.png' };
  const original = mappings.forExhibit('pond');
  original.write('media', { scale: 1.1 });
  mappings.forExhibit('pond', file).write('media', { scale: 0.45 });
  mappings.flush();

  assert.deepEqual(mappings.forExhibit('pond', file).read('media'), { scale: 0.45 });
  assert.deepEqual(createProjectMappings(() => storage).forExhibit('pond').read('media'), { scale: 1.1 });
});

test('unavailable storage keeps mapping edits available while the page is open', () => {
  const mappings = createProjectMappings(() => { throw new Error('Storage unavailable'); });
  mappings.forExhibit('pond').write('media', { fit: 'stretch' });
  assert.equal(mappings.flush(), false);
  assert.deepEqual(mappings.forExhibit('pond').read('media'), { fit: 'stretch' });
});

test('model mapping restores pose, native offsets, and light strength for shaded and unlit pieces', () => {
  const object = new Group();
  const shader = new ShaderMaterial({ uniforms: { uExhibitLight: { value: 1 } } });
  const unlit = new MeshBasicMaterial({ color: '#aabbcc' });
  const initialColor = unlit.color.clone();
  const geometry = new BoxGeometry();
  object.add(new Mesh(geometry, shader), new Mesh(geometry, unlit));
  const layer = new ExhibitModel(object, { offset: new Vector3(0, -0.12, 0) });
  try {
    applyModelMapping(layer, { scale: 1.6, offset: { x: 1.25, y: 'invalid' }, faceScreen: true, lightIntensity: 0.3 });
    layer.fitToBox(new Vector3(4, 4, 4));
    layer.updatePose(0);
    assert.deepEqual(layer.pivot.position.toArray(), [1.25, -0.12, 0]);
    assert.equal(layer.faceScreen, true);
    assert.equal(shader.uniforms.uExhibitLight.value, 0.3);
    assert.ok(unlit.color.equals(initialColor.clone().multiplyScalar(0.3)));
    assert.equal(mappingValues({ layer }).lightIntensity, 0.3);

    applyModelMapping(layer, { lightIntensity: 1 });
    layer.updatePose(0);
    assert.ok(unlit.color.equals(initialColor));
  } finally {
    layer.dispose();
  }
});

import { projectMappingDefaults } from './project-mapping-defaults.js';

const storagePrefix = 'portfolio-gallery-mapping-v1';

export const mediaControls = [
  ['orientation', 'Orientation', ['front', 'floor']],
  ['fit', 'Fit', ['contain', 'cover', 'stretch']],
  ['gamma', 'Gamma', 0.4, 3, 0.01],
  ['flipX', 'Flip horizontally'],
  ['intensity', 'Intensity', 0, 4, 0.01],
  ['offset', 'Plane offset', -3, 3, 0.02],
  ['scale', 'Scale', 0.25, 1.5, 0.01],
];

export const fitControl = ['fill', 'Fit to exhibit', 0.1, 1.2, 0.01];
export const modelControls = [
  ['scale', 'Scale', 0.1, 3, 0.01],
  ['spin', 'Spin (rad/s)', -1.5, 1.5, 0.01],
  ['yaw', 'Yaw', -Math.PI, Math.PI, 0.01],
  ['tilt', 'Tilt', -1, 1, 0.01],
  ['animSpeed', 'Animation speed', 0, 3, 0.01],
  ['lightIntensity', 'Light intensity (×)', 0, 3, 0.01],
];

export const offsetControls = [
  ['x', 'Offset X', -10, 10, 0.05],
  ['y', 'Offset Y', -4, 4, 0.05],
  ['z', 'Offset Z', -4, 4, 0.05],
];

const modelOptions = [fitControl, ...modelControls];

function validValues(source, controls) {
  const values = {};
  for (const [key, , min, max] of controls) {
    const value = source?.[key];
    if (Array.isArray(min)) {
      if (min.includes(value)) values[key] = value;
    } else if (min === undefined) {
      if (typeof value === 'boolean') values[key] = value;
    } else if (Number.isFinite(value)) {
      values[key] = Math.min(max, Math.max(min, value));
    }
  }
  return values;
}

export function createMediaView(saved, defaults) {
  return {
    fit: 'contain', orientation: 'front', offset: 0, scale: 1, flipX: false, gamma: 1, intensity: 1,
    ...validValues(defaults, mediaControls),
    ...validValues(saved, mediaControls),
  };
}

export function applyModelMapping(layer, saved, defaults) {
  Object.assign(layer.opts, validValues(defaults, modelOptions), validValues(saved, modelOptions));
  Object.assign(layer.opts.offset, validValues(defaults?.offset, offsetControls), validValues(saved?.offset, offsetControls));
  const faceScreen = typeof saved?.faceScreen === 'boolean' ? saved.faceScreen : defaults?.faceScreen;
  if (typeof faceScreen === 'boolean') layer.faceScreen = faceScreen;
}

export function mappingValues(frame) {
  const layer = frame.layer;
  if (!layer.object) return { ...frame.mediaView };
  return {
    ...validValues(layer.opts, modelOptions),
    offset: validValues(layer.opts.offset, offsetControls),
    faceScreen: layer.faceScreen,
  };
}

export function createProjectMappings(storage = () => globalThis.localStorage) {
  const edits = new Map();
  const previews = new WeakMap();
  const pending = new Map();
  let timer;
  let storageAvailable = true;

  function flush() {
    clearTimeout(timer);
    timer = undefined;
    if (pending.size) {
      storageAvailable = true;
      for (const [key, values] of pending) {
        try {
          storage().setItem(key, JSON.stringify(values));
        } catch {
          storageAvailable = false;
        }
      }
      pending.clear();
    }
    return storageAvailable;
  }

  function forExhibit(projectId, file) {
    const keyFor = kind => `${storagePrefix}:${projectId}:${kind}`;
    let draft;
    if (file) {
      draft = previews.get(file) || new Map();
      previews.set(file, draft);
    }
    return {
      defaults: file ? undefined : projectMappingDefaults[projectId],
      read(kind) {
        const key = keyFor(kind);
        if (draft) return draft.get(key);
        if (edits.has(key)) return edits.get(key);
        try {
          return JSON.parse(storage().getItem(key));
        } catch {
          return undefined;
        }
      },
      write(kind, values) {
        const key = keyFor(kind);
        if (draft) {
          draft.set(key, values);
          return;
        }
        // Keep reads current while a slider is moving and coalesce synchronous storage writes.
        edits.set(key, values);
        pending.set(key, values);
        timer ??= setTimeout(flush, 150);
      },
    };
  }

  return { forExhibit, flush };
}

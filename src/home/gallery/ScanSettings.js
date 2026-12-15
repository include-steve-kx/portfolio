const storageKey = 'portfolio-gallery-scan-v1';

export const scanDefaults = Object.freeze({
  enabled: true, duration: 0.8, color: '#8bdcff',
  lineWidth: 1, lineBrightness: 1.3, trail: 1.2,
  crossSize: 9.5, stroke: 1.2, spacing: 50, crossBrightness: 1,
  clayBrightness: 0.6, clayDetail: 1,
  glassEnabled: true, refraction: 4, dispersion: 1, sheen: 0.3, flutter: 0.005, flutterRate: 0.4,
});

export const glassControls = [
  ['refraction', 'Refraction', 0, 4, 0.05],
  ['dispersion', 'Dispersion', 0, 1, 0.01],
  ['sheen', 'Sheen', 0, 0.3, 0.005],
  ['flutter', 'Flutter', 0, 0.12, 0.001],
  ['flutterRate', 'Flutter speed', 0, 4, 0.05],
];

export const scanControls = [
  ['duration', 'Duration (s)', 0.4, 10, 0.05],
  ['lineWidth', 'Line width (×)', 0.1, 5, 0.05],
  ['lineBrightness', 'Line brightness', 0, 4, 0.05],
  ['trail', 'Trail length (×)', 0.05, 3, 0.05],
  ['crossSize', 'Cross size (cm)', 1, 20, 0.1],
  ['stroke', 'Stroke (cm)', 0.1, 4, 0.1],
  ['spacing', 'Spacing (cm)', 10, 100, 1],
  ['crossBrightness', 'Cross brightness', 0, 4, 0.05],
  ['clayBrightness', 'Clay brightness', 0, 3, 0.05],
  ['clayDetail', 'Clay detail', 0, 3, 0.05],
];

export function loadScanSettings(storage = () => globalThis.localStorage) {
  const settings = { ...scanDefaults };
  let saved;
  try { saved = JSON.parse(storage().getItem(storageKey)); } catch { return settings; }
  if (typeof saved?.enabled === 'boolean') settings.enabled = saved.enabled;
  if (typeof saved?.glassEnabled === 'boolean') settings.glassEnabled = saved.glassEnabled;
  if (typeof saved?.color === 'string' && /^#[0-9a-f]{6}$/i.test(saved.color)) settings.color = saved.color;
  for (const [key, , min, max] of [...scanControls, ...glassControls]) {
    if (Number.isFinite(saved?.[key])) settings[key] = Math.min(max, Math.max(min, saved[key]));
  }
  return settings;
}

export function saveScanSettings(settings, storage = () => globalThis.localStorage) {
  try {
    storage().setItem(storageKey, JSON.stringify(settings));
    return true;
  } catch {
    return false;
  }
}

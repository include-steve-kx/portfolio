import assert from 'node:assert/strict';
import test from 'node:test';
import { loadScanSettings, saveScanSettings, scanDefaults } from '../src/home/gallery/ScanSettings.js';

test('settings survive reload and invalid or blocked storage cannot break startup', () => {
  let value;
  const storage = () => ({ getItem: () => value, setItem: (_, json) => { value = json; } });
  const settings = { ...scanDefaults, enabled: false, duration: 3.5, color: '#44ffaa', stroke: 2.2,
    glassEnabled: false, flutterRate: 2.5, sheen: .1, dispersion: .4 };
  assert.equal(saveScanSettings(settings, storage), true);
  assert.deepEqual(loadScanSettings(storage), settings);
  value = JSON.stringify({ duration: -1, spacing: 0, color: 'bad', enabled: 'yes', progress: 70, stroke: null });
  assert.deepEqual(loadScanSettings(storage), { ...scanDefaults, duration: .4, spacing: 10 });
  value = 'not JSON';
  assert.deepEqual(loadScanSettings(storage), scanDefaults);
  const blocked = () => { throw new Error('blocked'); };
  assert.deepEqual(loadScanSettings(blocked), scanDefaults);
  assert.equal(saveScanSettings(settings, blocked), false);
});

test('fresh visits and reset use the tuned startup scan and glass defaults', () => {
  const expected = {
    enabled: true, duration: .8, color: '#8bdcff', lineWidth: 1, lineBrightness: 1.3, trail: 1.2,
    crossSize: 9.5, stroke: 1.2, spacing: 50, crossBrightness: 1, clayBrightness: .6, clayDetail: 1,
    glassEnabled: true, refraction: 4, dispersion: 1, sheen: .3, flutter: .005, flutterRate: .4,
  };
  const load = values => loadScanSettings(() => ({ getItem: () => JSON.stringify(values) }));
  assert.deepEqual(scanDefaults, expected);
  assert.deepEqual(load(null), expected);
  assert.deepEqual(load({ lineBrightness: .2 }), { ...expected, lineBrightness: .2 });
  const customized = load({ duration: 1.5, dispersion: 5, flutter: -1 });
  assert.equal(customized.duration, 1.5);
  assert.equal(customized.dispersion, 1);
  assert.equal(customized.flutter, 0);
});

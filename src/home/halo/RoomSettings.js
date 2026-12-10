import GUI from 'lil-gui';

function uniformControls(folder, uniforms, controls) {
  for (const [key, label, min, max, step = 0.01] of controls) {
    folder.add(uniforms[key], 'value', min, max, step).name(label);
  }
}

const surfaceControls = [
  ['uStains', 'Stains', 0, 3],
  ['uSmudges', 'Smudges', 0, 3],
  ['uSmudgeSoftness', 'Smudge softness', 0, 4],
  ['uGrain', 'Fine texture', 0, 2],
  ['uTextureScale', 'Texture scale', 0.25, 4],
];

export function createRoomSettings(mount, floor, gallery) {
  const gui = new GUI({ container: mount, title: 'Room settings' });
  if (gallery) {
    const glass = gui.addFolder('Glass');
    uniformControls(glass, gallery.surface, [
      ...surfaceControls,
      ['uFrontOpacity', 'Front tint opacity', 0, 0.6, 0.001],
      ['uRearOpacity', 'Rear tint opacity', 0, 0.6, 0.001],
      ['uReflection', 'Glancing reflection', 0, 3],
      ['uRoughnessBias', 'Roughness', 0, 1],
      ['uSeams', 'Seam visibility', 0, 3],
      ['uRailStrength', 'Light strip brightness', 0, 4],
      ['uRailWidth', 'Light strip width', 0.1, 4],
    ]);
    const tint = gallery.surface.uTint.value;
    glass.addColor({ tint: '#' + tint.getHexString() }, 'tint').name('Glass tint').onChange(value => tint.set(value));
    glass.close();
  }
  const floorFolder = gui.addFolder('Floor');
  uniformControls(floorFolder, floor, [
    ...surfaceControls,
    ['uStrength', 'Reflection strength', 0, 3],
    ['uBlur', 'Reflection blur', 0, 4],
    ['uRoughnessBias', 'Roughness bias', -0.2, 0.5],
  ]);
  floorFolder.close();
  return gui;
}

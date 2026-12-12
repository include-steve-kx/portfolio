/** Release the resources owned by a model or a room. Render targets have their own owners. */
export function disposeModelResources(root) {
  const geometries = new Set(), materials = new Set(), skeletons = new Set();
  const textures = new Set(), bitmaps = new Set();
  root.traverse(mesh => {
    if (mesh.isInstancedMesh) mesh.dispose();
    if (mesh.geometry) geometries.add(mesh.geometry);
    if (mesh.material) for (const material of [].concat(mesh.material)) materials.add(material);
    if (mesh.skeleton) skeletons.add(mesh.skeleton);
  });
  for (const material of materials) {
    for (const value of Object.values(material)) if (value?.isTexture) textures.add(value);
    for (const uniform of Object.values(material.uniforms || {})) if (uniform.value?.isTexture) textures.add(uniform.value);
    material.dispose();
  }
  for (const texture of textures) {
    if (texture.renderTarget) continue;
    if (typeof ImageBitmap !== 'undefined' && texture.image instanceof ImageBitmap) bitmaps.add(texture.image);
    texture.dispose();
  }
  for (const bitmap of bitmaps) bitmap.close();
  for (const geometry of geometries) geometry.dispose();
  for (const skeleton of skeletons) skeleton.dispose();
}

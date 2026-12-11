import { readFile, access } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import assert from 'node:assert/strict';
import { allProjects as projects } from '../src/data/projects.js';

const { files } = JSON.parse(await readFile(new URL('../docs/content-manifest.json', import.meta.url)));
const intentionalRuntimeChanges = new Set([
  'public/about/Splatting.js', 'public/about/index.js',
  'public/htmlElements/backButton.js', 'public/htmlElements/style.css',
  'public/htmlElements/abstract.js', 'public/htmlElements/video.js',
]);
const legacyProjectPages = new Set(projects.filter(project => project.href.endsWith('/index.html'))
  .map(project => `public/${project.href}`));
const transitionMarkup = /^\t\t<style id="project-transition">\n[\s\S]*?^\t\t<\/style>\n/m;
let preserved = 0;
for (const file of files) {
  const bytes = await readFile(new URL(`../${file.path}`, import.meta.url));
  if (!intentionalRuntimeChanges.has(file.path)) {
    let originalContent = bytes;
    if (legacyProjectPages.has(file.path)) {
      const html = bytes.toString('utf8');
      assert.match(html, transitionMarkup, `${file.path} is missing the page transition opt-in`);
      originalContent = html.replace(transitionMarkup, '');
    }
    assert.equal(createHash('sha256').update(originalContent).digest('hex'), file.sha256, `${file.path} was changed`);
    preserved++;
  }
  const deployedBytes = await readFile(new URL(`../dist/${file.path.replace(/^public\//, '')}`, import.meta.url));
  assert.deepEqual(deployedBytes, bytes, `${file.path} differs from the built copy`);
}
for (const project of projects) {
  if (!/^https?:/.test(project.href)) {
    const destination = project.href.split('?')[0];
    await access(new URL(`../dist/${destination.endsWith('/') ? `${destination}index.html` : destination}`, import.meta.url));
  }
  await access(new URL(`../dist/${project.image || `lab-previews/${project.id}.jpg`}`, import.meta.url));
}
console.log(`${preserved} original files match their baseline content. ${intentionalRuntimeChanges.size} shared About and project UI files intentionally updated.`);
console.log(`All ${files.length} original public files are present in the build; all ${projects.length} project destinations/previews are available.`);

import assert from 'node:assert/strict';
import { readFile, stat } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { allProjects as projects } from '../src/data/projects.js';

const read = path => readFile(new URL(`../${path}`, import.meta.url), 'utf8').then(JSON.parse);
const manifest = await read('public/project-previews/manifest.json');
const previews = await read('src/data/project-previews.json');
assert.equal(manifest.count, projects.length);
assert.deepEqual(Object.keys(previews).sort(), projects.map(project => project.id).sort());
assert.equal(new Set(manifest.recordings.map(record => record.id)).size, projects.length);
const ffprobe = process.env.FFPROBE || '/opt/homebrew/bin/ffprobe';
for (const project of projects) {
  const preview = previews[project.id];
  const record = manifest.recordings.find(record => record.id === project.id);
  assert.equal(project.video, preview.video);
  assert.equal(project.image, preview.image);
  assert.equal(record.posterTimeSeconds, 1);
  for (const [key, hash] of [['video', 'videoSha256'], ['image', 'posterSha256']]) {
    const file = new URL(`../public/${preview[key]}`, import.meta.url);
    const bytes = await readFile(file);
    assert.equal(createHash('sha256').update(bytes).digest('hex'), record[hash], `${project.id}: changed ${key}`);
    assert((await stat(new URL(`../dist/${preview[key]}`, import.meta.url))).size === bytes.length, `${project.id}: missing built ${key}`);
  }
  const probe = JSON.parse(execFileSync(ffprobe, ['-v', 'error', '-show_entries', 'format=duration:stream=codec_name,codec_type,width,height,nb_frames', '-of', 'json', new URL(`../public/${preview.video}`, import.meta.url).pathname], { encoding: 'utf8' }));
  assert.equal(Number(probe.format.duration), 10, `${project.id}: duration`);
  assert.equal(probe.streams.length, 1, `${project.id}: previews must be silent`);
  const stream = probe.streams[0];
  assert.equal(stream.codec_name, 'h264');
  assert.equal(Number(stream.nb_frames), 300);
  assert.equal(stream.width, preview.width);
  assert.equal(stream.height, preview.height);
  assert(!/\/Users\/|token=|api_key=/.test(JSON.stringify(record)), `${project.id}: private capture data in public manifest`);
}
assert.equal(manifest.recordings.find(r => r.id === 'aer0lith').source.revision, 'a66d880fac46a3514bad4140eefaaa46eee90039');
assert.equal(manifest.recordings.filter(r => r.captureKind === 'original-demo-excerpt').length, 9);
console.log(`Verified ${projects.length} silent 10-second recordings, matching posters, source records, original Aer0lith selection and built assets.`);

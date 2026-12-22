import { readFile, access } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import assert from 'node:assert/strict';
import { hiddenProjects } from '../src/data/projects.js';
import { projectTimelines } from '../src/work/progression-data.js';

const read = async path => JSON.parse(await readFile(new URL(`../${path}`, import.meta.url), 'utf8'));
const stories = await read('src/data/stories.json');
const previews = await read('src/data/project-previews.json');
const manifest = await read('public/work-media/manifest.json');
assert.deepEqual(stories.map(p => p.id).sort(), ['vertical-transit','buffer-experiments','pond','aer0lith','fieldframe','retarget-lab','cyberia','escher-infinite-2','lookout-aerial'].sort());
const all = stories.flatMap(project => project.tracks.flatMap(track => track.frames.map(frame => ({ project, track, frame }))));
assert.equal(all.length, manifest.frameCount);
assert.equal(new Set(all.map(({ frame }) => frame.id)).size, all.length, 'Frame IDs must remain unique for saved choices');
assert.equal(manifest.frames.length, all.length);
assert(!/\/Users\/|\/home\/|127\.0\.0\.1|localhost/.test(JSON.stringify(stories)), 'Public project records must not expose local source paths');

for (const project of stories) {
  assert(project.hero && project.sections.length && project.diagram.nodes.length, `${project.id}: incomplete case study`);
  const article = await read(`src/data/articles/${project.id}.json`);
  const [recording, opening, ...body] = article.blocks;
  assert.equal(article.layout, 'study');
  assert.deepEqual(article.metadata.map(field => field.term), ['Year', 'Type', 'Role']);
  assert.ok(article.metadata.every(field => field.value));
  assert.equal(recording.type, 'video');
  if (recording.src !== previews[project.id].video) {
    assert.ok(recording.src.startsWith(`work-media/${project.id}/`) &&
      manifest.files.some(file => file.path === recording.src), `${project.id}: demo is missing from the media manifest`);
  }
  assert.equal(recording.poster, previews[project.id].image);
  assert.ok(recording.caption && opening.type === 'opening' && opening.text, `${project.id}: missing written case study`);
  const chapters = body.filter(block => block.type === 'chapter');
  assert.ok(chapters.length, `${project.id}: expected at least one chapter`);
  const shownFigures = chapters.flatMap(chapter => chapter.blocks.filter(block => block.type === 'grid')
    .flatMap(grid => grid.items.map(shot => shot.src)));
  const availableFigures = (project.gallery || []).map(shot => shot.image);
  if (project.presentation === 'gallery') availableFigures.push(project.hero);
  assert.deepEqual(shownFigures.sort(), availableFigures.sort(), `${project.id}: missing, repeated, or unknown case-study image`);
  assert.equal(chapters.flatMap(chapter => chapter.blocks.filter(block => block.type === 'timeline')).length, project.presentation === 'history' ? 1 : 0);
  const page = await readFile(new URL(`../dist/work/${project.id}/index.html`, import.meta.url), 'utf8');
  assert.equal(page.includes('<meta name="robots" content="noindex">'), hiddenProjects.has(project.id));
  if (['aer0lith','cyberia','lookout-aerial'].includes(project.id)) {
    assert.equal(project.presentation,'history');
    assert.equal(project.tracks.length,1,`${project.id}: must use a single image pool`);
    assert.equal(project.tracks[0].id,'all-images');
    const timelines = projectTimelines(project);
    assert.equal(timelines.length, project.id === 'lookout-aerial' ? 3 : 1, `${project.id}: incorrect public timeline count`);
    const shown = timelines.flatMap(timeline => timeline.frames.map(frame => frame.id));
    const selected = project.curation.selectedFrameIds;
    assert.equal(new Set(shown).size, shown.length, `${project.id}: image repeated across public timelines`);
    assert.deepEqual([...shown].sort(), [...selected].sort(), `${project.id}: selection missing or excluded image returned`);
    assert.deepEqual(project.tracks[0].frames.map(frame => frame.id).sort(), [...selected].sort());
  } else {
    assert.equal(project.presentation,'gallery');
    assert(project.gallery.length,`${project.id}: missing focused details`);
  }
  const nodes = new Set(project.diagram.nodes.map(node => node.id));
  for (const edge of project.diagram.edges) assert(nodes.has(edge.from) && nodes.has(edge.to), `${project.id}: invalid diagram edge`);
  if (project.diagram.layout) {
    const layout=project.diagram.layout;
    const positions=project.diagram.nodes.map(node=>layout.positions[node.id]);
    assert(positions.every(position=>position?.length===2 && position.every(Number.isInteger) && position[0]>=0 && position[0]<layout.columns && position[1]>=0 && position[1]<layout.rows),`${project.id}: invalid diagram placement`);
    assert.equal(new Set(positions.map(position=>position.join(','))).size,positions.length,`${project.id}: overlapping diagram nodes`);
  }
  await access(new URL(`../public/${project.hero}`, import.meta.url));
}
const close = (a,b) => a.length === b.length && a.every((v,i) => Math.abs(v-b[i]) < 1e-6);
const histories = new Set(['aer0lith','cyberia','lookout-aerial']);
const capturedPixels = new Set();
for (const { project, track, frame } of all) {
  assert(frame.description && frame.label && frame.sourceKind, `${frame.id}: missing context`);
  assert(frame.conditions?.camera || track.conditions?.camera || project.id === 'fieldframe' || project.id === 'retarget-lab', `${frame.id}: missing camera notes`);
  if (frame.sourceKind === 'commit') assert(/^[a-f0-9]{40}$/.test(frame.commit), `${frame.id}: invalid commit`);
  if (histories.has(project.id)) {
    assert.equal(frame.capture.schema, 'visible-history-v2', `${frame.id}: obsolete capture contract`);
    assert.equal(frame.capture.sourceRevision, frame.commit, `${frame.id}: source pin mismatch`);
    assert.equal(frame.capture.sourceReady, true);
    assert.equal(frame.capture.nativeApplication, true);
    assert.equal(frame.capture.visualAmplification, false);
    assert.equal(frame.capture.featureEvidence.visible, true);
    assert.equal(frame.capture.featureEvidence.claim, frame.description);
    assert(frame.capture.featureEvidence.visualReview.length > 30, `${frame.id}: missing pixel review`);
    assert(['visible-history-20261203','visible-history-20261204'].includes(frame.captureRevision), `${frame.id}: unknown review revision`);
    assert(/^[a-f0-9]{64}$/.test(frame.sourceCaptureSha256));
    assert(!capturedPixels.has(frame.sourceCaptureSha256), `${frame.id}: exact repeated source image`);
    capturedPixels.add(frame.sourceCaptureSha256);
    assert.equal(typeof frame.conditions.fixture, 'string', `${frame.id}: unreadable fixture description`);
  }
  if (project.id === 'aer0lith') {
    assert.equal(frame.capture.nativeCameraMode, 'chase');
    assert.equal(frame.capture.cameraNumber, 2);
    assert.equal(frame.capture.camera.mode, 'chase');
    assert(frame.capture.camera.fov >= 50 && frame.capture.camera.fov <= 100, `${frame.id}: invalid native FOV`);
    assert(Object.values(frame.capture.assertions).every(Boolean), `${frame.id}: failed native feature gate`);
    assert(!/scan-glass/.test(frame.capture.featureKey));
    assert(frame.capture.nativeStart.position.length === 3 && frame.capture.nativeStart.orientation.length === 4);
    assert(close(frame.capture.nativeStart.position,[22.973896084135838,86.69015922134116,0]), `${frame.id}: flight start moved`);
    if (frame.capture.capturePose) assert(frame.capture.capturePose.maximumComponentError<1e-6);
  }
  if (project.id === 'cyberia') {
    assert.equal(frame.capture.nativeCameraMode,'third');
    assert.equal(frame.capture.room, 'warehouse');
    assert.equal(frame.capture.nativeGpuErrors, 0);
    assert(close(frame.capture.player, [0,.006,4.275]), `${frame.id}: warehouse player moved`);
    assert(close(frame.capture.camera.position, [0,2.106,5.575]), `${frame.id}: native third-person camera moved`);
    assert.equal(frame.capture.camera.fov,65);
    assert(frame.capture.cameraGuard.frames >= 40);
    assert.equal(frame.capture.cameraGuard.frames,frame.capture.nativeFrames);
    assert(frame.capture.cameraGuard.maximumPlayerError < 2e-5);
    assert(frame.capture.cameraGuard.maximumPositionError < 2e-5);
    assert(frame.capture.assertions.every(item => item.pass), `${frame.id}: failed native feature gate`);
    const freshness=frame.capture.nativeFacts.frameFreshness;
    if (frame.captureRevision === 'visible-history-20261204' && !/01-anatomy|02-pbr/.test(frame.capture.featureKey)) {
      assert.equal(freshness.uniqueRendererTicks,frame.capture.nativeFrames,`${frame.id}: stale native effect frames`);
      if (freshness.lensDelta !== null) assert.equal(freshness.lensDelta,frame.capture.nativeFrames);
      if (freshness.paintingDelta !== null) assert.equal(freshness.paintingDelta,frame.capture.nativeFrames);
    }
    if (/ascii|arms|effects-ui|oil/.test(frame.capture.featureKey)) {
      assert.equal(freshness.uniqueRendererTicks,40, `${frame.id}: stale GPU frames`);
      assert.equal(freshness.lensDelta,40);
      if (/oil/.test(frame.capture.featureKey)) assert.equal(freshness.paintingDelta,40);
    }
  }
  if (project.id === 'lookout-aerial') {
    assert.equal(frame.capture.cameraMode,'skyview');
    assert.equal(frame.capture.nativeCameraMode,1);
    assert.equal(frame.capture.nativeMainBootstrap,true);
    assert.equal(frame.capture.nativeAerialInitialized,true);
    assert.equal(frame.capture.aerialActive,true);
    assert.equal(frame.capture.arActive,false);
    assert.equal(frame.capture.screenMode.leftPanelMode,false);
    assert(frame.capture.camera.behindOwnshipMeters>0);
    assert(frame.capture.ownship.hullLoaded && frame.capture.ownship.hullMeshes>0);
    assert(frame.capture.ownship.drawCallsObserved>=3);
    assert(frame.capture.scene.chartRenderedFeatures>0 && frame.capture.scene.tilesLoaded);
    assert(frame.capture.scene.canvas.width>=1200, `${frame.id}: partial Aerial canvas`);
    assert.equal(frame.capture.errors.length,0);
  }
}
for (const project of stories.filter(project=>histories.has(project.id))) {
  const frames=project.tracks[0].frames;
  assert.equal(new Set(frames.map(frame=>frame.description)).size,frames.length,`${project.id}: repeated descriptions`);
  for (let i=1;i<frames.length;i++) {
    assert(Date.parse(frames[i].date)>=Date.parse(frames[i-1].date),`${project.id}: source chronology changed`);
  }
}
for (const file of manifest.files) {
  assert(file.path.startsWith('work-media/') && !file.path.includes('..'));
  const bytes=await readFile(new URL(`../public/${file.path}`,import.meta.url));
  assert.equal(createHash('sha256').update(bytes).digest('hex'),file.sha256,`${file.path}: stale media hash`);
  const built=await readFile(new URL(`../dist/${file.path}`,import.meta.url));
  assert.deepEqual(built,bytes,`${file.path}: build omitted or changed media`);
}
console.log(`Verified ${stories.length} case studies, ${all.length} uniquely identified frames, source pins, visible-feature reviews, native cameras, diagrams, and ${manifest.files.length} built media files.`);

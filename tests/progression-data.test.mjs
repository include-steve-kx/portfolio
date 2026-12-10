import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { projectTimelines, initialTimeline } from '../src/work/progression-data.js';

const stories = JSON.parse(await readFile(new URL('../src/data/stories.json', import.meta.url), 'utf8'));
const selection = JSON.parse(await readFile(new URL('../docs/research/selected-timelines-20261208.json', import.meta.url), 'utf8'));

test('the public timelines contain exactly the user-selected images and no exclusions', () => {
  for (const [id, approved] of Object.entries(selection.projects)) {
    const project = stories.find(story => story.id === id);
    const timelines = projectTimelines(project);
    const ids = timelines.flatMap(timeline => timeline.frames.map(frame => frame.id));
    assert.deepEqual([...ids].sort(), [...approved.selected].sort());
    assert.equal(new Set(ids).size, ids.length);
    for (const excluded of approved.excluded) assert(!ids.includes(excluded));
    if (id !== 'lookout-aerial') assert.deepEqual(ids, approved.selected, `${id}: the saved order changed`);
  }
});

test('LOOKOUT separates all three focused designs and puts rocks and aids with the world', () => {
  const project = stories.find(story => story.id === 'lookout-aerial');
  const timelines = projectTimelines(project);
  assert.deepEqual(timelines.map(timeline => [timeline.key, timeline.frames.length]), [['world', 15], ['hazards', 6], ['bridges', 5]]);
  const [world, hazards, bridges] = timelines.map(timeline => timeline.frames.map(frame => frame.id));
  assert.equal(world[0], 'lookout-aerial-v2-3-4-0-harbor');
  assert.equal(world.at(-1), 'lookout-aerial-v2-3-5-12-wind-ais');
  assert(world.indexOf('lookout-aerial-v2-3-5-4-rocks-terrain') < world.indexOf('lookout-aerial-v3-tide-early'));
  assert(world.indexOf('lookout-aerial-v2-3-5-7-navigation') < world.indexOf('lookout-aerial-v3-tide-early'));
  assert.equal(hazards[0], 'lookout-aerial-v3-cv-l1');
  assert.equal(hazards.at(-1), 'lookout-aerial-v2-3-5-7-alerts');
  assert.equal(bridges[0], 'lookout-aerial-v3-bridge-plain-terrain');
  assert.equal(bridges.at(-1), 'lookout-aerial-v2-3-5-11-bridge-terrain');
  const approved = selection.projects['lookout-aerial'].selected;
  for (const timeline of timelines.slice(1)) assert.deepEqual(timeline.frames.map(frame => frame.id), approved.filter(id => timeline.frameIds.includes(id)));
});

test('old frame links resolve to the right focused viewer, with independent namespaced IDs', () => {
  const timelines = projectTimelines(stories.find(story => story.id === 'lookout-aerial'));
  assert.equal(initialTimeline(timelines, null, 'lookout-aerial-v3-cv-l3').key, 'hazards');
  assert.equal(initialTimeline(timelines, 'bridges').key, 'bridges');
  assert.equal(initialTimeline(timelines, 'missing', 'removed-image').key, 'world');
  assert.equal(new Set(timelines.map(timeline => timeline.id)).size, 3);
});

test('shared source context is retained while frame-specific conditions win', () => {
  const project = { id: 'example', title: 'Example', tracks: [{ conditions: { camera: 'native camera', start: 'shared start' }, note: 'source note', frames: [{ id: 'one', conditions: { start: 'specific event' } }] }], timelines: [{ id: 'feature', title: 'Feature', frameIds: ['one'] }] };
  const [timeline] = projectTimelines(project);
  assert.equal(timeline.frames[0].conditions.camera, 'native camera');
  assert.equal(timeline.frames[0].conditions.start, 'specific event');
  assert.equal(timeline.frames[0].comparisonNote, 'source note');
  assert.equal(project.tracks[0].frames[0].conditions.camera, undefined);
  assert.throws(() => projectTimelines({ ...project, timelines: [{ id: 'bad', frameIds: ['excluded'] }] }), /missing selected image/);
});

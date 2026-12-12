import assert from 'node:assert/strict';
import test from 'node:test';
import { PerspectiveCamera } from 'three';
import { createPortfolioUrlWriter, projectDestination, projectReturn } from '../src/site/project-navigation.js';
import { bindGalleryPointer } from '../src/home/gallery/pointer.js';

const base = new URL('https://example.github.io/portfolio/');
const detail = new URL('work/pond/', base);
const backFrom = options => projectReturn({ page: detail, base, projectId: 'pond', ...options });

test('tapping a live exhibit opens its project and dragging still reaches the interaction', () => {
  const canvas = Object.assign(new EventTarget(), {
    getBoundingClientRect: () => ({ left: 0, top: 0, width: 300, height: 300 }),
    classList: { toggle() {} },
  });
  const movements = [];
  const slot = { layer: { pointer: uv => movements.push(uv) } };
  const uv = { x: 0.5, y: 0.5 };
  let opened = 0;
  const pointer = bindGalleryPointer(canvas, new PerspectiveCamera(), { pick: () => ({ slot, uv }) },
    { currentSlot: slot }, () => { opened++; });
  function touch(name, x) {
    canvas.dispatchEvent(Object.assign(new Event(name), {
      clientX: x, clientY: 150, pointerType: 'touch', pointerId: 1, isPrimary: true, button: 0, buttons: 1,
    }));
  }
  try {
    touch('pointerdown', 150);
    touch('pointerup', 150);
    assert.equal(opened, 1);
    touch('pointerdown', 150);
    touch('pointermove', 180);
    touch('pointermove', 150);
    touch('pointerup', 150);
    assert.equal(opened, 1, 'a drag that returns to the same point does not open the project');
    assert.deepEqual(movements, [uv, uv, null]);
  } finally {
    pointer.dispose();
  }
});

test('back restores the immediately previous project with its selected frame', () => {
  const previous = new URL('work/aer0lith/?timeline=flight&frame=scan#changing-the-scan', base);
  const page = projectDestination(detail, base, new URL('lab/?view=grid&project=pond', base));
  assert.deepEqual(backFrom({ page, previous }), { href: previous.href, useHistory: true });
});

test('a project link carries the filtered lab and selected project to a new tab', () => {
  const source = new URL('lab/?view=carousel&category=simulation&project=pond', base);
  const page = projectDestination(detail, base, source);
  assert.deepEqual(backFrom({ page }), { href: source.href, useHistory: false });
  assert.equal(new URL(page).pathname, detail.pathname);
});

test('a gallery return preserves the camera, guide, project, and category', () => {
  const source = new URL('?debug=&camera=side&guide=1#project=dora&category=game', base);
  const page = projectDestination('dora/index.html', base, source);
  assert.equal(new URL(page).searchParams.get('from'), '/portfolio/?debug=&camera=side&guide=1#project=dora&category=game');
  assert.deepEqual(backFrom({ page, previous: source }), { href: source.href, useHistory: true });
});

test('chained links keep just an immediate return location and leave external links intact', () => {
  const source = new URL('work/buffer-experiments/?from=%2Fportfolio%2Flab%2F', base);
  const page = projectDestination('bufferJS/index.html', base, source);
  assert.equal(new URL(page).searchParams.get('from'), '/portfolio/work/buffer-experiments/');
  const external = 'https://www.reer.co/';
  assert.equal(projectDestination(external, base, source), external);
});

test('a direct visit or an unsafe return opens the matching gallery exhibit', () => {
  const expected = { href: new URL('#project=pond', base).href, useHistory: false };
  for (const from of ['https://somewhere.example/', '//somewhere.example', '/outside/', '/portfolio/media.jpg', detail.pathname]) {
    const page = new URL(detail);
    page.searchParams.set('from', from);
    assert.deepEqual(backFrom({ page, previous: new URL(from, base) }), expected);
  }
  assert.deepEqual(backFrom({ referrer: new URL('index.html', base) }), expected);
  assert.deepEqual(backFrom({}), expected);
});

test('Back skips alternate URLs and timeline frames for the same detail document', () => {
  const gallery = new URL('#project=pond&category=computational-art', base);
  const page = projectDestination('work/pond/?frame=new#chapter', base, gallery);
  const previous = new URL('work/pond/index.html?frame=old', base);
  assert.deepEqual(backFrom({ page, previous }), { href: gallery.href, useHistory: false });
  assert.deepEqual(backFrom({ page, previous: new URL('models/', base) }), { href: gallery.href, useHistory: false });
});

test('root-hosted portfolio links round trip through detail pages', () => {
  const root = new URL('https://example.com/');
  const source = new URL('#project=dora&category=game', root);
  const page = projectDestination('dora/index.html', root, source);
  assert.equal(new URL(page).pathname, '/dora/index.html');
  assert.deepEqual(projectReturn({ page, base: root, projectId: 'dora' }), { href: source.href, useHistory: false });
});

test('the URL writer coalesces rapid updates and leaves browser traversal intact', () => {
  const location = new URL('lab/?view=grid', base);
  const writes = [];
  const state = { retained: true };
  let clock = 0;
  let scheduled;
  const browser = Object.assign(new EventTarget(), {
    location,
    history: {
      state,
      replaceState(savedState, _, url) {
        assert.equal(savedState, state);
        location.href = url.href;
        writes.push(url.href);
      },
    },
    performance: { now: () => clock },
    setTimeout(callback, delay) {
      assert.ok(delay > 0);
      assert.equal(scheduled, undefined);
      scheduled = callback;
      return 1;
    },
    clearTimeout() { scheduled = undefined; },
  });
  const writer = createPortfolioUrlWriter(browser);
  const first = new URL('lab/?view=sphere&project=pond', base);
  writer.write(first);
  for (const id of ['cyberia', 'warpedReality', 'dora']) {
    clock += 20;
    const next = writer.current;
    next.searchParams.set('project', id);
    writer.write(next);
  }
  assert.deepEqual(writes, [first.href]);
  assert.equal(writer.current.searchParams.get('project'), 'dora');
  clock += 350;
  scheduled();
  assert.equal(writes.length, 2);
  assert.equal(location.searchParams.get('project'), 'dora');

  writer.write('lab/?view=carousel');
  location.href = new URL('lab/?view=grid&project=pond', base).href;
  browser.dispatchEvent(new Event('popstate'));
  writer.flush();
  assert.equal(scheduled, undefined);
  assert.equal(location.searchParams.get('view'), 'grid');
  assert.equal(writes.length, 2);

  writer.write('lab/?view=carousel&project=dora');
  browser.dispatchEvent(new Event('pagehide'));
  assert.equal(writes.length, 3);
  assert.equal(location.searchParams.get('view'), 'carousel');
});

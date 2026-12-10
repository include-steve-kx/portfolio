import assert from 'node:assert/strict';
import test from 'node:test';
import { projectDestination, projectReturn } from '../public/htmlElements/project-navigation.js';

const base = new URL('https://example.github.io/portfolio/');
const detail = new URL('work/pond/', base);
const backFrom = options => projectReturn({ page: detail, base, projectId: 'pond', ...options });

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

test('a gallery return preserves the selected project and category in the fragment', () => {
  const source = new URL('?debug=#project=dora&category=game', base);
  const page = projectDestination('dora/index.html', base, source);
  assert.equal(new URL(page).searchParams.get('from'), '/portfolio/?debug=#project=dora&category=game');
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

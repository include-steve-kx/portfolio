import { categoryNames } from '../data/projects.js';
import { arcProjects, openingProject } from './catalog.js';

const base = import.meta.env.BASE_URL;
const el = id => document.getElementById(id);
const home = el('led-home');
const venue = el('venue');
const picker = el('project-select');
const motionButton = el('motion-toggle');
const reduce = matchMedia('(prefers-reduced-motion: reduce)');
const search = new URLSearchParams(location.search);
const debug = search.has('debug');
const display = search.get('display') === 'led' ? 'led' : 'glass';
const roomViews = document.querySelectorAll('[data-room-view]');
home.dataset.display = display;
for (const link of roomViews) link.setAttribute('aria-current', link.dataset.roomView === display ? 'page' : 'false');
const categories = Object.keys(categoryNames).filter(key => key !== 'all' && arcProjects.some(project => project.category === key));
const isExternal = href => /^https?:\/\//.test(href);
const linkTo = href => isExternal(href) ? href : base + href;
const first = arcProjects.find(project => project.id === openingProject);
let motion = !reduce.matches && !navigator.connection?.saveData;
let activeFilters = new Set();
let list = arcProjects;
let current = null;
let showableLayer = null;
let arc = null;
let phaseInput = null;
let phaseOutput = null;
let autoButton = null;
let enlargeButton = null;

function projectOption(project) {
  return new Option(project.title, project.id);
}

function setLink(link, project) {
  link.href = linkTo(project.href);
  if (isExternal(project.href)) {
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
  } else {
    link.removeAttribute('target');
    link.removeAttribute('rel');
  }
}

function updateUrl() {
  const hash = new URLSearchParams();
  if (current !== first || activeFilters.size) hash.set('project', current.id);
  if (activeFilters.size) hash.set('category', [...activeFilters].join(','));
  const url = new URL(location.href);
  url.hash = hash.toString();
  if (location.hash !== url.hash) history.replaceState(history.state, '', url);
  for (const link of roomViews) {
    const href = new URL(url);
    if (link.dataset.roomView === 'led') href.searchParams.set('display', 'led');
    else href.searchParams.delete('display');
    link.href = href.href;
  }
  if (debug) url.searchParams.delete('debug');
  else url.searchParams.set('debug', '');
  el('settings-link').href = url.href;
}

function readUrl() {
  const hash = new URLSearchParams(location.hash.slice(1));
  const filters = new Set((hash.get('category') || '').split(',').filter(category => categories.includes(category)));
  const project = arcProjects.find(entry => entry.id === hash.get('project'));
  if (project && filters.size && !filters.has(project.category)) filters.add(project.category);
  return { filters, project: project || first };
}

function flatList() {
  const cards = list.map(project => {
    const link = document.createElement('a');
    link.className = 'flat-project';
    setLink(link, project);
    const poster = document.createElement('img');
    poster.loading = 'lazy';
    poster.alt = '';
    poster.src = base + (project.image || `lab-previews/${project.id}.jpg`);
    const title = document.createElement('h3');
    title.textContent = project.title;
    const copy = document.createElement('p');
    copy.textContent = project.summary;
    link.append(poster, title, copy);
    return link;
  });
  el('flat-list').replaceChildren(...cards);
}

function showFlat(error) {
  if (error) console.warn('The room is unavailable.', error);
  home.dataset.state = 'fallback';
  venue.replaceChildren();
  el('room-status').hidden = false;
  el('room-status').textContent = 'The room couldn’t start on this browser. You can open any project below.';
  el('flat-projects').hidden = false;
  flatList();
}

function liveButton(action, label) {
  const button = document.createElement('button');
  button.type = 'button';
  button.disabled = true;
  button.textContent = label;
  button.addEventListener('click', () => {
    arc?.control(action);
    updatePieceState(arc?.getState());
  });
  return button;
}

function drawPieceControls(project) {
  const spec = project.interactive;
  const row = el('piece-actions');
  row.replaceChildren();
  phaseInput = phaseOutput = autoButton = enlargeButton = null;
  el('piece-controls').hidden = !spec;
  if (!spec) return;
  el('piece-hint').textContent = spec.hint;
  for (const { action, label } of spec.buttons || []) {
    const button = liveButton(action, label);
    if (action === 'enlarge') enlargeButton = button;
    row.append(button);
  }
  if (spec.range) {
    const label = document.createElement('label');
    label.className = 'phase-control';
    phaseInput = document.createElement('input');
    phaseInput.type = 'range';
    phaseInput.min = '0';
    phaseInput.max = '100';
    phaseInput.value = '4';
    phaseInput.disabled = true;
    phaseInput.setAttribute('aria-label', 'Chair printing phase');
    phaseOutput = document.createElement('output');
    phaseOutput.textContent = 'Point cloud';
    phaseInput.addEventListener('input', () => {
      arc?.control('phase', Number(phaseInput.value));
      updatePieceState(arc?.getState());
    });
    label.append(phaseInput, phaseOutput);
    row.append(label);
  }
  if (project.id === 'comicBook' || project.id === 'reer') {
    autoButton = liveButton('auto', project.id === 'comicBook' ? 'Auto turn' : 'Auto play');
    autoButton.setAttribute('aria-pressed', 'true');
    row.append(autoButton);
  }
}

function updatePieceState(state) {
  if (!state) return;
  if (autoButton) autoButton.setAttribute('aria-pressed', String(state.automatic));
  if (enlargeButton) {
    enlargeButton.textContent = state.enlarged ? 'Reset size' : 'Enlarge props';
    enlargeButton.setAttribute('aria-pressed', String(state.enlarged));
  }
  if (phaseInput) {
    const phase = state.phase;
    if (document.activeElement !== phaseInput || state.automatic) phaseInput.value = String(Math.round(state.progress * 100));
    phaseInput.setAttribute('aria-valuetext', phase);
    phaseOutput.textContent = phase;
  }
}

function setLayer(layer, error) {
  showableLayer = layer;
  const status = el('project-state');
  const loaded = Boolean(layer);
  home.dataset.media = layer?.kind || (error ? 'error' : 'loading');
  if (error) status.textContent = 'Preview unavailable. You can still open the project.';
  else if (loaded && layer.fallback) {
    status.textContent = layer.kind === 'image' ? 'Showing the still preview.' : 'Showing the recorded demo.';
  } else status.textContent = loaded ? '' : 'Loading preview…';
  if (loaded || error) el('room-status').hidden = true;
  el('piece-controls').hidden = !current.interactive || Boolean(loaded && layer.kind !== 'live') || Boolean(error);
  for (const control of el('piece-actions').querySelectorAll('button, input')) control.disabled = layer?.kind !== 'live';
  updatePieceState(layer?.state?.());
}

function showProject(project, slot) {
  const changed = project !== current;
  current = project;
  home.dataset.project = project.id;
  picker.value = project.id;
  el('project-position').textContent = (list.indexOf(project) + 1) + ' / ' + list.length;
  if (changed) {
    el('project-title').textContent = project.title;
    el('project-summary').textContent = project.summary;
    const more = el('project-more');
    more.open = false;
    const lead = el('project-lead');
    const description = el('project-description');
    const credit = el('project-credit');
    lead.textContent = project.lead || '';
    description.textContent = project.details || '';
    credit.textContent = project.credit?.join(' · ') || '';
    for (const node of [lead, description, credit]) node.hidden = !node.textContent;
    more.hidden = lead.hidden && description.hidden && credit.hidden;
    setLink(el('project-link'), project);
    drawPieceControls(project);
  }
  if (changed || slot?.layer !== showableLayer || slot?.error) setLayer(slot?.layer, slot?.error);
  updateUrl();
}

function refreshFilters(preferred) {
  list = arcProjects.filter(project => !activeFilters.size || activeFilters.has(project.category));
  let selected = preferred;
  if (!list.includes(selected)) {
    const index = arcProjects.indexOf(preferred);
    selected = list.reduce((best, candidate) =>
      Math.abs(arcProjects.indexOf(candidate) - index) < Math.abs(arcProjects.indexOf(best) - index) ? candidate : best);
  }
  for (const button of el('home-filters').querySelectorAll('button')) {
    const category = button.dataset.category;
    button.setAttribute('aria-pressed', String(category === 'all' ? !activeFilters.size : activeFilters.has(category)));
  }
  picker.replaceChildren(...list.map(projectOption));
  for (const id of ['prev-project', 'next-project']) el(id).disabled = list.length < 2;
  if (home.dataset.state === 'fallback') flatList();
  if (arc) arc.filter(list, selected);
  else showProject(selected);
}

for (const category of ['all', ...categories]) {
  const button = document.createElement('button');
  button.type = 'button';
  button.dataset.category = category;
  button.textContent = categoryNames[category];
  button.addEventListener('click', () => {
    if (category === 'all') activeFilters.clear();
    else if (activeFilters.has(category)) activeFilters.delete(category);
    else activeFilters.add(category);
    refreshFilters(current);
  });
  el('home-filters').append(button);
}

function choose(project) {
  if (arc) arc.choose(project);
  else showProject(project);
}

function step(direction) {
  if (arc) arc.step(direction);
  else choose(list[(list.indexOf(current) + direction + list.length) % list.length]);
}

picker.addEventListener('change', () => choose(list.find(project => project.id === picker.value)));
el('prev-project').addEventListener('click', () => step(-1));
el('next-project').addEventListener('click', () => step(1));
document.querySelector('.skip-link').addEventListener('click', event => {
  event.preventDefault();
  el(home.dataset.state === 'fallback' ? 'flat-title' : 'project-intro').focus();
});
addEventListener('keydown', event => {
  if (home.dataset.state === 'fallback' || event.altKey || event.ctrlKey || event.metaKey ||
      event.target.closest?.('a, button, input, select, summary')) return;
  if (['ArrowRight', 'ArrowDown', 'PageDown', 'ArrowLeft', 'ArrowUp', 'PageUp'].includes(event.key)) {
    event.preventDefault();
    step(['ArrowRight', 'ArrowDown', 'PageDown'].includes(event.key) ? 1 : -1);
  }
  if (event.key === 'Enter') el('project-link').click();
});

function setMotion(enabled) {
  motion = enabled;
  arc?.setMotion(enabled);
  motionButton.setAttribute('aria-pressed', String(enabled));
  motionButton.textContent = enabled ? 'Pause motion' : 'Play motion';
}
motionButton.addEventListener('click', () => setMotion(!motion));
reduce.addEventListener('change', () => { if (reduce.matches) setMotion(false); });
if (matchMedia('(pointer: coarse)').matches) el('browse-hint').textContent = 'Swipe across the room to browse.';
function applyUrl() {
  const route = readUrl();
  activeFilters = route.filters;
  refreshFilters(route.project);
}
addEventListener('hashchange', () => { if (location.hash !== '#project-intro') applyUrl(); });
applyUrl();
setMotion(motion);
const debugOutput = el('arc-debug');
const settingsMount = el('room-settings');
settingsMount.hidden = el('room-diagnostics').hidden = !debug;
el('settings-link').textContent = debug ? 'Exit settings' : 'Settings';

async function boot() {
  try {
    const { startArc } = await import('./halo/arc.js');
    arc = await startArc({
      mount: venue,
      display,
      settingsMount: debug ? settingsMount : null,
      getSelection: () => ({ list, selected: current, motion }),
      onCurrent: showProject,
      onLoad: (project, slot) => { if (project === current) setLayer(slot.layer); },
      onError: (project, error) => { if (project === current) setLayer(null, error); },
      onFatal: error => { arc = null; showFlat(error); },
      onPieceState: updatePieceState,
      onOpenProject: () => el('project-link').click(),
      debug: debug ? value => { debugOutput.textContent = JSON.stringify(value); } : null,
    });
    home.dataset.state = 'ready';
  } catch (error) {
    showFlat(error);
  }
}

boot();

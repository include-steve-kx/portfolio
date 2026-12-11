import { projectDestination } from '../../public/htmlElements/project-navigation.js';
import { categoryNames } from '../data/projects.js';
import { galleryProjects, openingProject } from './catalog.js';

const base = import.meta.env.BASE_URL;
const portfolioBase = new URL(base, location.href);
const el = id => document.getElementById(id);
const home = el('gallery-home');
const venue = el('venue');
const projectLink = el('project-link');
const position = el('project-position');
const status = el('gallery-status');
const filters = el('home-filters');
const motionButton = el('motion-toggle');
const tiltButton = el('enable-tilt');
const playButton = el('play-previews');
const debug = new URLSearchParams(location.search).has('debug');
const first = galleryProjects.find(project => project.id === openingProject);
const categories = Object.keys(categoryNames).filter(category => galleryProjects.some(project => project.category === category));
const filterButtons = new Map();
let activeCategories = new Set();
let list = galleryProjects;
let current;
let gallery;
let motion = true;
let historyTimer;
let pendingGalleryUrl;
let lastHistoryWrite = -Infinity;

function setLink(link, project, from = location.href) {
  const external = /^https?:\/\//.test(project.href);
  link.href = projectDestination(project.href, portfolioBase, from);
  if (external) {
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
  } else {
    link.removeAttribute('target');
    link.removeAttribute('rel');
  }
}

function useRoute() {
  const hash = new URLSearchParams(location.hash.slice(1));
  const selected = new Set((hash.get('category') || '').split(',').filter(category => categories.includes(category)));
  const project = galleryProjects.find(entry => entry.id === hash.get('project'));
  if (project && selected.size) {
    if (categories.includes(project.category)) selected.add(project.category);
    else selected.clear();
  }
  applyFilters(selected, project || first);
}

function applyFilters(selected, preferred) {
  activeCategories = selected;
  list = selected.size ? galleryProjects.filter(project => selected.has(project.category)) : galleryProjects;
  const project = list.includes(preferred) ? preferred : list[0];
  for (const [category, button] of filterButtons) {
    button.setAttribute('aria-pressed', String(category === 'all' ? selected.size === 0 : selected.has(category)));
  }
  if (gallery) gallery.setProjects(list, project);
  else showProject(project);
  if (home.dataset.state === 'fallback') renderFlatList();
}

function commitGalleryUrl() {
  clearTimeout(historyTimer);
  const url = pendingGalleryUrl;
  pendingGalleryUrl = null;
  if (!url) return;
  lastHistoryWrite = performance.now();
  try {
    history.replaceState(history.state, '', url);
  } catch (error) {
    // History may be rate-limited or inactive. The gallery and project links still use the current selection.
    if (error.name !== 'SecurityError') console.warn('Could not update the gallery URL.', error);
  }
}

function writeGalleryUrl(url) {
  clearTimeout(historyTimer);
  pendingGalleryUrl = location.hash === url.hash ? null : url;
  if (!pendingGalleryUrl) return;
  const delay = lastHistoryWrite + 150 - performance.now();
  if (delay > 0) historyTimer = setTimeout(commitGalleryUrl, delay);
  else commitGalleryUrl();
}

function updateUrl() {
  const url = new URL(location.href);
  const hash = new URLSearchParams(url.hash.slice(1));
  if (current !== first) hash.set('project', current.id);
  else hash.delete('project');
  if (activeCategories.size) hash.set('category', [...activeCategories].join(','));
  else hash.delete('category');
  url.hash = hash.toString();
  writeGalleryUrl(url);
  if (debug) {
    const publicUrl = new URL(url);
    publicUrl.searchParams.delete('debug');
    el('exit-settings').href = publicUrl.href;
  }
  return url;
}

function layerStatus(layer, error) {
  home.dataset.media = layer?.kind || (error ? 'error' : 'loading');
  status.textContent = error ? 'Preview unavailable. The project link is available.' : layer ? '' : 'Loading the exhibit…';
}

function showProject(project, slot) {
  if (project !== current) {
    current = project;
    home.dataset.project = project.id;
    projectLink.textContent = project.title;
    const copy = [
      ['project-summary', project.summary], ['project-lead', project.lead], ['project-description', project.details],
    ];
    for (const [id, text] of copy) {
      const paragraph = el(id);
      paragraph.textContent = text || '';
      paragraph.hidden = !text;
    }
  }
  position.textContent = `${list.indexOf(project) + 1}/${list.length}`;
  setLink(projectLink, project, updateUrl());
  if (home.dataset.state !== 'fallback') layerStatus(slot?.layer, slot?.error);
}

function showFallback(error) {
  console.warn('The gallery is unavailable.', error);
  gallery = null;
  home.dataset.state = 'fallback';
  venue.replaceChildren();
  status.classList.remove('visually-hidden');
  status.textContent = 'The gallery couldn’t start on this browser. You can open any project below.';
  el('gallery-settings').hidden = el('gallery-diagnostics').hidden = true;
  motionButton.hidden = true;
  tiltButton.hidden = true;
  playButton.hidden = true;
  renderFlatList();
  el('flat-projects').hidden = false;
}

function renderFlatList() {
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

document.querySelector('.skip-link').addEventListener('click', event => {
  event.preventDefault();
  el(home.dataset.state === 'fallback' ? 'flat-title' : 'project-intro').focus();
});
addEventListener('keydown', event => {
  if (!gallery || event.altKey || event.ctrlKey || event.metaKey || event.target.closest?.('a, button, input, select, summary')) return;
  if (['ArrowRight', 'ArrowDown', 'PageDown', 'ArrowLeft', 'ArrowUp', 'PageUp'].includes(event.key)) {
    event.preventDefault();
    gallery.step(['ArrowRight', 'ArrowDown', 'PageDown'].includes(event.key) ? 1 : -1);
  } else if (event.target === venue.firstElementChild) {
    if (event.key === 'Enter') projectLink.click();
    if (event.code === 'Space' && current.interactive) {
      event.preventDefault();
      if (!event.repeat) gallery.interact(current.interactive);
    }
  }
});

function setMotion(enabled) {
  motion = enabled;
  gallery?.setMotion(enabled);
  motionButton.setAttribute('aria-pressed', String(enabled));
  motionButton.textContent = enabled ? 'Pause motion' : 'Play motion';
}

motionButton.addEventListener('click', () => setMotion(!motion));
tiltButton.addEventListener('click', () => gallery?.enableTilt());
playButton.addEventListener('click', () => gallery?.retryPlayback());
projectLink.addEventListener('click', commitGalleryUrl);
addEventListener('hashchange', useRoute);

for (const category of ['all', ...categories]) {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'portfolio-button';
  button.textContent = categoryNames[category];
  button.addEventListener('click', () => {
    const selected = new Set(activeCategories);
    if (category === 'all') selected.clear();
    else if (selected.has(category)) selected.delete(category);
    else selected.add(category);
    applyFilters(selected, current);
  });
  filterButtons.set(category, button);
  filters.append(button);
}

useRoute();
filters.hidden = false;
setMotion(motion);
const settingsMount = el('gallery-settings');
el('debug-links').hidden = settingsMount.hidden = el('gallery-diagnostics').hidden = !debug;
const debugOutput = el('gallery-debug');

async function boot() {
  try {
    const { startGallery } = await import('./gallery/render.js');
    gallery = await startGallery({
      mount: venue,
      settingsMount: debug ? settingsMount : null,
      getSelection: () => ({ list, selected: current, motion }),
      onCurrent: showProject,
      onLoad: (project, slot) => { if (project === current) layerStatus(slot.layer); },
      onError: (project, error) => { if (project === current) layerStatus(null, error); },
      onFatal: showFallback,
      onOpenProject: () => projectLink.click(),
      onPlaybackBlocked: blocked => { playButton.hidden = !blocked; },
      onGyroscopeState(state) {
        if (tiltButton.hidden) return;
        tiltButton.disabled = state === 'Enabling';
        tiltButton.hidden = state === 'Waiting for sensor' || state === 'On';
        tiltButton.textContent = state === 'Denied' ? 'Retry tilt' : 'Enable tilt';
      },
      debug: debug ? value => { debugOutput.textContent = JSON.stringify(value); } : null,
    });
    home.dataset.state = 'ready';
    tiltButton.hidden = !gallery.needsTiltAction();
  } catch (error) {
    showFallback(error);
  }
}

boot();

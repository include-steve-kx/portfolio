import { assetUrl, pagePath, siteBase } from '../site/paths.js';
import { createPortfolioUrlWriter, projectDestination } from '../site/project-navigation.js';
import { showFirstVisitGuide } from '../site/first-visit-guide.js';
import { navigateWithCue } from '../site/navigation-sound.js';
import { categoryNames, detailRoutes } from '../data/projects.js';
import { galleryProjects, openingProject } from './catalog.js';
import { createGallerySound } from './gallery-sound.js';
import { createProjectPagePrefetcher } from './project-page-prefetch.js';

const portfolioBase = siteBase();
const el = id => document.getElementById(id);
const home = el('gallery-home');
const venue = el('venue');
const projectLink = el('project-link');
const position = el('project-position');
const status = el('gallery-status');
const cameraStatus = el('camera-status');
const cameraButton = el('gallery-camera');
const soundButton = el('gallery-sound');
const cameraLabels = new Map([
  ['start', 'Wide view'],
  ['main', 'Front view'],
  ['desk', 'Desk view'],
  ['low', 'Low angle'],
  ['side', 'Side view'],
]);
const filters = el('home-filters');
const motionButton = el('motion-toggle');
const tiltButton = el('enable-tilt');
const playButton = el('play-previews');
const debug = new URLSearchParams(location.search).has('debug');
const first = galleryProjects.find(project => project.id === openingProject);
const categories = Object.keys(categoryNames).filter(category => galleryProjects.some(project => project.category === category));
const filterButtons = new Map();
const galleryUrl = createPortfolioUrlWriter();
const prefetchProjectPages = createProjectPagePrefetcher();
let activeCategories = new Set();
let list = galleryProjects;
let nearbyProjects = [];
let current;
let gallery;
let sound;
let motion = true;
let cameraStatusTimeout;

// A fresh gallery document can also be a return from a detail page.
function returningToGallery() {
  const type = performance.getEntriesByType('navigation')[0]?.type;
  if (type === 'reload') return false;
  if (type === 'back_forward') return true;
  const previous = window.navigation?.activation?.from?.url || document.referrer;
  return previous?.startsWith(portfolioBase.href) &&
    detailRoutes.has(pagePath(new URL(previous).pathname.slice(portfolioBase.pathname.length)));
}

function setLink(link, project, from = galleryUrl.current) {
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

function galleryProjectUrl(project) {
  const url = galleryUrl.current;
  const hash = new URLSearchParams(url.hash.slice(1));
  if (project !== first) hash.set('project', project.id);
  else hash.delete('project');
  if (activeCategories.size) hash.set('category', [...activeCategories].join(','));
  else hash.delete('category');
  url.hash = hash.toString();
  return url;
}

function prefetchNearbyProjects() {
  if (home.dataset.state !== 'ready') return;
  prefetchProjectPages(() => nearbyProjects.map(project =>
    projectDestination(project.href, portfolioBase, galleryProjectUrl(project))));
}

function writeUrl(url) {
  galleryUrl.write(url);
  if (debug) {
    const publicUrl = new URL(url);
    publicUrl.searchParams.delete('debug');
    el('exit-settings').href = publicUrl.href;
  }
  return url;
}

function requestedCamera() {
  return new URLSearchParams(location.search).get('camera');
}

function updateCameraUrl(camera) {
  cameraButton.title = `Change camera view (Space) · ${cameraLabels.get(camera) ?? camera}`;
  const url = galleryUrl.current;
  if (camera === 'start') url.searchParams.delete('camera');
  else url.searchParams.set('camera', camera);
  setLink(projectLink, current, writeUrl(url));
  prefetchNearbyProjects();
}

function showCameraStatus(camera) {
  cameraStatus.textContent = cameraLabels.get(camera) ?? camera.replaceAll('-', ' ');
  cameraStatus.classList.add('is-visible');
  clearTimeout(cameraStatusTimeout);
  cameraStatusTimeout = setTimeout(() => cameraStatus.classList.remove('is-visible'), 3000);
}

function layerStatus(layer, error) {
  home.dataset.media = layer?.kind || (error ? 'error' : 'loading');
  status.textContent = error ? 'Preview unavailable. The project link is available.' : layer ? '' : 'Loading the exhibit…';
}

function showProject(project, slot, visible = []) {
  nearbyProjects = visible;
  if (project !== current) {
    sound?.projectChanged();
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
  setLink(projectLink, project, writeUrl(galleryProjectUrl(project)));
  prefetchNearbyProjects();
  if (home.dataset.state !== 'fallback') layerStatus(slot?.layer, slot?.error);
}

function showFallback(error) {
  console.warn('The gallery is unavailable.', error);
  gallery = null;
  home.dataset.state = 'fallback';
  prefetchProjectPages(() => []);
  venue.replaceChildren();
  status.classList.remove('visually-hidden');
  status.textContent = 'The gallery couldn’t start on this browser. You can open any project below.';
  el('gallery-settings').hidden = el('gallery-diagnostics').hidden = true;
  motionButton.hidden = true;
  cameraButton.hidden = true;
  sound?.dispose();
  sound = null;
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
    poster.src = assetUrl(project.image || `lab-previews/${project.id}.jpg`);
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
const projectSteps = new Map([
  ['ArrowLeft', -1], ['ArrowUp', -1], ['PageUp', -1], ['w', -1], ['W', -1],
  ['ArrowRight', 1], ['ArrowDown', 1], ['PageDown', 1], ['d', 1], ['D', 1],
]);
addEventListener('keydown', event => {
  if (!gallery || event.defaultPrevented || event.isComposing || event.altKey || event.ctrlKey || event.metaKey ||
    event.target.closest?.('input, textarea, select, summary, [contenteditable], #gallery-settings')) return;
  const step = projectSteps.get(event.key);
  if (step) {
    event.preventDefault();
    gallery.step(step);
    return;
  }
  if (event.target.closest?.('a, button')) return;
  if (event.code === 'Space' || event.key === ' ') {
    event.preventDefault();
    if (!event.repeat) gallery.cycleCamera();
  } else if (event.key === 'Enter' && event.target === venue.firstElementChild) projectLink.click();
});

function setMotion(enabled) {
  motion = enabled;
  gallery?.setMotion(enabled);
  motionButton.setAttribute('aria-pressed', String(enabled));
  motionButton.textContent = enabled ? 'Pause motion' : 'Play motion';
}

motionButton.addEventListener('click', () => setMotion(!motion));
cameraButton.addEventListener('click', () => gallery?.cycleCamera());
// After a mouse or touch click, Space and Enter still control the exhibit.
// Keyboard users keep focus on the button they just operated.
document.querySelector('.gallery-nav').addEventListener('click', event => {
  if (event.detail && event.target.closest('button')) venue.firstElementChild?.focus({ preventScroll: true });
});
tiltButton.addEventListener('click', () => gallery?.enableTilt());
playButton.addEventListener('click', () => gallery?.retryPlayback());
projectLink.addEventListener('click', event => {
  galleryUrl.flush();
  const { href, target } = projectLink;
  const play = () => sound?.playOpenCue();
  navigateWithCue(event, play, target === '_blank' ? undefined : () => location.assign(href));
});
el('replay-scan').addEventListener('click', () => gallery?.replayScan());
addEventListener('hashchange', useRoute);
addEventListener('popstate', () => gallery?.selectCamera(requestedCamera()));
document.addEventListener('visibilitychange', prefetchNearbyProjects);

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
      initialCamera: requestedCamera(),
      onCameraChange(camera) {
        updateCameraUrl(camera);
        showCameraStatus(camera);
      },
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
    cameraButton.hidden = false;
    sound = createGallerySound(soundButton);
    tiltButton.hidden = !gallery.needsTiltAction();
    updateCameraUrl(gallery.cameraView);
  } catch (error) {
    showFallback(error);
    return;
  }
  if (returningToGallery()) {
    gallery.revealRoom(false);
    sound?.resume();
    return;
  }
  const revealGallery = () => {
    if (!gallery) return;
    gallery.revealRoom();
    showCameraStatus(gallery.cameraView);
  };
  const guideOpen = showFirstVisitGuide({
    page: 'gallery',
    title: 'Explore the projects',
    controls: [
      ['Scroll/swipe, ←→, W/D', 'Switch projects'],
      ['Click, tap, Enter', 'Open a project'],
      ['Space, camera button', 'Change camera'],
    ],
    focusAfter: venue.firstElementChild,
    onDismiss: revealGallery,
  });
  if (!guideOpen) revealGallery();
}

boot();

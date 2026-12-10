import { galleryProjects, openingProject } from './catalog.js';

const base = import.meta.env.BASE_URL;
const el = id => document.getElementById(id);
const home = el('gallery-home');
const venue = el('venue');
const projectLink = el('project-link');
const position = el('project-position');
const status = el('gallery-status');
const motionButton = el('motion-toggle');
const reduce = matchMedia('(prefers-reduced-motion: reduce)');
const debug = new URLSearchParams(location.search).has('debug');
const first = galleryProjects.find(project => project.id === openingProject);
let current;
let gallery;
let motion = !reduce.matches && !navigator.connection?.saveData;

function setLink(link, project) {
  const external = /^https?:\/\//.test(project.href);
  link.href = external ? project.href : base + project.href;
  if (external) {
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
  } else {
    link.removeAttribute('target');
    link.removeAttribute('rel');
  }
}

function routeProject() {
  const id = new URLSearchParams(location.hash.slice(1)).get('project');
  return galleryProjects.find(project => project.id === id) || first;
}

function updateUrl() {
  const url = new URL(location.href);
  const hash = new URLSearchParams(url.hash.slice(1));
  if (current !== first) hash.set('project', current.id);
  else hash.delete('project');
  hash.delete('category');
  url.hash = hash.toString();
  if (location.hash !== url.hash) history.replaceState(history.state, '', url);
  if (debug) {
    url.searchParams.delete('debug');
    el('exit-settings').href = url.href;
  }
}

function layerStatus(layer, error) {
  home.dataset.media = layer?.kind || (error ? 'error' : 'loading');
  status.textContent = error ? 'Preview unavailable. The project link is available.' : layer ? '' : 'Loading the exhibit…';
}

function showProject(project, slot) {
  if (project !== current) {
    current = project;
    home.dataset.project = project.id;
    position.textContent = `${galleryProjects.indexOf(project) + 1}/${galleryProjects.length}`;
    projectLink.textContent = project.title;
    setLink(projectLink, project);
    const copy = [
      ['project-summary', project.summary], ['project-lead', project.lead], ['project-description', project.details],
    ];
    for (const [id, text] of copy) {
      const paragraph = el(id);
      paragraph.textContent = text || '';
      paragraph.hidden = !text;
    }
    updateUrl();
  }
  layerStatus(slot?.layer, slot?.error);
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
  const cards = galleryProjects.map(project => {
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
  el('flat-projects').hidden = false;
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
reduce.addEventListener('change', () => { if (reduce.matches) setMotion(false); });
addEventListener('hashchange', () => {
  const project = routeProject();
  if (gallery) gallery.choose(project);
  else if (home.dataset.state === 'loading') showProject(project);
});

showProject(routeProject());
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
      getSelection: () => ({ list: galleryProjects, selected: current, motion }),
      onCurrent: showProject,
      onLoad: (project, slot) => { if (project === current) layerStatus(slot.layer); },
      onError: (project, error) => { if (project === current) layerStatus(null, error); },
      onFatal: showFallback,
      onOpenProject: () => projectLink.click(),
      debug: debug ? value => { debugOutput.textContent = JSON.stringify(value); } : null,
    });
    home.dataset.state = 'ready';
  } catch (error) {
    showFallback(error);
  }
}

boot();

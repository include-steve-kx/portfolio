import { assetUrl, siteBase } from '../site/paths.js';
import { createPortfolioUrlWriter, projectDestination } from '../site/project-navigation.js';
import { configureInlineLoop } from '../site/project-video.js';
import { allProjects, projects, categoryNames, hiddenProjects } from '../data/projects.js';
import allCandidates from '../data/project-candidates.json';

const withheldCandidates = new Set(allProjects.filter(project => hiddenProjects.has(project.id)).map(project => project.selectionId));
const candidates = allCandidates.filter(candidate => !withheldCandidates.has(candidate.id));

const portfolioBase = siteBase();
const selectionUrl = createPortfolioUrlWriter();
const collection = document.querySelector('#collection');
const projectList = document.querySelector('#projects');
const help = document.querySelector('#layout-help');
const spatialControls = document.querySelector('#spatial-controls');
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
const params = new URLSearchParams(location.search);
let view = ['grid', 'carousel', 'sphere'].includes(params.get('view')) ? params.get('view') : 'grid';
let category = Object.hasOwn(categoryNames, params.get('category')) ? params.get('category') : 'all';
let visibleProjects = [];
let currentId = params.get('project') || projects[0].id;
let sphere;
let sphereRequest = 0;
let playPreviews = !reducedMotion.matches && !navigator.connection?.saveData;
let isVisible = true;
let scrollFrame = 0;
let carouselTarget = null;

const readStored = (key, fallback) => {
  try { return JSON.parse(localStorage.getItem(key)) ?? fallback; } catch { return fallback; }
};
const writeStored = (key, value) => {
  try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* Browsing still works when storage is unavailable. */ }
};

for (const [key, label] of Object.entries(categoryNames)) {
  const button = document.createElement('button');
  button.textContent = label;
  button.dataset.category = key;
  button.setAttribute('aria-pressed', String(key === category));
  button.addEventListener('click', () => {
    category = key;
    document.querySelectorAll('[data-category]').forEach(item => item.setAttribute('aria-pressed', String(item.dataset.category === category)));
    renderProjects();
    setView(view);
  });
  document.querySelector('#filters').append(button);
}

const observer = new IntersectionObserver(entries => {
  for (const entry of entries) {
    entry.target.dataset.inView = String(entry.isIntersecting && entry.intersectionRatio >= .25);
  }
  updateMedia();
}, { threshold: .25 });

function labLocation(projectId) {
  const url = selectionUrl.current;
  url.searchParams.set('view', view);
  if (category === 'all') url.searchParams.delete('category');
  else url.searchParams.set('category', category);
  if (projectId) url.searchParams.set('project', projectId);
  else url.searchParams.delete('project');
  return url;
}

function createCard(project) {
  const link = document.createElement('a');
  link.className = 'project';
  link.dataset.id = project.id;
  link.href = projectDestination(project.href, portfolioBase, labLocation(project.id));
  const media = document.createElement('div');
  media.className = 'project-media';
  const image = document.createElement('img');
  image.src = assetUrl(project.image || `lab-previews/${project.id}.jpg`);
  image.alt = `${project.title} — project preview`;
  image.width = project.preview?.width || 960;
  image.height = project.preview?.height || 600;
  image.loading = 'lazy';
  image.decoding = 'async';
  media.append(image);
  if (project.video) {
    const video = document.createElement('video');
    video.dataset.src = assetUrl(project.video);
    video.poster = image.src;
    configureInlineLoop(video);
    video.setAttribute('aria-hidden', 'true');
    video.addEventListener('playing', () => video.classList.add('is-playing'));
    video.addEventListener('pause', () => video.classList.remove('is-playing'));
    video.addEventListener('error', () => video.classList.remove('is-playing'));
    media.append(video);
  }
  const copy = document.createElement('div');
  copy.className = 'project-copy';
  const title = document.createElement('h2');
  title.className = 'project-title';
  title.textContent = project.title;
  const arrow = document.createElement('span');
  arrow.textContent = '↗';
  arrow.setAttribute('aria-hidden', 'true');
  title.append(arrow);
  const description = document.createElement('p');
  description.className = 'project-description';
  description.textContent = project.description;
  copy.append(title, description);
  const categoryLabel = categoryNames[project.category];
  if (categoryLabel) {
    const type = document.createElement('span');
    type.className = 'project-category';
    type.textContent = categoryLabel;
    copy.append(type);
  }
  if (project.preview) {
    const recording = document.createElement('span');
    recording.className = 'project-recording';
    recording.textContent = project.preview.kind === 'original-demo-excerpt' ? '10s · original demo' : '10s · screen recording';
    recording.title = project.preview.caption;
    copy.append(recording);
  }
  link.append(media, copy);
  link.addEventListener('focus', () => {
    currentId = project.id;
    if (view === 'sphere') sphere?.focus(visibleProjects.findIndex(item => item.id === project.id));
    setCurrent();
  });
  link.addEventListener('click', event => {
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    currentId = project.id;
    setCurrent();
    selectionUrl.flush();
  });
  observer.observe(link);
  return link;
}

function renderProjects() {
  observer.disconnect();
  projectList.querySelectorAll('video').forEach(video => { video.pause(); video.removeAttribute('src'); video.load(); });
  visibleProjects = projects.filter(project => category === 'all' || project.category === category);
  if (!visibleProjects.some(project => project.id === currentId)) currentId = visibleProjects[0]?.id;
  projectList.replaceChildren(...visibleProjects.map(createCard));
  document.querySelector('#empty').hidden = visibleProjects.length > 0;
  document.querySelector('#project-count').textContent = `${visibleProjects.length} ${visibleProjects.length === 1 ? 'project' : 'projects'}`;
  setCurrent();
}

function setCurrent() {
  const index = visibleProjects.findIndex(project => project.id === currentId);
  selectionUrl.write(labLocation(currentId));
  document.querySelector('#position').textContent = `${index + 1} / ${visibleProjects.length}`;
  projectList.querySelectorAll('.project').forEach(card => card.classList.toggle('is-current', card.dataset.id === currentId));
  updateMedia();
}

function updateMedia() {
  projectList.querySelectorAll('video').forEach(video => {
    const card = video.closest('.project');
    const shouldPlay = playPreviews && isVisible && !document.hidden && card.dataset.inView === 'true' && (view === 'grid' || card.dataset.id === currentId);
    if (shouldPlay) {
      if (!video.hasAttribute('src')) video.src = video.dataset.src;
      video.play().catch(() => video.classList.remove('is-playing'));
    } else video.pause();
  });
}

async function setView(nextView) {
  view = nextView;
  carouselTarget = null;
  const request = ++sphereRequest;
  sphere?.dispose();
  sphere = null;
  projectList.querySelectorAll('.project').forEach(card => {
    card.style.removeProperty('transform');
    card.style.removeProperty('opacity');
    card.style.removeProperty('z-index');
  });
  document.querySelector('#sphere-canvas').replaceChildren();
  collection.dataset.view = view;
  collection.tabIndex = view === 'sphere' ? 0 : -1;
  document.querySelectorAll('[data-view]').forEach(button => {
    if (button.tagName === 'BUTTON') button.setAttribute('aria-pressed', String(button.dataset.view === view));
  });
  spatialControls.hidden = view === 'grid';
  document.querySelector('#rotate').hidden = view !== 'sphere';
  document.querySelector('#rotate').setAttribute('aria-pressed', 'false');
  document.querySelector('#rotate').textContent = 'Rotate sphere';
  help.textContent = {
    grid: "A few things I've been making. Open one to see how it works.",
    carousel: 'Scroll sideways, swipe, or use the arrows. Open a project to go a little deeper.',
    sphere: 'Drag to turn. Use the arrows to bring each project to the front, then open it.',
  }[view];
  setCurrent();
  [...projectList.children].forEach((card, i) => {
    const project = visibleProjects[i];
    card.href = projectDestination(project.href, portfolioBase, labLocation(project.id));
  });
  if (view === 'carousel') {
    requestAnimationFrame(() => {
      if (request === sphereRequest) navigate(0, false);
    });
  } else projectList.scrollLeft = 0;
  if (view === 'sphere' && visibleProjects.length) {
    try {
      const { createSphere } = await import('./sphere.js');
      if (request !== sphereRequest) return;
      sphere = createSphere(collection, [...projectList.children], {
        current: Math.max(0, visibleProjects.findIndex(project => project.id === currentId)),
        reducedMotion: reducedMotion.matches,
        onCurrent: index => { currentId = visibleProjects[index].id; setCurrent(); },
      });
      sphere.setPaused(!isVisible || document.hidden);
    } catch (error) {
      if (request !== sphereRequest) return;
      console.error(error);
      await setView('grid');
      help.textContent = 'The sphere couldn’t start in this browser. You can explore every project in the grid.';
    }
  }
  updateMedia();
}

function navigate(delta, smooth = true) {
  if (!visibleProjects.length) return;
  const index = (visibleProjects.findIndex(project => project.id === currentId) + delta + visibleProjects.length) % visibleProjects.length;
  currentId = visibleProjects[index].id;
  setCurrent();
  if (view === 'sphere') sphere?.focus(index);
  if (view === 'carousel') {
    const card = projectList.children[index];
    carouselTarget = Math.max(0, Math.min(projectList.scrollWidth - projectList.clientWidth, card.offsetLeft - projectList.clientWidth / 2 + card.offsetWidth / 2));
    projectList.scrollTo({ left: carouselTarget, behavior: smooth && !reducedMotion.matches ? 'smooth' : 'instant' });
  }
}

document.querySelectorAll('button[data-view]').forEach(button => button.addEventListener('click', () => setView(button.dataset.view)));
document.querySelector('#previous').addEventListener('click', () => navigate(-1));
document.querySelector('#next').addEventListener('click', () => navigate(1));
document.querySelector('#reset-filter').addEventListener('click', () => document.querySelector('[data-category="all"]').click());
collection.addEventListener('keydown', event => {
  if (view !== 'grid' && ['ArrowLeft', 'ArrowRight'].includes(event.key)) {
    event.preventDefault();
    const moveFocus = event.target.closest('.project');
    navigate(event.key === 'ArrowLeft' ? -1 : 1);
    if (moveFocus) projectList.querySelector('.project.is-current')?.focus({ preventScroll: true });
  }
});
projectList.addEventListener('scroll', () => {
  if (view !== 'carousel' || scrollFrame) return;
  scrollFrame = requestAnimationFrame(() => {
    scrollFrame = 0;
    // Keep keyboard focus and the announced project stable during an authored scroll.
    if (carouselTarget !== null) {
      if (Math.abs(projectList.scrollLeft - carouselTarget) > 2) return;
      carouselTarget = null;
    }
    const center = projectList.scrollLeft + projectList.clientWidth / 2;
    const card = [...projectList.children].reduce((best, item) => Math.abs(item.offsetLeft + item.offsetWidth / 2 - center) < Math.abs(best.offsetLeft + best.offsetWidth / 2 - center) ? item : best, projectList.firstElementChild);
    if (card && currentId !== card.dataset.id) { currentId = card.dataset.id; setCurrent(); }
  });
});
projectList.addEventListener('pointerdown', () => { carouselTarget = null; });
projectList.addEventListener('wheel', () => { carouselTarget = null; }, { passive: true });
projectList.addEventListener('scrollend', () => { carouselTarget = null; });
document.querySelector('#rotate').addEventListener('click', event => {
  const button = event.currentTarget;
  const enabled = button.getAttribute('aria-pressed') !== 'true';
  button.setAttribute('aria-pressed', String(enabled));
  button.textContent = enabled ? 'Pause rotation' : 'Rotate sphere';
  sphere?.setRotating(enabled);
});
const motionToggle = document.querySelector('#motion-toggle');
function syncMotionToggle() {
  motionToggle.setAttribute('aria-pressed', String(playPreviews));
  motionToggle.textContent = playPreviews ? 'Pause previews' : 'Play previews';
}
syncMotionToggle();
motionToggle.addEventListener('click', () => {
  playPreviews = !playPreviews;
  syncMotionToggle();
  updateMedia();
});
reducedMotion.addEventListener('change', () => {
  if (reducedMotion.matches) { playPreviews = false; syncMotionToggle(); updateMedia(); }
});
document.addEventListener('visibilitychange', () => { updateMedia(); sphere?.setPaused(document.hidden || !isVisible); });
new IntersectionObserver(([entry]) => {
  isVisible = entry.isIntersecting;
  updateMedia();
  sphere?.setPaused(!isVisible || document.hidden);
}).observe(collection);

// Candidate selection is a local working list, never a publication action.
const savedSelection = readStored('portfolio-candidate-selection-v1', []);
const included = new Set(projects.map(project => project.selectionId).filter(Boolean));
const selected = new Set([...included, ...(Array.isArray(savedSelection) ? savedSelection.filter(id => allCandidates.some(item => item.id === id)) : [])]);
const candidateList = document.querySelector('#candidate-list');
for (const group of [...new Set(candidates.map(item => item.group))]) {
  const details = document.createElement('details');
  details.dataset.group = group;
  details.open = group === 'Recent projects';
  const summary = document.createElement('summary');
  summary.textContent = `${group} (${candidates.filter(item => item.group === group).length})`;
  details.append(summary);
  for (const candidate of candidates.filter(item => item.group === group)) {
    const row = document.createElement('div');
    row.className = 'candidate-row';
    row.dataset.search = `${candidate.title} ${candidate.description} ${group}`.toLowerCase();
    const checkbox = document.createElement('input');
    checkbox.type = 'checkbox'; checkbox.id = `candidate-${candidate.id}`; checkbox.value = candidate.id; checkbox.checked = selected.has(candidate.id);
    checkbox.disabled = included.has(candidate.id);
    const text = document.createElement('div');
    const label = document.createElement('label'); label.htmlFor = checkbox.id; label.textContent = candidate.title;
    const description = document.createElement('p'); description.textContent = candidate.description;
    text.append(label, description);
    if (candidate.note) { const note = document.createElement('span'); note.className = 'candidate-note'; note.textContent = candidate.note; text.append(note); }
    row.append(checkbox, text);
    if (candidate.url) {
      const source = document.createElement('a'); source.href = candidate.url; source.target = '_blank'; source.rel = 'noopener noreferrer'; source.textContent = 'Source ↗'; row.append(source);
    }
    checkbox.addEventListener('change', () => {
      if (checkbox.checked) selected.add(candidate.id); else selected.delete(candidate.id);
      writeStored('portfolio-candidate-selection-v1', [...selected]);
      updateSelectionStatus();
    });
    details.append(row);
  }
  candidateList.append(details);
}
function updateSelectionStatus() {
  const count = candidates.filter(candidate => selected.has(candidate.id) && !included.has(candidate.id)).length;
  document.querySelector('#selection-status').textContent = `${included.size} added to this preview. ${count} other candidates selected. Choices stay in this browser.`;
}
document.querySelector('#candidate-search').addEventListener('input', event => {
  const query = event.target.value.trim().toLowerCase();
  let count = 0;
  candidateList.querySelectorAll('details').forEach(details => {
    const rows = [...details.querySelectorAll('.candidate-row')];
    rows.forEach(row => { row.hidden = !row.dataset.search.includes(query); if (!row.hidden) count++; });
    details.hidden = rows.every(row => row.hidden);
    details.open = !!query || details.dataset.group === 'Recent projects';
  });
  document.querySelector('#candidate-empty').hidden = count > 0;
});
document.querySelector('#download-selection').addEventListener('click', () => {
  const result = { schema: 1, existingProjects: projects.map(project => project.id), candidates: candidates.filter(candidate => selected.has(candidate.id)).map(({ id, title }) => ({ id, title })) };
  const url = URL.createObjectURL(new Blob([JSON.stringify(result, null, 2) + '\n'], { type: 'application/json' }));
  const link = document.createElement('a'); link.href = url; link.download = 'steve-portfolio-project-choices.json'; link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
});
updateSelectionStatus();
renderProjects();
setView(view);
if (view === 'grid' && params.get('project') === currentId) {
  requestAnimationFrame(() => projectList.querySelector('.is-current')?.scrollIntoView({ block: 'nearest' }));
}

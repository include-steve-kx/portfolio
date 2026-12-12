import { assetUrl, siteBase } from '../site/paths.js';
import { createPortfolioUrlWriter, projectDestination } from '../site/project-navigation.js';
import stories from '../data/stories.json';
import { createProjectTimelines } from './project-timelines.js';

const portfolioBase = siteBase();
const urlWriter = createPortfolioUrlWriter();
const query = new URLSearchParams(location.search);
const projects = stories.filter(project => project.presentation === 'history');
const select = document.querySelector('#history-project');
for (const project of projects) { const option = document.createElement('option'); option.value = project.id; option.textContent = project.title; select.append(option); }
const mount = document.querySelector('#history-view');
const editing = query.get('edit') === '1';
let generation = 0;
document.querySelector('.history-intro>p').textContent = editing
  ? 'Arrange the selected image pool. Export your changes when the order feels right.'
  : 'Hover or drag to see what changed.';
document.querySelector('#history-context').textContent = editing
  ? 'Changes here are local drafts. Export the pool to use a new selection or order in the timelines.'
  : 'These sequences follow the selected design progression. Dates identify the source code, so a sequence can revisit an earlier revision. Each image records its native camera, starting conditions and demonstration inputs.';
async function showProject(id, { fromURL = false } = {}) {
  const ticket = ++generation;
  if (stories.some(project => project.id === id && project.presentation !== 'history')) {
    const incoming = urlWriter.current;
    const destination = new URL(`work/${encodeURIComponent(id)}/`, portfolioBase);
    destination.search = incoming.search;
    destination.searchParams.delete('project');
    destination.searchParams.delete('edit');
    destination.hash = incoming.hash;
    location.replace(destination.href);
    return;
  }
  const project = projects.find(item => item.id === id) || projects[0];
  if (!project) { mount.textContent = 'The interface capture collection is being prepared.'; return; }
  select.value = project.id;
  const url = urlWriter.current; url.searchParams.set('project', project.id);
  if (!fromURL) { url.searchParams.delete('frame'); url.searchParams.delete('timeline'); url.searchParams.delete('track'); url.hash = ''; }
  urlWriter.write(url);
  document.title = `${project.title} — Interface histories`;
  const storyLink = document.querySelector('#history-story-link');
  const updateStoryLink = current => {
    storyLink.href = projectDestination(`work/${project.id}/`, portfolioBase, current);
  };
  updateStoryLink(url);
  const poolLink = document.querySelector('#history-pool-link');
  poolLink.href = assetUrl(`evolution/?project=${project.id}${editing ? '' : '&edit=1'}`);
  poolLink.textContent = editing ? 'View selected timelines' : 'Arrange selected images';
  mount.firstElementChild?.dispose?.();
  mount.replaceChildren();
  const onChange = ({ timeline, frame }, { immediate = false } = {}) => {
    if (ticket !== generation) return;
    const active = urlWriter.current; active.searchParams.delete('track');
    if (timeline) active.searchParams.set('timeline', timeline);
    if (frame) active.searchParams.set('frame', frame);
    else active.searchParams.delete('frame');
    urlWriter.write(active);
    if (immediate) urlWriter.flush();
    updateStoryLink(active);
  };
  let view;
  if (editing) {
    const { createTimeline: createEditor } = await import('./image-pool-editor.js');
    if (ticket !== generation) return;
    view = createEditor(project, { review: true, initialShot: fromURL ? query.get('frame') : null, onChange });
  } else {
    view = createProjectTimelines(project, { initialTrack: fromURL ? query.get('timeline') || query.get('track') || location.hash.slice(1) : null, initialFrame: fromURL ? query.get('frame') : null, onChange });
  }
  mount.append(view);
  if (fromURL && !editing && view.initialTarget) requestAnimationFrame(() => {
    if (ticket === generation && view.isConnected) document.getElementById(view.initialTarget)?.scrollIntoView({ block: 'start' });
  });
  const notes = document.querySelector('#history-project-notes'); notes.replaceChildren();
  for (const text of project.historyNotes || []) { const paragraph = document.createElement('p'); paragraph.textContent = text; notes.append(paragraph); }
  if (project.versionNotes?.length) {
    const list = document.createElement('ul'); list.className = 'history-version-notes';
    for (const text of project.versionNotes) { const item = document.createElement('li'); item.textContent = text; list.append(item); }
    notes.append(list);
  }
}
select.addEventListener('change', () => showProject(select.value));
showProject(query.get('project'), { fromURL: true });

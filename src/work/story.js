import { createProjectBackLink } from '../../public/htmlElements/project-navigation.js';
import stories from '../data/stories.json';
import { hiddenProjects } from '../data/projects.js';
import { createProjectTimelines } from './project-timelines.js';
import { createDiagram } from './diagram.js';
import previews from '../data/project-previews.json';
import { createRecording } from './recording.js';

const base = import.meta.env.BASE_URL;
const portfolioBase = new URL(base, location.href);
const query = new URLSearchParams(location.search);
const pathId = location.pathname.slice(base.length).match(/^work\/([a-z0-9-]+)(?:\/(?:index\.html)?)?$/)?.[1];
const id = pathId || query.get('project');
const story = hiddenProjects.has(id) ? null : stories.find(project => project.id === id);
if (story && !pathId) {
  const canonical = new URL(`work/${story.id}/`, portfolioBase);
  query.delete('project');
  canonical.search = query;
  canonical.hash = location.hash;
  history.replaceState(history.state, '', canonical);
}
const main = document.querySelector('#story');
main.before(createProjectBackLink(portfolioBase, story?.id));
if (!story) {
  const message = document.createElement('p'); message.className = 'not-found'; message.textContent = 'This project is being prepared.'; main.append(message);
} else {
  document.title = `${story.title} — Steve's experiments`;
  const intro = document.createElement('header'); intro.className = 'story-intro';
  const title = document.createElement('h1'); title.textContent = story.title;
  const summary = document.createElement('p'); summary.className = 'story-summary'; summary.textContent = story.summary;
  const tags = document.createElement('div'); tags.className = 'story-tags';
  for (const tag of story.tags || []) { const item = document.createElement('span'); item.textContent = tag; tags.append(item); }
  intro.append(title, summary, tags); main.append(intro);
  const preview = previews[story.id];
  if (preview) main.append(createRecording(story, preview));
  if (story.presentation === 'history') {
    const timelines = createProjectTimelines(story, {
      initialTrack: query.get('timeline') || query.get('track') || location.hash.slice(1), initialFrame: query.get('frame'),
      onChange({ timeline, frame }) { const url = new URL(location.href); url.searchParams.set('timeline', timeline); url.searchParams.set('frame', frame); history.replaceState(null, '', url); },
    });
    main.append(timelines);
    if (timelines.initialTarget) requestAnimationFrame(() => document.getElementById(timelines.initialTarget)?.scrollIntoView({ block: 'start' }));
  } else if (story.hero && !preview) {
    const image = document.createElement('img'); image.className = 'story-hero'; image.src = `${base}${story.hero}`; image.alt = story.heroAlt || story.title; image.width = 1600; image.height = 1000; main.append(image);
    const caption = document.createElement('p'); caption.className = 'story-hero-caption'; caption.textContent = story.heroCaption || ''; main.append(caption);
  }
  const body = document.createElement('div'); body.className = 'story-body';
  for (const section of story.sections || []) {
    const element = document.createElement('section'); element.className = 'story-section';
    if (section.title) { const heading = document.createElement('h2'); heading.textContent = section.title; element.append(heading); }
    for (const text of section.paragraphs || []) { const paragraph = document.createElement('p'); paragraph.textContent = text; element.append(paragraph); }
    body.append(element);
  }
  main.append(body);
  if (story.diagram) {
    const mechanism = document.createElement('section'); mechanism.className = 'mechanism';
    const heading = document.createElement('h2'); heading.className = 'mechanism-title'; heading.textContent = story.diagram.title || 'What is happening under the surface?';
    mechanism.append(heading, createDiagram(story)); main.append(mechanism);
  }
  if (story.gallery?.length) {
    const section = document.createElement('section'); section.className = 'story-gallery';
    const heading = document.createElement('h2'); heading.textContent = 'A closer look.';
    const grid = document.createElement('div'); grid.className = 'gallery-grid';
    const gallery = [...story.gallery];
    if (preview && story.hero && !gallery.some(shot => shot.image === story.hero)) {
      gallery.unshift({ image: story.hero, caption: story.heroCaption || story.heroAlt || story.title, alt: story.heroAlt || story.title });
    }
    for (const shot of gallery) {
      const figure = document.createElement('figure');
      const image = document.createElement('img'); image.src = `${base}${shot.image}`; image.alt = shot.alt || shot.caption; image.loading = 'lazy'; image.width = shot.width || 1600; image.height = shot.height || 1000;
      const caption = document.createElement('figcaption'); caption.textContent = shot.caption; figure.append(image, caption); grid.append(figure);
    }
    section.append(heading, grid); main.append(section);
  }
  const notes = document.createElement('section'); notes.className = 'source-notes';
  const heading = document.createElement('h2'); heading.textContent = 'Sources & context'; notes.append(heading);
  for (const text of story.notes || []) { const paragraph = document.createElement('p'); paragraph.textContent = text; notes.append(paragraph); }
  const links = document.createElement('div'); links.className = 'source-links';
  for (const source of story.links || []) { const link = document.createElement('a'); link.textContent = source.label; link.href = source.href.startsWith('http') ? source.href : `${base}${source.href}`; links.append(link); }
  if (story.presentation === 'history') { const link = document.createElement('a'); link.href = `${base}evolution/?project=${story.id}&edit=1`; link.textContent = 'Arrange selected images'; links.append(link); }
  notes.append(links);
  if (story.notes?.length || story.links?.length || story.presentation === 'history') main.append(notes);
}

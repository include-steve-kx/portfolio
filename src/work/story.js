import { createProjectBackLink, projectDestination } from '../../public/htmlElements/project-navigation.js';
import { hiddenProjects } from '../data/projects.js';
import { projectStudies } from '../data/project-studies.js';
import stories from '../data/stories.json';
import previews from '../data/project-previews.json';
import { createDiagram } from './diagram.js';
import { createProjectTimelines } from './project-timelines.js';
import { createRecording } from './recording.js';

const base = import.meta.env.BASE_URL;
const portfolioBase = new URL(base, location.href);
const query = new URLSearchParams(location.search);
const pathId = location.pathname.slice(base.length).match(/^work\/([a-z0-9-]+)(?:\/(?:index\.html)?)?$/)?.[1];
const id = pathId || query.get('project');
const hidden = hiddenProjects.has(id);
const story = hidden ? null : stories.find(project => project.id === id);
const main = document.querySelector('#story');

function textElement(tag, text, className) {
  const element = document.createElement(tag);
  element.textContent = text;
  if (className) element.className = className;
  return element;
}

function metadata(study) {
  const list = document.createElement('dl');
  list.className = 'story-metadata';
  for (const [label, value] of [['Year', study.year], ['Type', study.type], ['Role', study.role]]) {
    const item = document.createElement('div');
    item.append(textElement('dt', label), textElement('dd', value));
    list.append(item);
  }
  return list;
}

function imageFigure(shot) {
  const figure = document.createElement('figure');
  const image = document.createElement('img');
  image.src = base + shot.image;
  image.alt = shot.alt || shot.caption || '';
  image.loading = 'lazy';
  image.decoding = 'async';
  if (shot.width && shot.height) {
    image.width = shot.width;
    image.height = shot.height;
  }
  figure.append(image);
  if (shot.caption) figure.append(textElement('figcaption', shot.caption));
  return figure;
}

function timelineSection(project) {
  return createProjectTimelines(project, {
    initialTrack: query.get('timeline') || query.get('track') || location.hash.slice(1),
    initialFrame: query.get('frame'),
    onChange({ timeline, frame }) {
      const url = new URL(location.href);
      url.searchParams.set('timeline', timeline);
      url.searchParams.set('frame', frame);
      history.replaceState(history.state, '', url);
    },
  });
}

function renderStory(project, study) {
  document.title = `${project.title} — Steve's experiments`;
  const intro = document.createElement('header');
  intro.className = 'story-intro';
  intro.append(textElement('h1', project.title), metadata(study));
  main.append(intro);

  const cover = {
    image: project.hero,
    alt: project.heroAlt || project.title,
    caption: study.coverCaption || project.heroCaption,
  };
  const preview = previews[project.id];
  if (preview) main.append(createRecording(project, preview, study.previewCaption));
  else if (cover.image) main.append(imageFigure(cover));
  main.append(textElement('p', study.opening, 'story-opening'));

  const images = new Map((project.gallery || []).map(shot => [shot.image.split('/').at(-1), shot]));
  if (preview && cover.image) images.set('cover', cover);
  for (const chapter of study.chapters) {
    const section = document.createElement('section');
    section.className = 'story-chapter';
    const copy = document.createElement('div');
    copy.className = 'story-section';
    copy.append(textElement('h2', chapter.title), ...chapter.paragraphs.map(paragraph => textElement('p', paragraph)));
    section.append(copy);
    const figures = (chapter.figures || []).map(key => images.get(key)).filter(Boolean);
    if (figures.length) {
      const media = document.createElement('div');
      media.className = 'chapter-media';
      media.append(...figures.map(imageFigure));
      section.append(media);
    }
    if (chapter.diagram) section.append(createDiagram(project));
    if (chapter.timeline) {
      const timelines = timelineSection(project);
      section.append(timelines);
      const target = timelines.initialTarget || (query.has('frame') ? timelines.querySelector('.timeline-chapter')?.id : null);
      if (target) requestAnimationFrame(() => document.getElementById(target)?.scrollIntoView({ block: 'start' }));
    }
    main.append(section);
  }

  const sources = project.links || [];
  const notes = project.notes || [];
  if (sources.length || notes.length || project.presentation === 'history') {
    const section = document.createElement('section');
    section.className = 'source-notes';
    section.append(textElement('h2', 'Sources and capture notes'), ...notes.map(note => textElement('p', note)));
    const links = document.createElement('div');
    links.className = 'source-links';
    for (const source of sources) {
      const link = textElement('a', source.label);
      link.href = projectDestination(source.href, portfolioBase, location.href);
      links.append(link);
    }
    if (project.presentation === 'history') {
      const link = textElement('a', 'Arrange selected images');
      link.href = `${base}evolution/?project=${project.id}&edit=1`;
      links.append(link);
    }
    if (links.childElementCount) section.append(links);
    main.append(section);
  }
}

if (story && !pathId) {
  const canonical = new URL(`work/${story.id}/`, portfolioBase);
  query.delete('project');
  canonical.search = query;
  canonical.hash = location.hash;
  history.replaceState(history.state, '', canonical);
}
main.before(createProjectBackLink(portfolioBase, story?.id));
if (story) {
  renderStory(story, projectStudies[story.id]);
} else {
  const message = textElement('p', hidden ? 'This project is being prepared.' : 'This project page could not be found.');
  const browse = textElement('a', 'Browse the projects');
  browse.href = base + 'lab/?view=grid';
  const section = document.createElement('section');
  section.className = 'not-found';
  section.append(message, browse);
  main.append(section);
}

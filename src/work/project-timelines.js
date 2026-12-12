import { createTimeline } from './timeline.js';
import { projectTimelines, initialTimeline } from './progression-data.js';

export function createProjectTimelines(project, { initialTrack, initialFrame, onChange } = {}) {
  const root = document.createElement('div'); root.className = 'project-timelines';
  const timelines = projectTimelines(project);
  const active = initialTimeline(timelines, initialTrack, initialFrame);
  if (timelines.length > 1 && (initialTrack || initialFrame)) root.initialTarget = active?.id;
  if (timelines.length > 1) {
    const navigation = document.createElement('nav'); navigation.className = 'timeline-contents'; navigation.setAttribute('aria-label', 'Design progressions');
    for (const timeline of timelines) {
      const link = document.createElement('a'); link.href = `#${timeline.id}`; link.textContent = timeline.navLabel || timeline.title;
      link.addEventListener('click', event => {
        if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
        const frame = root.querySelector(`[data-timeline="${timeline.key}"]`)?.dataset.frame || timeline.frames[0]?.id;
        onChange?.({ project: project.id, timeline: timeline.key, frame }, { immediate: true });
      });
      navigation.append(link);
    }
    root.append(navigation);
  }
  const viewers = [];
  for (const timeline of timelines) {
    const section = document.createElement('section'); section.className = 'timeline-chapter'; section.id = timeline.id;
    const heading = document.createElement('h2'); heading.textContent = timeline.title; heading.id = `${timeline.id}-title`; section.setAttribute('aria-labelledby', heading.id);
    const intro = document.createElement('p'); intro.className = 'timeline-chapter-description'; intro.textContent = timeline.description || '';
    const viewer = createTimeline(timeline, { initialFrame: active === timeline ? initialFrame : null, onChange });
    viewers.push(viewer); section.append(heading, viewer, intro); root.append(section);
  }
  root.dispose = () => viewers.forEach(viewer => viewer.dispose());
  return root;
}

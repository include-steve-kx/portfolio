import captures from '../data/stories.json';

export async function loadStudyComponents(id, types, query, urlWriter) {
  const project = captures.find(project => project.id === id);
  const components = {};
  if (types.has('diagram')) {
    const { createDiagram } = await import('./diagram.js');
    components.diagram = () => createDiagram(project);
  }
  if (types.has('timeline')) {
    const { createProjectTimelines } = await import('./project-timelines.js');
    components.timeline = () => {
      const timelines = createProjectTimelines(project, {
        initialTrack: query.get('timeline') || query.get('track') || location.hash.slice(1),
        initialFrame: query.get('frame'),
        onChange({ timeline, frame }, { immediate = false } = {}) {
          const url = urlWriter.current;
          url.searchParams.set('timeline', timeline);
          url.searchParams.set('frame', frame);
          urlWriter.write(url);
          if (immediate) urlWriter.flush();
        },
      });
      const target = timelines.initialTarget || (query.has('frame') ? timelines.querySelector('.timeline-chapter')?.id : null);
      if (target) requestAnimationFrame(() => document.getElementById(target)?.scrollIntoView({ block: 'start' }));
      return timelines;
    };
  }
  return components;
}

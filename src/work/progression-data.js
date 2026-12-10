/** Resolve authored timelines against the shared, source-backed image inventory. */
export function projectTimelines(project) {
  const frames = (project.tracks || []).flatMap(track => track.frames.map(frame => ({
    ...frame,
    conditions: { ...track.conditions, ...frame.conditions },
    comparisonNote: frame.comparisonNote || track.note,
  })));
  const byId = new Map(frames.map(frame => [frame.id, frame]));
  const definitions = project.timelines || [{ id: 'history', title: project.title, frameIds: frames.map(frame => frame.id) }];
  return definitions.map(definition => ({
    ...definition,
    id: `${project.id}-${definition.id}`,
    key: definition.id,
    projectId: project.id,
    projectTitle: project.title,
    frames: definition.frameIds.map(id => {
      if (!byId.has(id)) throw new Error(`${project.id}/${definition.id}: missing selected image ${id}`);
      return byId.get(id);
    }),
  }));
}

export function initialTimeline(timelines, key, frameId) {
  return timelines.find(timeline => timeline.key === key || timeline.id === key)
    || timelines.find(timeline => timeline.frames.some(frame => frame.id === frameId))
    || timelines[0];
}

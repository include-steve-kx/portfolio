import { projects } from '../data/projects.js';
import { originalProjectCopy } from './original-project-copy.js';

const primaryColors = {
  'vertical-transit': '#80ddd0',
  'buffer-experiments': '#9cafef',
  pond: '#78c7a8',
  aer0lith: '#a886e3',
  fieldframe: '#ffc188',
  'retarget-lab': '#8aa9fa',
  cyberia: '#c585e0',
  'escher-infinite-2': '#bead88',
  'lookout-aerial': '#6ab3ee',
  warpedReality: '#cd8fa7',
  bufferJS: '#98c6a0',
  clothSimulation: '#c8daec',
  arboretum: '#a6bb70',
  spatialCursor: '#98bcee',
  dora: '#f5ba59',
  spatialMeasure: '#aabacb',
  gsViewer: '#e3ac78',
  comicBook: '#f5ca6b',
  spatialAI: '#bd9fe2',
  reer: '#daff45',
};

const liveActions = {
  dora: 'enlarge',
  clothSimulation: 'ripple',
  comicBook: 'next',
  reer: 'nextPhase',
};

export const openingProject = 'vertical-transit';

export const galleryProjects = projects.map(project => {
  const original = originalProjectCopy[project.id];
  return {
    ...project,
    title: original?.title || project.title,
    summary: original ? original.subtitle || original.lead : project.description,
    lead: original?.subtitle ? original.lead : '',
    details: original?.description,
    color: primaryColors[project.id],
    interactive: liveActions[project.id],
  };
});

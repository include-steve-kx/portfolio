import { projects } from '../data/projects.js';
import { originalProjectCopy } from './original-project-copy.js';

const credit = {
  warpedReality: ['2022–2024', 'Creative Developer · 3D Graphics & Shader Developer'],
  dora: ['2021–2022', 'Game Developer (Unreal Engine 5) · Interactive Designer'],
  clothSimulation: ['2022–2024', 'Creative Developer · 3D Graphics & Shader'],
  arboretum: ['2021–2022', 'Game Developer (Unreal Engine 5) · 3D Graphics & Shader Developer'],
  bufferJS: ['2023–2024', 'Creative Developer · 2D / 3D Graphics'],
  spatialCursor: ['2022–2024', 'Project Lead · Spatial Interaction Designer · 3D Graphics Engineer'],
  spatialMeasure: ['2022–2024', 'Project Lead · Spatial Interaction Designer · 3D Graphics & Shader'],
  gsViewer: ['2023–2024', 'Project Lead · 3D Graphics Engineer · WebGL and GLSL shader'],
  spatialAI: ['2023–2024', 'Project Lead · AI Interface Designer · 3D Graphics Engineer'],
};

const newDescriptions = {
  'vertical-transit': 'What happens when six elevators share the same queue? I built a sim where I can ride along with a car, see where it plans to stop, and watch people pile up on a floor.',
  'buffer-experiments': 'I started with a grid of characters. Now the windows, menus, sprites, and drawing tools all go through that same grid. There’s even a little disk to save things to.',
  pond: 'I wanted the fish, plants, and rain to move the same water. A fish leaves a wake, a leaf drifts through it, and tilting the phone changes which way the water flows.',
  aer0lith: 'What if the terrain could fold all the way around the plane? I turned the world into a density field so I could fly under arches and through caves. The scans briefly show what’s hiding in the rock.',
  fieldframe: 'I wanted to see where I was pointing the camera when I took a photo. Fieldframe keeps the map next to the viewfinder. Play a recording back and the map follows along.',
  'retarget-lab': 'Take one wide shot and make it fit a narrow screen. What do you cut, and what do you bend? I put the original next to the result so I could watch those choices as the subject moves.',
  cyberia: 'I built a warehouse club in the browser and gave the crowd, lights, and screens the same beat. There’s a WGSL editor inside the room, so I can change what plays on the screens while the club is running.',
  'escher-infinite-2': 'How does Escher make a picture curl into itself? I pulled one ring of the picture into a rectangle in log space. Move the pivot or change the spiral and you can see where that strip ends up.',
  'lookout-aerial': 'I worked on the view from above the boat. Depth becomes terrain, docks and bridges take shape in 3D, and the camera and chart can both tell you something about what’s in the water.',
};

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

export const livePieces = {
  dora: {
    hint: 'Hover or tap the props to enlarge them.',
    buttons: [{ action: 'enlarge', label: 'Enlarge props' }],
  },
  clothSimulation: {
    hint: 'Move across the cloth or tap it to make ripples.',
    buttons: [{ action: 'ripple', label: 'Make a ripple' }],
  },
  comicBook: {
    hint: 'Tap either side of the book or use the page buttons.',
    buttons: [
      { action: 'previous', label: 'Previous page' },
      { action: 'next', label: 'Next page' },
    ],
  },
  reer: { hint: 'Move through the chair’s printing phases.', range: true },
};

export const openingProject = 'vertical-transit';

export const arcProjects = projects.map(project => {
  const original = originalProjectCopy[project.id];
  return {
    ...project,
    title: original?.title || project.title,
    summary: original ? original.subtitle || original.lead : project.description,
    lead: original?.subtitle ? original.lead : '',
    details: original ? original.description : newDescriptions[project.id],
    color: primaryColors[project.id],
    credit: credit[project.id],
    interactive: livePieces[project.id],
  };
});

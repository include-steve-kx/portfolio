import { projects } from '../data/projects.js';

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

const details = {
  dora: {
    quote: 'How do we deal with past trauma?',
    description: 'A story about loss & found of inner peace after trauma. Made in UE5 with Niagara particle system, animation system, and blueprints. All 3D objects modeled in Blender.',
  },
  clothSimulation: {
    description: 'I’ve done several experiments with cloth, from GPU simulation and hand detection to wrapping it around objects and measuring the volume inside.',
  },
  comicBook: {
    description: 'I’ve always wanted to make a fully procedural, scrollable comic book that captures realistic page bending. The vertex shader bends each page as it turns.',
  },
  reer: {
    description: 'An interactive 3D chair that morphs through different phases, to illustrate the 3D printing process and recyclable mindset behind Reer’s product design.',
  },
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

export const arcProjects = projects.map(project => ({
  ...project,
  intro: details[project.id],
  credit: credit[project.id],
  interactive: livePieces[project.id],
}));

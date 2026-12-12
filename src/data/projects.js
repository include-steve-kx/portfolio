import { recentProjects } from './new-projects.js';
import previews from './project-previews.json' with { type: 'json' };
import { pagePath } from '../site/paths.js';

// The original project records and destinations remain intact below the additions.
const projectRecords = [
  ...recentProjects,
  { id: 'warpedReality', title: 'Warped Reality', category: 'computational-art', description: 'What if light doesn’t travel on a straight path? What if camera doesn’t take pictures the way it used to?', video: 'warpedReality/final.mp4', href: 'warpedReality/index.html' },
  { id: 'bufferJS', title: 'buffer.js', category: 'computational-art', description: 'A retro-inspired ASCII render engine, in pure JavaScript.', video: 'bufferJS/4d_cube.mp4', href: 'bufferJS/index.html' },
  { id: 'clothSimulation', title: 'Interactive Cloth', category: 'computational-art', description: 'Various cloth simulation experiments, on CPU and GPU', video: 'clothSimulation/cloth_hand.mp4', href: 'clothSimulation/index.html' },
  { id: 'arboretum', title: 'Arboretum', category: 'game', description: 'Players interact with the plants by touching them & generating a unique audio-visual map of the whole journey.', video: 'arboretum/arboretum.mp4', href: 'arboretum/index.html' },
  { id: 'spatialCursor', title: 'Spatial Cursor', category: 'spatial-interface', description: 'Re-imagine traditional mouse cursors, in 3D space', video: 'spatialCursor/spatial_cursor_design.mp4', href: 'spatialCursor/index.html' },
  { id: 'dora', title: "Dora's Firefly", category: 'game', description: 'Interactive Storytelling in Unreal Engine 5', video: 'dora/dora.mp4', href: 'dora/index.html' },
  { id: 'spatialMeasure', title: 'Spatial Measurement Tool', category: 'spatial-interface', description: 'Lunar Surface Geospatial Analysis', video: 'spatialMeasure/moon.mp4', href: 'spatialMeasure/index.html' },
  { id: 'gsViewer', title: 'Customized 3D Gaussian Splatting viewer', category: 'spatial-interface', description: 'Customized splat viewer with raycasting, segmentation labels, and multi-scene editing support', video: 'gsViewer/gs_viewer_final.mp4', href: 'gsViewer/index.html' },
  { id: 'comicBook', title: 'GLSL Comic Book', category: 'computational-art', description: 'Fully procedural comic book shader written in GLSL', image: 'comicBook/14.jpg', href: 'https://include-steve-kx.github.io/GLSL-comic-book-shader/' },
  { id: 'spatialAI', title: 'Spatial AI', category: 'spatial-interface', description: 'Engage in interactive dialogues with your digital twin', video: 'spatialAI/gs_chatbot_1.mp4', href: 'spatialAI/index.html' },
  { id: 'reer', title: 'Reer (client work)', category: 'client', description: 'Three.js homepage studies: point-cloud models, scroll animation, and type built up in layers.', href: 'https://www.reer.co' },
];

export const hiddenProjects = new Set(['fieldframe', 'retarget-lab', 'escher-infinite-2']);

export const allProjects = projectRecords.map(project => {
  const preview = previews[project.id];
  return preview ? { ...project, video: preview.video, image: preview.image, preview } : project;
});

export const projects = allProjects.filter(project => !hiddenProjects.has(project.id));
export const detailRoutes = new Map(allProjects
  .filter(project => !/^https?:/.test(project.href))
  .map(project => [pagePath(project.href), project]));

export const categoryNames = {
  all: 'Everything',
  'computational-art': 'Computational Art',
  'spatial-interface': 'Spatial Interface',
  game: 'Game',
  'creative-tool': 'Creative Tool',
};

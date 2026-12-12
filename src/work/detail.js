import { detailRoutes, hiddenProjects } from '../data/projects.js';
import { basePath, pagePath, siteBase } from '../site/paths.js';
import { createPortfolioUrlWriter, enhanceProjectBackLink } from '../site/project-navigation.js';
import { enhanceArticle } from './article-body.js';

const base = siteBase();
const routePath = pagePath(location.pathname.slice(basePath.length));
const query = new URLSearchParams(location.search);
const legacy = routePath === 'work' && detailRoutes.get(`work/${query.get('project')}`);

async function mountComponents(main, id) {
  const placeholders = [...main.querySelectorAll('[data-project-component]')];
  if (!placeholders.length) return;

  const types = new Set(placeholders.map(node => node.dataset.projectComponent));
  const { loadStudyComponents } = await import('./study-components.js');
  const components = await loadStudyComponents(id, types, query, createPortfolioUrlWriter());
  for (const node of placeholders) node.replaceWith(components[node.dataset.projectComponent]());
}

if (legacy) {
  const canonical = new URL(legacy.href, base);
  query.delete('project');
  canonical.search = query;
  canonical.hash = location.hash;
  location.replace(canonical.href);
} else {
  const id = detailRoutes.get(routePath)?.id;
  const main = document.querySelector('[data-project-detail]');
  enhanceProjectBackLink(document.querySelector('.project-back-link'), base, hiddenProjects.has(id) ? undefined : id);
  enhanceArticle(main);
  mountComponents(main, id).catch(error => console.warn('Project graphics could not load.', error));
}

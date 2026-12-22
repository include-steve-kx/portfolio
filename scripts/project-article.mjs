import { projectDemos, projectDestination } from '../src/site/project-navigation.js';

export const escapeHtml = (value = '') => String(value)
  .replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;');

export function renderProjectArticle(article, project, base) {
  const { id } = project;
  const site = new URL(base, 'http://vite.local');
  const page = new URL(project.href, site);
  const original = article.layout === 'original';
  const mediaBase = original ? new URL(`${id}/`, site) : site;
  const preview = article.blocks.find(block => block.type === 'video');
  const toHref = url => url.origin === site.origin ? url.pathname + url.search + url.hash : url.href;
  const mediaHref = file => escapeHtml(toHref(new URL(file, mediaBase)));
  const body = blocks => blocks.map(block => render(block)).join('');
  const dimensions = ({ width, height }) =>
    (width ? ` width="${escapeHtml(width)}"` : '') + (height ? ` height="${escapeHtml(height)}"` : '');

  function text(block, tag, originalClass, className) {
    const element = original ? 'div' : tag;
    const style = original ? originalClass : className;
    return `<${element}${style ? ` class="${style}"` : ''}>${block.html ?? escapeHtml(block.text)}</${element}>`;
  }

  function image(block, style) {
    const { src, alt, caption } = block;
    const img = `<img${original ? ' class="temp-img"' : ''} src="${mediaHref(src)}" alt="${escapeHtml(alt)}" loading="lazy" decoding="async"${dimensions(block)}${style}>`;
    if (original) return img;
    return `<figure>${img}${caption ? `<figcaption>${escapeHtml(caption)}</figcaption>` : ''}</figure>`;
  }

  function video(block, style) {
    const { src, poster, label, caption } = block;
    const href = mediaHref(src);
    const anchor = block === preview ? ' id="project-preview"' : '';
    const classes = original ? ' class="temp-video temp-video-full"' : '';
    const posterAttr = poster ? ` poster="${mediaHref(poster)}"` : '';
    const labelAttr = label ? ` aria-label="${escapeHtml(label)}"` : '';
    const fallback = caption ? `<a href="${href}">Open the ${escapeHtml(article.title)} recording</a>` : '';
    const player = `<video${caption ? '' : anchor}${classes} src="${href}"${posterAttr}${labelAttr}${dimensions(block)}${style} muted playsinline webkit-playsinline loop controls preload="none">${fallback}</video>`;
    if (!caption) return player;
    return `<figure class="story-recording"${anchor}>${player}<figcaption>${escapeHtml(caption)}</figcaption><a class="recording-fallback" href="${href}" hidden>Open recording</a></figure>`;
  }

  function grid({ items, columns }) {
    if (!original) return `<div class="chapter-media">${body(items)}</div>`;
    const size = 100 / columns;
    const style = ` style="width:min(100%, ${size}vw);max-height:min(100%, ${size}vh)"`;
    return `<div class="temp-grid-gallery" style="grid-template-columns:repeat(${columns}, auto)">${items.map(item => render(item, style)).join('')}</div>`;
  }

  function sources({ notes, links, editHistory }) {
    const references = links.map(({ href, label }) => {
      const target = toHref(new URL(projectDestination(href, site, page)));
      return `<a href="${escapeHtml(target)}">${escapeHtml(label)}</a>`;
    });
    if (editHistory) references.push(`<a href="${base}evolution/?project=${encodeURIComponent(id)}&amp;edit=1">Arrange selected images</a>`);
    const copy = notes.map(note => `<p>${escapeHtml(note)}</p>`).join('');
    const sourceLinks = references.length ? `<div class="source-links">${references.join('')}</div>` : '';
    return `<section class="source-notes"><h2>Sources and capture notes</h2>${copy}${sourceLinks}</section>`;
  }

  const renderers = {
    paragraph: block => text(block, 'p', 'temp-text'),
    opening: block => text(block, 'p', 'temp-text', 'story-opening'),
    quote: block => text(block, 'blockquote', 'temp-quote'),
    section: block => text(block, 'h2', 'temp-section-title'),
    subsection: block => text(block, 'h3', 'temp-sub-section-title'),
    chapter: block => `<section class="story-chapter">${body(block.blocks)}</section>`,
    copy: block => `<div class="story-section">${body(block.blocks)}</div>`,
    image, video, grid, sources,
    diagram: () => '<div data-project-component="diagram"></div>',
    timeline: () => '<div data-project-component="timeline"></div>',
  };

  function render(block, style = '') {
    const renderer = renderers[block.type];
    if (!renderer) throw new Error(`Unknown article block: ${id}/${block.type}`);
    return renderer(block, style);
  }

  const fields = article.metadata.map(({ term, value, html }) =>
    `<div><dt>${html ? term : escapeHtml(term)}</dt><dd>${html ? value : escapeHtml(value)}</dd></div>`).join('');
  const demo = projectDemos.get(id);
  const liveLabel = '· VIEW LIVE';
  const liveLink = demo ? `<a class="portfolio-button project-live-link" href="${escapeHtml(demo)}" target="_blank" rel="noopener noreferrer" aria-label="View live (opens in a new tab)">${liveLabel}<span class="project-live-fill" aria-hidden="true">${liveLabel}</span></a>` : '';
  const metadata = `<div class="project-metadata-row"><dl class="project-metadata">${fields}</dl>${liveLink}</div>`;
  const title = `<h1${original ? ' class="temp-title"' : ''}>${escapeHtml(article.title)}</h1>`;
  const intro = original ? title + metadata : `<header class="story-intro">${title}${metadata}</header>`;
  return { content: intro + body(article.blocks), hasPreview: Boolean(preview), poster: preview?.poster && mediaHref(preview.poster) };
}

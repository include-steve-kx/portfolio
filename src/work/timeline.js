import { element as node } from '../site/element.js';
import { assetUrl } from '../site/paths.js';
import { createTimelineImageCache } from './timeline-image-cache.js';

/** A self-contained, read-only viewer. Each instance owns its image and playhead. */
export function createTimeline(timeline, { initialFrame, onChange } = {}) {
  const { frames } = timeline;
  const root = node('section', 'progress-viewer');
  root.dataset.timeline = timeline.key;
  root.setAttribute('aria-label', `${timeline.title} progression`);
  const toolbar = node('div', 'progress-toolbar');
  const count = node('span', 'progress-count');
  toolbar.append(node('span', '', 'Interface progression'), count);
  const figure = node('figure', 'progress-figure');
  const stage = node('div', 'progress-stage');
  const image = node('img'); image.width = 1600; image.height = 1000; image.decoding = 'async'; image.hidden = true;
  const loading = node('span', 'frame-loading', 'Loading image…'); loading.hidden = true;
  const error = node('div', 'frame-error'); error.hidden = true;
  const errorText = node('p');
  const retry = node('button', '', 'Try again'); retry.type = 'button';
  error.append(errorText, retry);
  const empty = node('p', 'pool-empty', 'There are no images in this timeline yet.'); empty.hidden = frames.length > 0;
  stage.append(image, loading, error, empty);
  const navigation = node('div', 'progress-navigation');
  const previous = node('button', '', 'Previous'); previous.type = 'button'; previous.setAttribute('aria-label', `Previous ${timeline.title} frame`);
  const rangeLabel = node('label', 'timeline-range-label');
  const range = node('input'); range.type = 'range'; range.min = '0'; range.max = String(Math.max(0, frames.length - 1)); range.step = '1'; range.value = '0';
  range.setAttribute('aria-label', `${timeline.title} timeline frame`); range.disabled = frames.length < 2;
  rangeLabel.append(range);
  const next = node('button', '', 'Next'); next.type = 'button'; next.setAttribute('aria-label', `Next ${timeline.title} frame`);
  navigation.append(previous, rangeLabel, next);
  const strip = node('ol', 'timeline-strip'); strip.setAttribute('aria-label', `${timeline.title} thumbnails`);
  const caption = node('figcaption');
  const title = node('h3'), meta = node('p', 'frame-meta'), description = node('p', 'frame-description'), badges = node('div', 'frame-badges');
  caption.append(title, meta, description, badges);
  figure.append(stage, navigation, strip, caption);
  const instructions = node('p', 'timeline-instruction', 'Hover over the thumbnails or slider to explore. Drag, tap, or use the arrow keys.');
  const fullImage = node('a', 'full-image-link', 'Open full-size screenshot'); fullImage.target = '_blank'; fullImage.rel = 'noopener'; fullImage.hidden = true;
  const conditions = node('details', 'capture-conditions'); conditions.append(node('summary', '', 'Camera, conditions & source'));
  const facts = node('dl'); conditions.append(facts);
  const announcement = node('p', 'sr-only'); announcement.setAttribute('role', 'status');
  root.append(toolbar, figure, instructions, fullImage, conditions, announcement);
  let index = -1, displayed = -1, disposed = false;
  let pending, loadObserver, revealFrame;
  const cache = createTimelineImageCache(), thumbnails = [];

  function loadImage(frame, priority) {
    return cache.load(frame.id, assetUrl(frame.image), priority);
  }
  function revealThumbnail() {
    const thumb = thumbnails[index];
    if (!thumb || !root.isConnected) return;
    const bounds = thumb.getBoundingClientRect(), viewport = strip.getBoundingClientRect();
    if (bounds.left < viewport.left) strip.scrollLeft += bounds.left - viewport.left - 5;
    else if (bounds.right > viewport.right) strip.scrollLeft += bounds.right - viewport.right + 5;
  }
  function addFact(label, value) {
    if (value) facts.append(node('dt', '', label), node('dd', '', value));
  }
  function selectIndex(selected) {
    thumbnails[index]?.setAttribute('aria-pressed', 'false');
    index = selected;
    const frame = frames[index];
    range.value = String(index);
    range.setAttribute('aria-valuetext', `${index + 1} of ${frames.length}: ${frame.label}`);
    count.textContent = `${index + 1} / ${frames.length}`;
    previous.disabled = index === 0;
    next.disabled = index === frames.length - 1;
    thumbnails[index].setAttribute('aria-pressed', 'true');
  }
  function queueReveal() {
    if (disposed || !root.isConnected || revealFrame !== undefined) return;
    revealFrame = requestAnimationFrame(() => {
      revealFrame = undefined;
      revealThumbnail();
    });
  }
  function announceFrame(frame) {
    announcement.textContent = `${frame.label}. ${frame.description || ''}`;
  }
  async function show(value, { scroll = false, announce = false, notify = true } = {}) {
    const selected = Math.max(0, Math.min(frames.length - 1, Math.round(Number(value))));
    const frame = frames[selected];
    if (!frame || disposed) return;
    loadObserver?.disconnect();
    loadObserver = undefined;
    if (index !== selected) selectIndex(selected);
    if (scroll) queueReveal();
    if (pending?.index === selected) {
      pending.announce ||= announce;
      pending.notify ||= notify;
      return;
    }
    if (!pending && displayed === selected) {
      if (announce) announceFrame(frame);
      return;
    }
    const selection = { index: selected, announce, notify };
    pending = selection;
    error.hidden = true; loading.hidden = false; stage.setAttribute('aria-busy', 'true');
    fullImage.hidden = true;
    let asset;
    try {
      asset = await loadImage(frame, 'high');
    } catch {
      if (pending !== selection) return;
      pending = undefined;
      displayed = -1;
      delete root.dataset.frame;
      image.hidden = true; loading.hidden = true; error.hidden = false; stage.setAttribute('aria-busy', 'false');
      title.textContent = frame.label; description.textContent = ''; meta.textContent = ''; badges.replaceChildren(); facts.replaceChildren();
      errorText.textContent = `“${frame.label}” could not load. Try again or choose another thumbnail.`;
      return;
    }
    if (pending !== selection) return;
    pending = undefined;
    // Commit the image and its caption together, including after rapid scrubbing.
    image.src = asset.src; image.alt = frame.alt || `${timeline.projectTitle}: ${frame.label}`; image.hidden = false;
    title.textContent = frame.label;
    meta.textContent = [frame.dateLabel || frame.date, frame.version, frame.commit?.slice(0, 8)].filter(Boolean).join(' · ');
    description.textContent = frame.description || '';
    badges.replaceChildren();
    if (frame.synthetic) badges.append(node('span', '', 'Synthetic demonstration'));
    if (frame.sourceKind === 'recovered') badges.append(node('span', '', 'Recovered source snapshot'));
    if (frame.status === 'local') badges.append(node('span', '', 'Local development revision'));
    facts.replaceChildren();
    addFact('Camera', frame.conditions?.camera); addFact('Start', frame.conditions?.start); addFact('Viewport', frame.conditions?.viewport);
    addFact('Source', frame.sourceLabel || (frame.commit && `Source commit ${frame.commit}`));
    addFact('Fixture', frame.conditions?.fixture); addFact('Comparison note', frame.comparisonNote);
    fullImage.href = asset.src; fullImage.hidden = false;
    loading.hidden = true; stage.setAttribute('aria-busy', 'false'); displayed = selected;
    root.dataset.frame = frame.id;
    if (selection.announce) announceFrame(frame);
    if (selection.notify) onChange?.({ project: timeline.projectId, timeline: timeline.key, frame: frame.id });
    for (const neighbor of [frames[selected - 1], frames[selected + 1]]) {
      if (neighbor) loadImage(neighbor, 'low').catch(() => {});
    }
  }
  frames.forEach((frame, position) => {
    const item = node('li', 'timeline-item'), thumb = node('button', 'frame-thumbnail'); thumb.type = 'button'; thumb.dataset.imageId = frame.id;
    thumb.setAttribute('aria-label', `${frame.label}, ${frame.dateLabel || frame.date || 'Source snapshot'}`);
    thumb.setAttribute('aria-pressed', 'false');
    const thumbnail = node('img'); thumbnail.alt = ''; thumbnail.width = 160; thumbnail.height = 100; thumbnail.loading = 'lazy'; thumbnail.decoding = 'async'; thumbnail.src = assetUrl(frame.thumbnail || frame.image);
    thumb.append(thumbnail, node('span', '', frame.shortLabel || frame.label), node('small', '', frame.dateLabel || frame.date));
    thumb.addEventListener('click', () => show(position, { announce: true }));
    thumb.addEventListener('pointerenter', event => { if (event.pointerType === 'mouse') show(position); });
    thumb.addEventListener('focus', () => show(position));
    thumb.addEventListener('keydown', event => {
      if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
      event.preventDefault();
      const target = event.key === 'Home' ? 0 : event.key === 'End' ? frames.length - 1 : Math.max(0, Math.min(frames.length - 1, position + (event.key === 'ArrowRight' ? 1 : -1)));
      thumbnails[target].focus({ preventScroll: true }); show(target, { scroll: true, announce: true });
    });
    thumbnails.push(thumb); item.append(thumb); strip.append(item);
  });
  previous.addEventListener('click', () => show(index - 1, { scroll: true, announce: true }));
  next.addEventListener('click', () => show(index + 1, { scroll: true, announce: true }));
  range.addEventListener('input', () => show(range.value, { scroll: true }));
  range.addEventListener('pointermove', event => {
    if (event.pointerType !== 'mouse' || event.buttons !== 0 || frames.length < 2) return;
    const rect = range.getBoundingClientRect();
    if (rect.width) show((event.clientX - rect.left) / rect.width * (frames.length - 1), { scroll: true });
  });
  retry.addEventListener('click', () => show(index));
  const resizeObserver = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(queueReveal);
  resizeObserver?.observe(strip);
  root.dispose = () => {
    disposed = true;
    pending = undefined;
    loadObserver?.disconnect();
    loadObserver = undefined;
    resizeObserver?.disconnect();
    if (revealFrame !== undefined) cancelAnimationFrame(revealFrame);
    cache.clear();
  };
  root.selectFrame = id => show(frames.findIndex(frame => frame.id === id), { scroll: true });
  if (frames.length) {
    selectIndex(Math.max(0, frames.findIndex(frame => frame.id === initialFrame)));
    const loadInitial = () => show(index, { notify: false, scroll: true });
    if (typeof IntersectionObserver === 'undefined') loadInitial();
    else {
      loadObserver = new IntersectionObserver(entries => {
        if (loadObserver && entries.some(entry => entry.isIntersecting)) loadInitial();
      }, { rootMargin: '300px' });
      loadObserver.observe(stage);
    }
  } else { count.textContent = '0 / 0'; previous.disabled = true; next.disabled = true; conditions.hidden = true; instructions.hidden = true; }
  return root;
}

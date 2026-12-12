import { element as node } from '../site/element.js';
import { assetUrl } from '../site/paths.js';
import { readPool, savePool, normalizePool, moveImage, poolRows, storeImage, storeImages, readImage, imageDataURL } from './image-pool.js';
import { createTimelineImageCache } from './timeline-image-cache.js';

const button = (text, action, label) => { const el = node('button', '', text); el.type = 'button'; if (label) el.setAttribute('aria-label', label); el.addEventListener('click', action); return el; };
const rasterType = /^image\/(png|jpeg|webp|gif|avif)$/;

export function createTimeline(project, { review = false, initialShot, onChange } = {}) {
  const root = node('section', 'progress-viewer');
  root.setAttribute('aria-label', `${project.title} interface progression`);
  const sourceFrames = (project.tracks || []).flatMap(track => track.frames.map(frame => ({ ...frame, conditions: { ...track.conditions, ...frame.conditions }, comparisonNote: frame.comparisonNote || track.note, originTrack: frame.originTrack || track.id })));
  const sourceById = new Map(sourceFrames.map(frame => [frame.id, frame]));
  let pool;
  try { pool = readPool(project, localStorage); } catch { pool = normalizePool(project.id, [...sourceById.keys()]); }
  let frames = [], index = -1, request = 0, dragging = null, disposed = false;
  const cache = createTimelineImageCache(), objectURLs = new Map(), rows = new Map();

  const toolbar = node('div', 'progress-toolbar');
  const toolbarName = node('span', '', review ? 'One image pool. Your order.' : 'Interface history');
  const toolbarActions = node('div', 'progress-toolbar-actions');
  const count = node('span', 'progress-count');
  const usedLabel = node('label', 'used-preview');
  const usedOnly = node('input'); usedOnly.type = 'checkbox'; usedOnly.checked = !review;
  usedLabel.append(usedOnly, document.createTextNode('Preview used images')); usedLabel.hidden = !review;
  const editLink = node('a', '', 'Edit image pool'); editLink.href = `#image-pool-${project.id}`; editLink.hidden = !review;
  toolbarActions.append(usedLabel, editLink, count); toolbar.append(toolbarName, toolbarActions);
  const figure = node('figure', 'progress-figure');
  const stage = node('div', 'progress-stage');
  const image = node('img'); image.decoding = 'async'; image.width = 1600; image.height = 1000; image.hidden = true;
  const loading = node('span', 'frame-loading', 'Loading image…'); loading.hidden = true;
  const error = node('p', 'frame-error', 'This image could not load. Choose another thumbnail or try it again.'); error.hidden = true;
  const empty = node('p', 'pool-empty', 'No images in this preview. Add or restore an image in the pool, or turn off “Preview used images”.'); empty.hidden = true;
  stage.append(image, loading, error, empty);
  const caption = node('figcaption');
  const title = node('h3'), meta = node('p', 'frame-meta'), description = node('p', 'frame-description'), badges = node('div', 'frame-badges');
  caption.append(title, meta, description, badges);
  const navigation = node('div', 'progress-navigation');
  const previous = button('Previous', () => show(index - 1, { scroll: true, announce: true }), 'Previous timeline frame');
  const rangeLabel = node('label', 'timeline-range-label');
  const range = node('input'); range.type = 'range'; range.min = '0'; range.step = '1'; range.setAttribute('aria-label', 'Timeline frame');
  rangeLabel.append(range);
  const next = button('Next', () => show(index + 1, { scroll: true, announce: true }), 'Next timeline frame');
  navigation.append(previous, rangeLabel, next);
  const strip = node('div', 'timeline-strip'); strip.setAttribute('aria-label', 'Timeline thumbnails');
  figure.append(stage, navigation, strip, caption);
  const instruction = node('p', 'timeline-instruction', 'Hover to preview. Drag the slider, tap a thumbnail, or use the arrow keys.');
  const fullImage = node('a', 'full-image-link', 'Open full-size screenshot'); fullImage.target = '_blank'; fullImage.rel = 'noopener';
  const conditions = node('details', 'capture-conditions'); conditions.append(node('summary', '', 'Camera, conditions & source'));
  const conditionsBody = node('dl'); conditions.append(conditionsBody);
  const editor = node('details', 'image-pool-editor'); editor.id = `image-pool-${project.id}`; editor.hidden = !review;
  editor.append(node('summary', '', 'Edit image pool'));
  editor.append(node('p', 'pool-help', 'Drag images to arrange them, or enter a position. Uncheck Use to leave an image out of the changelog. Remove moves it into the restorable pool below.'));
  const editorTools = node('div', 'pool-tools');
  const fileLabel = node('label', 'file-button', 'Add images');
  const fileInput = node('input'); fileInput.type = 'file'; fileInput.accept = 'image/png,image/jpeg,image/webp,image/gif,image/avif'; fileInput.multiple = true; fileInput.setAttribute('aria-label', 'Add images to pool'); fileLabel.append(fileInput);
  const exportButton = button('Export image pool', exportPool);
  const importLabel = node('label', 'file-button', 'Import image pool');
  const importInput = node('input'); importInput.type = 'file'; importInput.accept = 'application/json,.json'; importInput.setAttribute('aria-label', 'Import image pool'); importLabel.append(importInput);
  editorTools.append(fileLabel, exportButton, importLabel);
  const saved = node('p', 'pool-save-status'); saved.setAttribute('role', 'status');
  const poolCount = node('p', 'pool-count');
  const list = node('ol', 'pool-list'); list.setAttribute('aria-label', 'Editable image order');
  const removed = node('details', 'removed-images'), removedSummary = node('summary'), removedList = node('div', 'removed-list'); removed.append(removedSummary, removedList);
  editor.append(editorTools, saved, poolCount, list, removed);
  const announcement = node('p', 'sr-only'); announcement.setAttribute('role', 'status');
  root.append(toolbar, figure, instruction, fullImage, conditions, editor, announcement);
  root.dispose = () => {
    disposed = true;
    request++;
    cache.clear();
    for (const id of objectURLs.keys()) releaseUpload(id);
  };

  function persist() {
    try { savePool(pool, localStorage); saved.textContent = 'Order, use choices, removals, and current image saved in this browser.'; return true; }
    catch { saved.textContent = 'Browser storage is unavailable or full. Export the image pool before leaving to keep this session’s choices.'; return false; }
  }
  function setFileActionsBusy(busy) {
    fileInput.disabled = importInput.disabled = exportButton.disabled = busy;
  }
  function frameFor(id) {
    return sourceById.get(id) || pool.custom.find(frame => frame.id === id);
  }
  function releaseUpload(id) {
    const pending = objectURLs.get(id);
    objectURLs.delete(id);
    pending?.then(url => URL.revokeObjectURL(url), () => {});
  }
  function imageSource(frame) {
    const existing = objectURLs.get(frame.id);
    if (existing) return existing;
    const pending = readImage(frame.id).then(blob => {
      if (disposed || objectURLs.get(frame.id) !== pending) throw new DOMException('Image pool closed', 'AbortError');
      if (!blob) throw new Error('Added image is missing from browser storage');
      return URL.createObjectURL(blob);
    });
    objectURLs.set(frame.id, pending);
    pending.catch(() => { if (objectURLs.get(frame.id) === pending) objectURLs.delete(frame.id); });
    return pending;
  }
  function loadThumbnail(el, frame) {
    if (frame.id.startsWith('upload-')) imageSource(frame).then(url => { if (el.isConnected) el.src = url; }).catch(() => { el.alt = 'Added image is unavailable'; });
    else el.src = assetUrl(frame.thumbnail || frame.image);
  }
  function preload(frame, priority) {
    const source = frame.id.startsWith('upload-') ? () => imageSource(frame) : assetUrl(frame.image);
    return cache.load(frame.id, source, priority);
  }
  function addCondition(label, value) {
    if (!value) return;
    conditionsBody.append(node('dt', '', label), node('dd', '', value));
  }
  function revealThumbnail() {
    const el = strip.querySelectorAll('.frame-thumbnail')[index];
    if (!el || !root.isConnected) return;
    const bounds = el.getBoundingClientRect(), viewport = strip.getBoundingClientRect();
    if (bounds.left < viewport.left) strip.scrollLeft += bounds.left - viewport.left - 5;
    else if (bounds.right > viewport.right) strip.scrollLeft += bounds.right - viewport.right + 5;
  }
  async function show(nextIndex, { scroll = false, announce = false } = {}) {
    const validIndex = Math.max(0, Math.min(frames.length - 1, Number(nextIndex)));
    if (!frames[validIndex] || disposed) return;
    index = validIndex;
    const frame = frames[index], ticket = ++request;
    pool.selectedId = frame.id; persist();
    range.value = String(index); range.setAttribute('aria-valuetext', `${index + 1} of ${frames.length}: ${frame.label}`);
    previous.disabled = index === 0; next.disabled = index === frames.length - 1;
    count.textContent = `${index + 1} / ${frames.length}`;
    strip.querySelectorAll('.frame-thumbnail').forEach((el, i) => el.setAttribute('aria-pressed', String(i === index)));
    for (const [id, row] of rows) row.classList.toggle('is-current', id === frame.id);
    if (scroll) revealThumbnail();
    title.textContent = frame.label;
    meta.textContent = [frame.dateLabel || frame.date, frame.version, frame.commit?.slice(0, 8)].filter(Boolean).join(' · ');
    description.textContent = frame.description || 'Added to this image pool.';
    badges.replaceChildren();
    for (const label of [pool.used[frame.id] === false ? 'Not used in changelog' : null, frame.sourceKind === 'recovered' ? 'Recovered source snapshot' : null, frame.synthetic ? 'Synthetic demonstration' : null, frame.status === 'local' ? 'Local development revision' : null, frame.id.startsWith('upload-') ? 'Added image' : null].filter(Boolean)) badges.append(node('span', '', label));
    conditionsBody.replaceChildren();
    addCondition('Camera', frame.conditions?.camera); addCondition('Start', frame.conditions?.start); addCondition('Viewport', frame.conditions?.viewport);
    addCondition('Source', frame.sourceLabel || (frame.commit ? `Source commit ${frame.commit}` : frame.filename || 'Recorded working-tree snapshot'));
    addCondition('Fixture', frame.conditions?.fixture); addCondition('Comparison note', frame.comparisonNote);
    error.hidden = true; empty.hidden = true; fullImage.removeAttribute('href'); fullImage.setAttribute('aria-disabled', 'true'); loading.hidden = false; stage.setAttribute('aria-busy', 'true');
    try {
      const asset = await preload(frame, 'high');
      if (ticket !== request || !root.isConnected) return;
      image.src = asset.src; image.hidden = false; image.alt = frame.alt || `${project.title}: ${frame.label}`;
      fullImage.href = asset.src; fullImage.removeAttribute('aria-disabled');
      loading.hidden = true; stage.setAttribute('aria-busy', 'false');
      if (scroll) revealThumbnail();
      if (announce) announcement.textContent = `${frame.label}. ${frame.description || ''}`;
      onChange?.({ project: project.id, track: 'all-images', frame: frame.id });
      for (const neighbor of [frames[index - 1], frames[index + 1]]) {
        if (neighbor) preload(neighbor, 'low').catch(() => {});
      }
    } catch {
      if (ticket !== request || !root.isConnected) return;
      loading.hidden = true; error.hidden = false; image.hidden = true; stage.setAttribute('aria-busy', 'false');
    }
  }
  function refresh(preferredId = pool.selectedId, focus) {
    const ordered = poolRows(pool).filter(row => !row.removed && (!usedOnly.checked || row.used));
    frames = ordered.map(row => frameFor(row.id)).filter(Boolean);
    range.max = String(Math.max(0, frames.length - 1)); range.disabled = frames.length < 2;
    strip.replaceChildren();
    frames.forEach((frame, frameIndex) => {
      const item = node('div', 'timeline-item');
      const thumb = button('', () => show(frameIndex, { announce: true }), `${frame.label}, ${frame.dateLabel || frame.date || frame.sourceLabel || 'image'}`);
      thumb.className = 'frame-thumbnail'; thumb.dataset.imageId = frame.id;
      const thumbnail = node('img'); thumbnail.alt = ''; thumbnail.loading = 'lazy'; thumbnail.width = 160; thumbnail.height = 100; loadThumbnail(thumbnail, frame);
      thumb.append(thumbnail, node('span', '', frame.shortLabel || frame.label), node('small', '', frame.dateLabel || frame.date || (frame.id.startsWith('upload-') ? 'Added image' : 'Source snapshot')));
      thumb.addEventListener('pointerenter', event => { if (event.pointerType === 'mouse') show(frameIndex); });
      thumb.addEventListener('focus', () => show(frameIndex));
      thumb.addEventListener('keydown', event => {
        if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
        event.preventDefault();
        const target = event.key === 'Home' ? 0 : event.key === 'End' ? frames.length - 1 : Math.max(0, Math.min(frames.length - 1, frameIndex + (event.key === 'ArrowRight' ? 1 : -1)));
        strip.querySelectorAll('.frame-thumbnail')[target].focus({ preventScroll: true }); show(target, { scroll: true, announce: true });
      });
      if (review) {
        const keep = node('label', 'frame-keep'); const checkbox = node('input'); checkbox.type = 'checkbox'; checkbox.checked = pool.used[frame.id] !== false; checkbox.setAttribute('aria-label', `Use ${frame.label} in changelog`);
        checkbox.addEventListener('change', () => { pool.used[frame.id] = checkbox.checked; persist(); refresh(frame.id); });
        keep.append(checkbox, document.createTextNode('Use in changelog')); item.append(thumb, keep);
      } else item.append(thumb);
      strip.append(item);
    });
    renderPool(focus);
    const preferred = frames.findIndex(frame => frame.id === preferredId);
    if (frames.length) show(preferred >= 0 ? preferred : Math.min(Math.max(0, index), frames.length - 1), { scroll: true });
    else {
      request++; index = -1; image.hidden = true; empty.hidden = false; loading.hidden = true; error.hidden = true; stage.setAttribute('aria-busy', 'false');
      title.textContent = 'Your image pool is empty in this preview.'; description.textContent = ''; meta.textContent = ''; badges.replaceChildren(); conditionsBody.replaceChildren();
      previous.disabled = true; next.disabled = true; count.textContent = '0 / 0'; fullImage.removeAttribute('href'); fullImage.setAttribute('aria-disabled', 'true');
    }
  }
  function renderPool(focus) {
    if (!review) return;
    rows.clear(); list.replaceChildren(); removedList.replaceChildren();
    const allRows = poolRows(pool), active = allRows.filter(row => !row.removed);
    poolCount.textContent = `${active.filter(row => row.used).length} used / ${active.length} images in the pool.`;
    for (const entry of active) {
      const frame = frameFor(entry.id); if (!frame) continue;
      const row = node('li', 'pool-row'); row.dataset.imageId = frame.id; rows.set(frame.id, row);
      const handle = button('Drag', () => {}, `Drag ${frame.label} to reorder`); handle.className = 'pool-drag'; handle.draggable = true;
      handle.addEventListener('dragstart', event => { dragging = frame.id; event.dataTransfer.setData('text/plain', frame.id); event.dataTransfer.effectAllowed = 'move'; });
      handle.addEventListener('dragend', () => { dragging = null; list.querySelectorAll('.is-drop-target').forEach(el => el.classList.remove('is-drop-target')); });
      row.addEventListener('dragover', event => { if (!dragging) return; event.preventDefault(); event.dataTransfer.dropEffect = 'move'; row.classList.add('is-drop-target'); });
      row.addEventListener('dragleave', () => row.classList.remove('is-drop-target'));
      row.addEventListener('drop', event => { if (!dragging) return; event.preventDefault(); const id = dragging; dragging = null; pool = moveImage(pool, id, entry.poolIndex); persist(); refresh(id, { id, control: 'earlier' }); });
      const thumbnail = node('img'); thumbnail.alt = ''; thumbnail.width = 144; thumbnail.height = 90; thumbnail.loading = 'lazy'; loadThumbnail(thumbnail, frame);
      const choose = button(frame.label, () => { usedOnly.checked = false; refresh(frame.id); stage.scrollIntoView({ block: 'center' }); }); choose.className = 'pool-image-name';
      const info = node('div', 'pool-image-info'); info.append(choose, node('span', '', [frame.version, frame.dateLabel || frame.date].filter(Boolean).join(' · ') || frame.filename || 'Source image'));
      const use = node('label', 'pool-use'); const check = node('input'); check.type = 'checkbox'; check.checked = entry.used; check.setAttribute('aria-label', `Use ${frame.label}`);
      check.addEventListener('change', () => { pool.used[frame.id] = check.checked; persist(); refresh(frame.id, { id: frame.id, control: 'use' }); }); check.dataset.control = 'use'; use.append(check, document.createTextNode('Use'));
      const positionLabel = node('label', 'pool-position', 'Position'); const position = node('input'); position.type = 'number'; position.min = '1'; position.max = String(active.length); position.step = '1'; position.value = String(entry.poolIndex + 1); position.setAttribute('aria-label', `Position for ${frame.label}`); position.dataset.control = 'position';
      const applyPosition = () => { if (!position.value || !position.checkValidity()) { position.reportValidity(); return; } pool = moveImage(pool, frame.id, Number(position.value) - 1); persist(); refresh(frame.id, { id: frame.id, control: 'position' }); };
      position.addEventListener('keydown', event => { if (event.key === 'Enter') { event.preventDefault(); applyPosition(); } });
      positionLabel.append(position, button('Move', applyPosition, `Move ${frame.label} to position`));
      const controls = node('div', 'pool-row-actions');
      for (const [text, delta, name] of [['Earlier', -1, 'earlier'], ['Later', 1, 'later']]) {
        const move = button(text, () => { pool = moveImage(pool, frame.id, entry.poolIndex + delta); persist(); refresh(frame.id, { id: frame.id, control: name }); }, `Move ${frame.label} ${name}`);
        move.disabled = entry.poolIndex + delta < 0 || entry.poolIndex + delta >= active.length; move.dataset.control = name; controls.append(move);
      }
      controls.append(button('Remove', () => { pool.removed.push(frame.id); persist(); refresh(); }, `Remove ${frame.label} from pool`));
      row.append(handle, thumbnail, info, use, positionLabel, controls); list.append(row);
    }
    for (const entry of allRows.filter(row => row.removed)) {
      const frame = frameFor(entry.id); if (!frame) continue;
      const row = node('div', 'removed-row'); row.append(node('span', '', frame.label), button('Restore', () => { pool.removed = pool.removed.filter(id => id !== frame.id); persist(); refresh(frame.id); }, `Restore ${frame.label}`)); removedList.append(row);
    }
    removedSummary.textContent = `Removed images (${pool.removed.length})`; removed.hidden = pool.removed.length === 0;
    if (focus) rows.get(focus.id)?.querySelector(`[data-control="${focus.control}"]`)?.focus({ preventScroll: true });
  }
  async function exportPool() {
    setFileActionsBusy(true);
    try {
      const exported = structuredClone(pool);
      const images = poolRows(pool).map(row => ({ ...row, label: frameFor(row.id)?.label, image: frameFor(row.id)?.image, sourceFilename: frameFor(row.id)?.filename, commit: frameFor(row.id)?.commit }));
      const uploads = [];
      for (const frame of exported.custom) { const blob = await readImage(frame.id); if (!blob) throw new Error(`Added image “${frame.label}” is missing. Restore its file before exporting.`); uploads.push({ id: frame.id, dataURL: await imageDataURL(blob) }); }
      const payload = { schemaVersion: 2, project: project.id, exportedAt: new Date().toISOString(), pool: exported, images, uploads };
      const url = URL.createObjectURL(new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' }));
      const link = node('a'); link.href = url; link.download = `portfolio-${project.id}-image-pool.json`; link.click(); setTimeout(() => URL.revokeObjectURL(url), 1000);
      saved.textContent = 'Exported the order, use choices, and added image files. This file can build the changelog timeline.';
    } catch (failure) { saved.textContent = `Export failed: ${failure.message}`; }
    finally { setFileActionsBusy(false); }
  }
  fileInput.addEventListener('change', async () => {
    setFileActionsBusy(true); const failures = []; let added = 0;
    for (const file of fileInput.files) {
      try {
        if (!rasterType.test(file.type)) throw new Error(`${file.name}: use PNG, JPEG, WebP, GIF, or AVIF.`);
        const bitmap = await createImageBitmap(file); const dimensions = { width: bitmap.width, height: bitmap.height }; bitmap.close();
        const id = `upload-${crypto.randomUUID()}`;
        await storeImage(id, file);
        pool.custom.push({ id, label: file.name.replace(/\.[^.]+$/, ''), filename: file.name, sourceKind: 'added', sourceLabel: 'Image added to the local pool', description: 'Added image. Choose its position and whether to use it in the changelog.', ...dimensions });
        pool.order.push(id); pool.used[id] = true; pool.selectedId = id; added++;
      } catch (failure) { failures.push(failure.message); }
    }
    usedOnly.checked = false; const stored = persist(); if (!disposed) refresh(); fileInput.value = ''; setFileActionsBusy(false);
    if (failures.length) saved.textContent = `Added ${added} images. ${failures.join(' ')}`;
    else if (stored) saved.textContent = `Added ${added} images. Image files and pool choices are saved in this browser.`;
  });
  importInput.addEventListener('change', async () => {
    setFileActionsBusy(true);
    try {
      const data = JSON.parse(await importInput.files[0].text());
      if (data.schemaVersion !== 2 || data.project !== project.id || !data.pool || data.pool.projectId !== project.id) throw new Error('Choose an image-pool export for this project.');
      const imported = normalizePool(project.id, [...sourceById.keys()], data.pool);
      const uploadsById = new Map((data.uploads || []).map(upload => [upload.id, upload]));
      const images = [];
      for (const frame of imported.custom) {
        const upload = uploadsById.get(frame.id);
        if (!upload || !/^data:image\/(png|jpeg|webp|gif|avif);base64,/.test(upload.dataURL)) throw new Error('The export is missing an added image file.');
        const response = await fetch(upload.dataURL);
        const blob = await response.blob();
        const bitmap = await createImageBitmap(blob);
        bitmap.close();
        images.push([frame.id, blob]);
      }
      await storeImages(images);
      for (const [id] of images) {
        cache.discard(id);
        releaseUpload(id);
      }
      pool = imported;
      persist();
      if (!disposed) refresh();
    } catch (failure) { saved.textContent = `Import failed: ${failure.message}`; }
    finally { importInput.value = ''; setFileActionsBusy(false); }
  });
  usedOnly.addEventListener('change', () => refresh());
  editLink.addEventListener('click', () => { editor.open = true; });
  range.addEventListener('input', () => show(range.value, { scroll: true }));
  refresh(initialShot || pool.selectedId);
  return root;
}

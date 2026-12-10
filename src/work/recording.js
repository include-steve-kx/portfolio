const base = import.meta.env.BASE_URL;

export function createRecording(project, preview, description = preview.caption) {
  const figure = document.createElement('figure');
  figure.className = 'story-recording';
  const video = document.createElement('video');
  video.src = `${base}${preview.video}`;
  video.poster = `${base}${preview.image}`;
  video.width = preview.width;
  video.height = preview.height;
  video.controls = true;
  video.loop = true;
  video.muted = true;
  video.playsInline = true;
  video.preload = 'metadata';
  video.setAttribute('aria-label', `${project.title}: 10-second screen recording`);
  const download = document.createElement('a');
  download.href = video.src;
  download.textContent = `Open the ${project.title} recording`;
  video.append(download);
  const caption = document.createElement('figcaption');
  caption.textContent = description;
  const fallback = document.createElement('a');
  fallback.className = 'recording-fallback';
  fallback.href = video.src;
  fallback.textContent = 'Open recording';
  video.addEventListener('error', () => { fallback.hidden = false; });
  fallback.hidden = true;
  figure.append(video, caption, fallback);
  const observer = new IntersectionObserver(([entry]) => { if (!entry.isIntersecting) video.pause(); });
  observer.observe(figure);
  document.addEventListener('visibilitychange', () => { if (document.hidden) video.pause(); });
  return figure;
}

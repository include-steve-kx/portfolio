import { element } from '../site/element.js';
import { returnArrow } from '../site/project-navigation.js';
import { configureProjectVideo } from '../site/project-video.js';

function enlargeImage(src) {
  const overlay = element('div', 'temp-container-popup');
  const close = element('div', 'temp-back-button portfolio-outline');
  const image = element('img', 'temp-img-popup');
  close.innerHTML = returnArrow;
  image.src = src;
  image.addEventListener('pointerup', event => event.stopPropagation());
  overlay.addEventListener('pointerup', () => overlay.remove());
  overlay.addEventListener('wheel', event => event.stopPropagation());
  overlay.append(close, image);
  document.body.append(overlay);
}

export function enhanceArticle(main) {
  for (const video of main.querySelectorAll('video')) {
    const fallback = video.closest('.story-recording')?.querySelector('.recording-fallback');
    if (fallback) {
      fallback.hidden = !video.error;
      video.addEventListener('error', () => { fallback.hidden = false; });
    }
    configureProjectVideo(video, video.src);
  }

  if (main.id === 'temp-container') {
    main.addEventListener('pointerup', event => {
      const image = event.target.closest('img.temp-img');
      if (image) enlargeImage(image.src);
    });
  }
}

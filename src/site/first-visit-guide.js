import { element } from './element.js';
import './styles/first-visit-guide.css';

export function showFirstVisitGuide({ page, title, controls, focusAfter, onDismiss }) {
  const key = `portfolio:guide:${page}`;
  const replay = new URLSearchParams(location.search).get('guide') === '1';
  let storage;
  try {
    storage = window.localStorage;
    if (!replay && storage.getItem(key) === 'dismissed') return false;
  } catch {
    // The guide remains dismissible when browser storage is unavailable.
  }

  const dialog = element('dialog', 'first-visit-guide');
  if (typeof dialog.showModal !== 'function') return false;
  dialog.autofocus = true;
  const heading = element('h2', '', title);
  heading.id = 'first-visit-guide-title';
  const instructions = element('dl', 'first-visit-guide-instructions');
  instructions.id = 'first-visit-guide-instructions';
  for (const [input, result] of controls) {
    const row = element('div');
    const outcome = element('dd');
    const divider = element('span', 'first-visit-guide-divider', '—');
    divider.setAttribute('aria-hidden', 'true');
    outcome.append(divider, element('span', '', result));
    row.append(element('dt', '', input), outcome);
    instructions.append(row);
  }
  dialog.setAttribute('aria-labelledby', heading.id);
  dialog.setAttribute('aria-describedby', instructions.id);

  const actions = element('form', 'first-visit-guide-actions');
  actions.method = 'dialog';
  const dismiss = element('button', 'portfolio-button portfolio-button-secondary', 'Got it');
  dismiss.type = 'submit';
  actions.append(dismiss);
  dialog.append(heading, instructions, actions);

  // The scenes also listen for gestures on the document and window.
  const stopSceneInput = event => event.stopPropagation();
  for (const type of ['keydown', 'wheel', 'pointermove']) {
    dialog.addEventListener(type, stopSceneInput);
  }
  dialog.addEventListener('close', () => {
    try {
      storage?.setItem(key, 'dismissed');
    } catch {
      // Closing the guide does not depend on saving the preference.
    }
    dialog.remove();
    if (document.activeElement === document.body) focusAfter?.focus({ preventScroll: true });
    onDismiss?.();
  }, { once: true });

  document.body.append(dialog);
  dialog.showModal();
  return true;
}

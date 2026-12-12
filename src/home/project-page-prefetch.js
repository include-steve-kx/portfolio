export function createProjectPagePrefetcher() {
  const hints = new Map();
  const supportsRules = HTMLScriptElement.supports?.('speculationrules');
  let timer;

  function update(getUrls) {
    const connection = navigator.connection;
    const canPrefetch = !document.hidden && !connection?.saveData && !connection?.effectiveType?.endsWith('2g');
    const urls = new Set(canPrefetch ? getUrls().filter(url => new URL(url).origin === location.origin) : []);

    for (const [url, hint] of hints) {
      if (urls.has(url)) continue;
      hint.remove();
      hints.delete(url);
    }
    for (const url of urls) {
      if (hints.has(url)) continue;
      let hint;
      if (supportsRules) {
        hint = document.createElement('script');
        hint.type = 'speculationrules';
        hint.textContent = JSON.stringify({ prefetch: [{ urls: [url], eagerness: 'immediate' }] });
      } else {
        hint = document.createElement('link');
        hint.rel = 'prefetch';
        hint.href = url;
      }
      hints.set(url, hint);
      document.head.append(hint);
    }
  }

  return getUrls => {
    // Wait for the centered selection to settle before speculating on navigation.
    clearTimeout(timer);
    timer = setTimeout(() => update(getUrls), 320);
  };
}

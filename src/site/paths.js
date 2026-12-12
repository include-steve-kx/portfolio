export const basePath = import.meta.env?.BASE_URL ?? '/';

export const assetUrl = path => /^(https?:|blob:|data:|\/)/.test(path) ? path : basePath + path;

export function siteBase() {
  return new URL(basePath, location.href);
}

export function pagePath(path) {
  return path.replace(/(^|\/)index\.html$/, '$1').replace(/\/$/, '');
}

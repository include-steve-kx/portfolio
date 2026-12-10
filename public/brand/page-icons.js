export const pageIcons = [
  { file: 'kx-32.png?v=2', rel: 'icon', type: 'image/png', sizes: '32x32' },
  { file: 'kx.svg?v=2', rel: 'icon', type: 'image/svg+xml', sizes: 'any' },
  { file: 'kx-touch.png?v=2', rel: 'apple-touch-icon', sizes: '180x180' },
];

export function addPageIcons() {
  for (const { file, ...attrs } of pageIcons) {
    const icon = document.createElement('link');
    for (const [name, value] of Object.entries(attrs)) icon.setAttribute(name, value);
    icon.href = new URL(file, import.meta.url).href;
    document.head.append(icon);
  }
}

import { readFile, access, stat } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';
import { allProjects, detailRoutes, hiddenProjects } from '../src/data/projects.js';
import { assetPaths, httpsOrigin, isScript, portraitArchive } from './portfolio-build.mjs';
import { describeVideos, isVideoFile, mediaRedirects } from './r2-videos.mjs';
import { escapeHtml } from './project-article.mjs';

const cloudflare = process.argv.includes('--cloudflare');
const base = cloudflare ? '/' : '/portfolio/';
const publicDir = new URL('../public/', import.meta.url);
const buildDir = new URL(cloudflare ? '../dist-cloudflare/' : '../dist/', import.meta.url);
const read = url => readFile(url, 'utf8');
const sha256 = bytes => createHash('sha256').update(bytes).digest('hex');
const publicFiles = await assetPaths(fileURLToPath(publicDir));
const relocated = new Set(cloudflare ? [portraitArchive] : []);
const mediaOrigin = cloudflare ? httpsOrigin('PORTFOLIO_MEDIA_ORIGIN') : '';
const isPageCode = path => isScript(path) || /\.(css|html)$/i.test(path);
assert.deepEqual(publicFiles.filter(isPageCode), [], 'Website code belongs in the Vite source tree');

if (mediaOrigin) {
  const videos = publicFiles.filter(isVideoFile);
  const objects = await describeVideos(fileURLToPath(publicDir), videos);
  assert.equal(await read(new URL('_redirects', buildDir)), mediaRedirects(objects, mediaOrigin));
  for (const video of videos) relocated.add(video);
}

const { files, originalArticles, aboutBodySha256 } =
  JSON.parse(await read(new URL('../docs/content-manifest.json', import.meta.url)));
for (const file of files) {
  const bytes = await readFile(new URL(`../${file.path}`, import.meta.url));
  assert.equal(sha256(bytes), file.sha256, `${file.path} was changed`);
  const publicPath = file.path.replace(/^public\//, '');
  if (!relocated.has(publicPath)) {
    assert.equal(sha256(await readFile(new URL(publicPath, buildDir))), file.sha256, `${file.path} differs from the built copy`);
  }
}
for (const file of relocated) {
  await assert.rejects(access(new URL(file, buildDir)), { code: 'ENOENT' }, `${file} should stay outside the Cloudflare site bundle`);
}

const about = await read(new URL('../about/index.html', import.meta.url));
assert.equal(sha256(about.slice(about.indexOf('<body>')).trimEnd()), aboutBodySha256, 'About content changed');

const builtFiles = await assetPaths(fileURLToPath(buildDir));
if (cloudflare) assert.ok(builtFiles.length <= 20_000, 'Cloudflare Workers Free supports up to 20,000 static files');
const entries = new Map();
for (const file of builtFiles) {
  const url = new URL(file, buildDir);
  if (cloudflare) assert.ok((await stat(url)).size <= 25 * 1024 ** 2, `${file}: exceeds Cloudflare's 25 MiB limit`);
  assert.ok(!/\.map$/i.test(file), `${file}: public source map`);
  if (!isPageCode(file)) continue;
  const code = await read(url);
  assert.doesNotMatch(code, /[#@]\s*sourceMappingURL\s*=/, `${file}: source map reference`);
  if (isScript(file) || file.endsWith('.css')) {
    assert.match(file, /^assets\/.+-[\w-]{8,}\.(?:[cm]?js|css)$/, `${file}: expected hashed Vite output`);
  } else {
    const scripts = [...code.matchAll(/<script\b[^>]*\bsrc="([^"]+)"/g)].map(match => match[1]);
    assert.equal(scripts.length, 1, `${file}: expected one bundled page entry`);
    assert.ok(scripts[0].startsWith(base + 'assets/'), `${file}: wrong entry path`);
    await access(new URL(scripts[0].slice(base.length), buildDir));
    entries.set(file, scripts[0]);
  }
}
assert.ok(builtFiles.some(file => /^assets\/worker-[\w-]+\.js$/.test(file)), 'About worker is missing');
const detailTemplate = await read(new URL('work/index.html', buildDir));
const galleryPage = await read(new URL('index.html', buildDir));
for (const [page, html] of [['gallery', galleryPage], ['detail', detailTemplate]]) {
  assert.match(html, /<style>\s*@view-transition\s*\{\s*navigation:\s*auto\b/, `${page}: opt in to the transition in the initial HTML`);
}
const detailStylesheets = [...detailTemplate.matchAll(/<link rel="stylesheet"[^>]*href="([^"]+)"/g)];
const firstPaintStyles = await Promise.all(detailStylesheets.map(([, href]) => read(new URL(href.slice(base.length), buildDir))));
assert.match(firstPaintStyles.join('\n'), /color-scheme:\s*dark\b/, 'Detail pages need their dark theme before the article loads');
assert.match(firstPaintStyles.join('\n'), /\.skip-link\s*\{/, 'Detail pages need skip-link styles before the article loads');
assert.match(firstPaintStyles.join('\n'), /\.story-recording video\b/, 'Study recording styles must be available at first paint');
assert.match(firstPaintStyles.join('\n'), /\.temp-video-full\b/, 'Original recording styles must be available at first paint');
for (const [route, project] of detailRoutes) {
  const path = `${route}/index.html`;
  assert.equal(entries.get(path), entries.get('work/index.html'), `${path}: different project detail entry`);
  const html = await read(new URL(path, buildDir));
  assert.match(html, /<h1\b[^>]*>[^<]+<\/h1>/, `${path}: the project title should appear before JavaScript loads`);
  const hidden = hiddenProjects.has(project.id);
  assert.equal(html.includes('<meta name="robots" content="noindex">'), hidden, path);
  const article = JSON.parse(await read(new URL(`../src/data/articles/${project.id}.json`, import.meta.url)));
  if (hidden) {
    assert.doesNotMatch(html, /id="project-preview"/, `${path}: a hidden project should not load its media`);
  } else {
    const preview = article.blocks.find(block => block.type === 'video');
    const folder = article.layout === 'original' ? `${project.id}/` : '';
    const previewPath = escapeHtml(new URL(base + folder + preview.src, 'https://site.test').pathname);
    const opening = article.blocks.find(block => block.type === 'opening' || block.type === 'quote');
    assert.match(html, /<dl class="project-metadata">/, `${path}: metadata must be in the initial HTML`);
    assert.match(html, /<link rel="expect" href="#project-preview" blocking="render">/, `${path}: the transition should wait for the preview markup`);
    assert.ok(html.includes('id="project-preview"') && html.includes(`src="${previewPath}"`), `${path}: preview missing from initial HTML`);
    assert.ok(html.includes(opening.html ?? escapeHtml(opening.text)), `${path}: opening copy missing from initial HTML`);
  }
  if (article.layout !== 'original') {
    assert.equal(article.layout, 'study', `${path}: unknown layout`);
    assert.ok(!originalArticles[project.id], `${path}: original project layout changed`);
    continue;
  }
  assert.ok(originalArticles[project.id], `${path}: original content baseline missing`);
  const { title, blocks } = article;
  assert.ok(article.metadata.every(field => field.html), `${path}: original metadata formatting changed`);
  const metadata = article.metadata.map(({ term, value }) => `${term}<br>${value}`);
  assert.equal(sha256(JSON.stringify({ title, metadata, blocks })), originalArticles[project.id], `${path}: original content changed`);
}
for (const project of allProjects) {
  await access(new URL(project.image || `lab-previews/${project.id}.jpg`, buildDir));
}

console.log(`${files.length} original assets, ${Object.keys(originalArticles).length} original articles, and the About content match their baselines.`);
console.log(`Verified ${entries.size} Vite-built pages, ${detailRoutes.size} detail routes sharing one entry, and ${allProjects.length} project previews. No public source maps.`);

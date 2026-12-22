import { defineConfig } from 'vite';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { pageIcons } from './src/site/page-icons.js';
import { pagePath } from './src/site/paths.js';
import { returnArrow } from './src/site/project-navigation.js';
import { detailRoutes, projects, hiddenProjects } from './src/data/projects.js';
import { cloudflareAssets, httpsOrigin } from './scripts/portfolio-build.mjs';
import { escapeHtml, renderProjectArticle } from './scripts/project-article.mjs';

const githubPagesUrl = 'https://include-steve-kx.github.io/portfolio/';

function portfolioHead(cloudflare, siteOrigin) {
    const revision = cloudflare ? process.env.WORKERS_CI_COMMIT_SHA : undefined;
    let base;
    return {
        name: 'portfolio-head',
        configResolved(config) {
            base = config.base;
        },
        transformIndexHtml(html) {
            if (cloudflare) {
                // Leave the social URL unset on local previews that do not have a public domain yet.
                if (siteOrigin) html = html.replaceAll(githubPagesUrl, new URL(base, siteOrigin).href);
                else html = html.replace(/^ +<meta (?:property|name)="(?:og:url|og:image[^" ]*|twitter:image)"[^>]*>\n/gm, '');
            }
            const tags = pageIcons.map(({ file, ...attrs }) => ({ tag: 'link', attrs: { ...attrs, href: base + 'brand/' + file } }));
            if (revision && /^[0-9a-f]{40}$/i.test(revision)) {
                tags.push({ tag: 'meta', attrs: { name: 'portfolio-revision', content: revision } });
            }
            return { html, tags };
        },
    };
}

const staticProjectLinks = {
    name: 'portfolio-project-links',
    transformIndexHtml(html) {
        if (!html.includes('<!-- portfolio-fallback-links -->')) return;
        const links = projects.map(project => {
            const url = /^https?:/.test(project.href) ? project.href : './' + project.href;
            return '<li><a href="' + escapeHtml(url) + '">' + escapeHtml(project.title) + '</a></li>';
        });
        return html.replace('<!-- portfolio-fallback-links -->', '<ul>' + links.join('') + '</ul>');
    },
};

const projectTemplate = 'work/index.html';

function projectBody(template, base, content, id) {
    const back = id ? `${base}#${new URLSearchParams({ project: id })}` : base;
    return template
        .replace('<!-- case-study-back -->', () => `<a class="project-back-link portfolio-outline" href="${back}" title="Back to project" aria-label="Back to project">${returnArrow}</a>`)
        .replace('<!-- case-study-content -->', () => content);
}

function unavailableProject(base, message) {
    return `<section class="not-found"><p>${message}</p><a href="${base}lab/?view=grid">Browse the projects</a></section>`;
}

async function renderProjectPage(template, project, base) {
    const article = JSON.parse(await readFile(new URL(`./src/data/articles/${project.id}.json`, import.meta.url), 'utf8'));
    const visible = !hiddenProjects.has(project.id);
    const original = article.layout === 'original';
    const description = escapeHtml(visible ? project.description : 'This project is being prepared.');
    const documentTitle = escapeHtml(visible ? article.documentTitle : 'Project in preparation — Steve');
    const articlePage = visible ? renderProjectArticle(article, project, base) : {
        content: '<header class="story-intro"><h1>Project in preparation</h1></header>' + unavailableProject(base, description),
    };
    const preview = [
        articlePage.hasPreview ? '<link rel="expect" href="#project-preview" blocking="render">' : '',
        articlePage.poster ? `<link rel="preload" as="image" href="${articlePage.poster}" fetchpriority="high">` : '',
    ].filter(Boolean).join('\n  ');
    const page = projectBody(template, base, articlePage.content, visible ? project.id : undefined)
        .replace('<title>Projects — Steve</title>', () => `<title>${documentTitle}</title>`)
        .replace(/<meta name="description" content="[^"]*">/, () => `<meta name="description" content="${description}">`)
        .replace('<!-- case-study-indexing -->', visible ? '' : '<meta name="robots" content="noindex">')
        .replace('<!-- case-study-preview -->', () => preview);

    if (!original) return page;
    return page
        .replace('<html lang="en">', '<html lang="en" data-project-layout="original">')
        .replace('id="story" class="story-page"', 'id="temp-container" class="has-project-back"')
        .replace('href="#story"', 'href="#temp-container"')
        .replace('<meta name="viewport" content="width=device-width, initial-scale=1">', [
            '<meta name="viewport" content="width=device-width, initial-scale=1, minimum-scale=1, maximum-scale=1, user-scalable=no">',
            '<meta name="apple-mobile-web-app-capable" content="yes">',
            '<meta name="mobile-web-app-capable" content="yes">',
            '<meta name="apple-mobile-web-app-status-bar-style" content="black-translucent">',
        ].join('\n  '));
}

function projectPages(base) {
    function routeFor(url) {
        const { pathname } = new URL(url, 'http://vite.local');
        if (pathname.startsWith(base)) return detailRoutes.get(pagePath(pathname.slice(base.length)));
    }

    const indexPage = template => projectBody(template, base, unavailableProject(base, 'This project page could not be found.'));
    return {
        name: 'portfolio-project-pages',
        configureServer(server) {
            server.middlewares.use((req, _res, next) => {
                if ((req.method === 'GET' || req.method === 'HEAD') && routeFor(req.url)) {
                    const { search } = new URL(req.url, 'http://vite.local');
                    req.url = `${base}${projectTemplate}${search}`;
                }
                next();
            });
        },
        transformIndexHtml(html, { originalUrl, server }) {
            if (!server || !html.includes('<!-- case-study-content -->')) return;
            const route = originalUrl && routeFor(originalUrl);
            return route ? renderProjectPage(html, route, base) : indexPage(html);
        },
        generateBundle: {
            order: 'post',
            async handler(_options, bundle) {
                const template = bundle[projectTemplate]?.source;
                if (typeof template !== 'string') throw new Error('Missing project HTML template.');
                await Promise.all([...detailRoutes].map(async ([path, project]) => {
                    const source = await renderProjectPage(template, project, base);
                    this.emitFile({ type: 'asset', fileName: `${path}/index.html`, source });
                }));
                bundle[projectTemplate].source = indexPage(template);
            },
        },
    };
}

export default defineConfig(({ mode }) => {
    const cloudflare = mode === 'cloudflare';
    const base = cloudflare ? '/' : '/portfolio/';
    const mediaOrigin = cloudflare ? httpsOrigin('PORTFOLIO_MEDIA_ORIGIN') : '';
    const siteOrigin = cloudflare ? httpsOrigin('PORTFOLIO_SITE_ORIGIN') : '';
    if (mediaOrigin && mediaOrigin === siteOrigin) {
        throw new Error('Use a different hostname for R2 media so video redirects do not point back to the site.');
    }

    return {
        base,
        appType: 'mpa',
        plugins: [portfolioHead(cloudflare, siteOrigin), staticProjectLinks, projectPages(base), ...(cloudflare ? [cloudflareAssets(mediaOrigin)] : [])],
        worker: { format: 'es' },
        server: { watch: { ignored: ['**/.capture-work/**'] } },
        build: {
            outDir: cloudflare ? 'dist-cloudflare' : 'dist',
            minify: 'oxc',
            sourcemap: false,
            rolldownOptions: {
                input: {
                    main: fileURLToPath(new URL('./index.html', import.meta.url)),
                    about: fileURLToPath(new URL('./about/index.html', import.meta.url)),
                    lab: fileURLToPath(new URL('./lab/index.html', import.meta.url)),
                    work: fileURLToPath(new URL('./work/index.html', import.meta.url)),
                    evolution: fileURLToPath(new URL('./evolution/index.html', import.meta.url)),
                },
            },
        },
    };
});

import { defineConfig } from 'vite';
import { fileURLToPath } from 'node:url';
import { pageIcons } from './public/brand/page-icons.js';
import { recentProjects } from './src/data/new-projects.js';
import { projects } from './src/data/projects.js';

const base = '/portfolio/';
const htmlEscape = text => text.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('"', '&quot;');

const portfolioIcons = {
    name: 'portfolio-icons',
    transformIndexHtml() {
        return pageIcons.map(({ file, ...attrs }) => ({ tag: 'link', attrs: { ...attrs, href: base + 'brand/' + file } }));
    },
};

const staticProjectLinks = {
    name: 'portfolio-project-links',
    transformIndexHtml(html) {
        if (!html.includes('<!-- portfolio-fallback-links -->')) return;
        const links = projects.map(project => {
            const url = /^https?:/.test(project.href) ? project.href : './' + project.href;
            return '<li><a href="' + htmlEscape(url) + '">' + htmlEscape(project.title) + '</a></li>';
        });
        return html.replace('<!-- portfolio-fallback-links -->', '<ul>' + links.join('') + '</ul>');
    },
};

const caseStudyPages = {
    name: 'portfolio-case-study-pages',
    configureServer(server) {
        const folder = server.config.base + 'work/';
        server.middlewares.use((req, _res, next) => {
            const url = new URL(req.url, 'http://vite.local');
            if (url.pathname.startsWith(folder)) {
                const id = url.pathname.slice(folder.length).replace(/\/(?:index\.html)?$/, '');
                if (recentProjects.some(project => project.id === id)) req.url = folder + 'index.html' + url.search;
            }
            next();
        });
    },
    generateBundle: {
        order: 'post',
        handler(_options, bundle) {
            const template = bundle['work/index.html']?.source;
            if (typeof template !== 'string') throw new Error('Missing case study HTML template.');
            for (const project of recentProjects) {
                const visible = projects.some(item => item.id === project.id);
                const title = htmlEscape(visible ? project.title : 'Project in preparation');
                const description = htmlEscape(visible ? project.description : 'This project is being prepared.');
                const content = `<h1>${title}</h1><p>${description}</p>`;
                const page = template
                    .replace('<title>Projects — Steve</title>', `<title>${title} — Steve</title>`)
                    .replace(/<meta name="description" content="[^"]*">/, `<meta name="description" content="${description}">`)
                    .replace('<!-- case-study-indexing -->', visible ? '' : '<meta name="robots" content="noindex">')
                    .replace('<!-- case-study-fallback -->', content);
                this.emitFile({ type: 'asset', fileName: `work/${project.id}/index.html`, source: page });
            }
        },
    },
};

export default defineConfig({
    base,
    plugins: [portfolioIcons, staticProjectLinks, caseStudyPages],
    server: { watch: { ignored: ['**/.capture-work/**'] } },
    build: {
        outDir: 'dist',
        rolldownOptions: {
            input: {
                main: fileURLToPath(new URL('./index.html', import.meta.url)),
                lab: fileURLToPath(new URL('./lab/index.html', import.meta.url)),
                work: fileURLToPath(new URL('./work/index.html', import.meta.url)),
                evolution: fileURLToPath(new URL('./evolution/index.html', import.meta.url)),
            },
        },
    },
});

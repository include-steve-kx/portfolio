import { defineConfig } from 'vite';
import { fileURLToPath } from 'node:url';
import { projects } from './src/data/projects.js';

const htmlEscape = text => text.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('"', '&quot;');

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

export default defineConfig({
    base: '/portfolio/', // Set this to your GitHub repo name
    plugins: [staticProjectLinks],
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

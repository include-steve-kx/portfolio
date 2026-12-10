import { defineConfig } from 'vite';
import { fileURLToPath } from 'node:url';

export default defineConfig({
    base: '/portfolio/',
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

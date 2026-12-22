import { copyFile, readdir, rm, stat } from 'node:fs/promises';
import { join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

export const portraitArchive = 'models/me.ply';
const aerialDemo = 'work-media/lookout-aerial/aerial-view-demo.mp4';
const aerialDemoFallback = fileURLToPath(new URL('../src/cloudflare/media/aerial-view-demo.mp4', import.meta.url));
export const isVideoFile = path => /\.(mp4|mov|m4v|webm|ogv)$/i.test(path);
export const isScript = path => /\.[cm]?js$/i.test(path);

export function httpsOrigin(variable) {
    const value = process.env[variable];
    if (!value) return '';
    const url = URL.canParse(value) ? new URL(value) : null;
    if (!url || url.protocol !== 'https:' || url.href !== `${url.origin}/`) {
        throw new Error(`${variable} must be an HTTPS origin without a path, query, or fragment.`);
    }
    return url.origin;
}

export async function assetPaths(directory) {
    const entries = await readdir(directory, { recursive: true, withFileTypes: true });
    return entries.filter(entry => entry.isFile())
        .map(entry => relative(directory, join(entry.parentPath, entry.name)).split(sep).join('/'))
        .sort();
}

const objectPath = file => '/' + file.split('/').map(encodeURIComponent).join('/');

export function mediaRedirects(files, origin) {
    return files.map(file => {
        const path = objectPath(file);
        return `${path} ${origin}${path} 307\n`;
    }).join('');
}

export function cloudflareAssets(mediaOrigin) {
    let publicDir;
    let videos = [];

    return {
        name: 'portfolio-cloudflare-assets',
        apply: 'build',
        configResolved(config) {
            publicDir = config.publicDir;
        },
        async generateBundle() {
            this.emitFile({
                type: 'asset', fileName: '_headers',
                source: '/assets/*\n  Cache-Control: public, max-age=31536000, immutable\n',
            });
            const files = (await assetPaths(publicDir)).filter(isVideoFile);
            if (mediaOrigin) {
                videos = files;
                this.emitFile({ type: 'asset', fileName: '_redirects', source: mediaRedirects(videos, mediaOrigin) });
            }
            const sizes = mediaOrigin ? [] : await Promise.all(files.map(async file => [
                objectPath(file), (await stat(file === aerialDemo ? aerialDemoFallback : join(publicDir, file))).size,
            ]));
            this.emitFile({ type: 'asset', fileName: '.video-sizes.json', source: JSON.stringify(Object.fromEntries(sizes)) });
            this.emitFile({ type: 'asset', fileName: '.assetsignore', source: '.video-sizes.json\n' });
        },
        async writeBundle({ dir }) {
            // Only remove generated copies. The original files remain available for local builds and R2 uploads.
            await Promise.all([portraitArchive, ...videos].map(file => rm(join(dir, file), { force: true })));
            if (!mediaOrigin) await copyFile(aerialDemoFallback, join(dir, aerialDemo));
        },
    };
}

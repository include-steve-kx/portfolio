import { createReadStream } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { extname, join } from 'node:path';
import existingVideos from './r2-existing-videos.json' with { type: 'json' };

const videoTypes = new Map([
    ['.mp4', 'video/mp4'],
    ['.m4v', 'video/mp4'],
    ['.mov', 'video/quicktime'],
    ['.webm', 'video/webm'],
    ['.ogv', 'video/ogg'],
]);

export const isVideoFile = file => videoTypes.has(extname(file).toLowerCase());
export const encodedObjectKey = key => key.split('/').map(encodeURIComponent).join('/');

export async function describeVideos(directory, files) {
    const videos = [];
    for (const file of files) {
        const source = join(directory, file);
        const sha256 = createHash('sha256');
        const etag = createHash('md5');
        let size = 0;
        for await (const chunk of createReadStream(source)) {
            sha256.update(chunk);
            etag.update(chunk);
            size += chunk.length;
        }
        const digest = sha256.digest('hex');
        // Preserve the key only for the bytes that were published there before sync was enabled.
        const key = existingVideos[file] === digest ? file : `revisions/${digest}/${file}`;
        videos.push({ file, source, key, digest, size, etag: etag.digest('hex'), type: videoTypes.get(extname(file).toLowerCase()) });
    }
    return videos;
}

export function mediaRedirects(videos, origin) {
    return videos.map(({ file, key }) => `/${encodedObjectKey(file)} ${origin}/${encodedObjectKey(key)} 307\n`).join('');
}

async function isPublished(request, video) {
    const response = await request(video.key, { method: 'HEAD' });
    if (response.status === 404) return false;
    if (!response.ok) throw new Error(`R2 HEAD failed for ${video.file} (HTTP ${response.status})`);
    if (Number(response.headers.get('content-length')) !== video.size) return false;
    const sha256 = response.headers.get('x-amz-meta-sha256');
    return sha256 ? sha256 === video.digest : response.headers.get('etag') === `"${video.etag}"`;
}

export async function syncVideos(videos, request, log = console.log) {
    let uploaded = 0;
    const batchSize = 8;
    for (let offset = 0; offset < videos.length; offset += batchSize) {
        const batch = videos.slice(offset, offset + batchSize);
        const published = await Promise.all(batch.map(video => isPublished(request, video)));
        for (const [index, video] of batch.entries()) {
            if (published[index]) continue;
            const body = await readFile(video.source);
            const response = await request(video.key, {
                method: 'PUT',
                body,
                headers: {
                    'Content-Type': video.type,
                    'Cache-Control': video.key === video.file ? 'public, max-age=3600' : 'public, max-age=31536000, immutable',
                    'X-Amz-Content-Sha256': video.digest,
                    'X-Amz-Meta-Sha256': video.digest,
                },
            });
            if (!response.ok) throw new Error(`R2 PUT failed for ${video.file} (HTTP ${response.status})`);
            if (!await isPublished(request, video)) throw new Error(`R2 verification failed for ${video.file}`);
            uploaded++;
            log(`Uploaded and verified ${video.file}`);
        }
    }
    return { uploaded, reused: videos.length - uploaded };
}

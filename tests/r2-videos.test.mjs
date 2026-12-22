import assert from 'node:assert/strict';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { describeVideos, mediaRedirects, syncVideos } from '../scripts/r2-videos.mjs';

async function fixture(t) {
    const directory = await mkdtemp(join(tmpdir(), 'portfolio-r2-'));
    t.after(() => rm(directory, { recursive: true, force: true }));
    const file = 'test clip.mp4';
    const save = async contents => {
        await writeFile(join(directory, file), contents);
        return (await describeVideos(directory, [file]))[0];
    };
    return save;
}

test('a changed file keeps its site URL and gets a separate R2 key', async t => {
    const save = await fixture(t);
    const first = await save('version one');
    const second = await save('version two');
    assert.notEqual(first.key, second.key);
    assert.equal(first.size, second.size);
    const redirect = mediaRedirects([second], 'https://media.example.org');
    assert.equal(redirect, `/test%20clip.mp4 https://media.example.org/revisions/${second.digest}/test%20clip.mp4 307\n`);
});

test('sync reuses an equal object, uploads a new version, and verifies it before returning', async t => {
    const save = await fixture(t);
    const first = await save('version one');
    const second = await save('version two');
    const existing = new Map([[first.key, { 'content-length': first.size, etag: `"${first.etag}"` }]]);
    const writes = [];
    const request = async (key, { method, headers, body }) => {
        if (method === 'HEAD') {
            return new Response(null, { status: existing.has(key) ? 200 : 404, headers: existing.get(key) });
        }
        assert.equal(method, 'PUT');
        writes.push(key);
        assert.equal(body.toString(), 'version two');
        existing.set(key, { 'content-length': body.length, 'x-amz-meta-sha256': headers['X-Amz-Meta-Sha256'] });
        return new Response(null, { status: 200 });
    };
    assert.deepEqual(await syncVideos([first, second], request, () => {}), { uploaded: 1, reused: 1 });
    assert.deepEqual(writes, [second.key]);
    assert.deepEqual(await syncVideos([first, second], request, () => {}), { uploaded: 0, reused: 2 });
});

test('sync rejects a denied or unverified upload', async t => {
    const save = await fixture(t);
    const video = await save('version one');
    const request = (_key, { method }) => new Response(null, { status: method === 'HEAD' ? 404 : 403 });
    await assert.rejects(syncVideos([video], request), /PUT failed.*HTTP 403/);
    const unverified = (_key, { method }) => new Response(null, { status: method === 'HEAD' ? 404 : 200 });
    await assert.rejects(syncVideos([video], unverified), /verification failed/);
});

import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { gzipSync } from 'node:zlib';
import { after, before, test } from 'node:test';
import { readSplatResponse } from '../public/about/readSplatResponse.js';

const portrait = new Uint8Array(32 * 310257).fill(42);
let server;
let origin;
before(async () => {
    server = createServer((request, response) => {
        if (request.url === '/missing') { response.writeHead(404).end(); return; }
        if (request.url === '/truncated') { response.end(portrait.subarray(0, 35)); return; }
        if (request.url === '/gzip') {
            const compressed = gzipSync(portrait);
            response.writeHead(200, { 'Content-Encoding': 'gzip', 'Content-Length': compressed.length });
            response.end(compressed);
            return;
        }
        // Chunked transfer intentionally has no Content-Length.
        response.write(portrait.subarray(0, 70000));
        response.end(portrait.subarray(70000));
    });
    await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
    origin = `http://127.0.0.1:${server.address().port}`;
});
after(() => new Promise(resolve => server.close(resolve)));

test('loads all portrait records without a Content-Length header', async () => {
    const response = await fetch(origin);
    assert.equal(response.headers.get('content-length'), null);
    assert.deepEqual(await readSplatResponse(response), portrait);
});
test('loads decoded bytes when Content-Length describes a compressed body', async () => {
    const response = await fetch(`${origin}/gzip`);
    assert.ok(Number(response.headers.get('content-length')) < portrait.length);
    assert.deepEqual(await readSplatResponse(response), portrait);
});
test('reports missing and incomplete portraits', async () => {
    await assert.rejects(readSplatResponse(await fetch(`${origin}/missing`)), /404/);
    await assert.rejects(readSplatResponse(await fetch(`${origin}/truncated`)), /incomplete/);
});

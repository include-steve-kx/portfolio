import videoSizes from '../../dist-cloudflare/.video-sizes.json';

function byteRange(value, size) {
  const match = /^bytes=(\d*)-(\d*)$/i.exec(value?.trim() ?? '');
  if (!match || (!match[1] && !match[2])) return null;
  const start = match[1] ? Number(match[1]) : Math.max(0, size - Number(match[2]));
  const end = match[1] && match[2] ? Math.min(size - 1, Number(match[2])) : size - 1;
  return { start, end };
}

function sliceBody(body, skip, remaining) {
  const reader = body.getReader();
  return new ReadableStream({
    async pull(controller) {
      for (;;) {
        const { value, done } = await reader.read();
        if (done) {
          controller.error(new Error('The video ended before the requested range.'));
          return;
        }
        if (skip >= value.byteLength) {
          skip -= value.byteLength;
          continue;
        }
        const size = Math.min(remaining, value.byteLength - skip);
        controller.enqueue(value.subarray(skip, skip + size));
        remaining -= size;
        skip = 0;
        if (remaining === 0) {
          controller.close();
          await reader.cancel();
        }
        return;
      }
    },
    cancel: reason => reader.cancel(reason),
  });
}

export default {
  async fetch(request, { ASSETS }, context) {
    const asset = await ASSETS.fetch(request);
    const type = asset.headers.get('content-type');
    const encoding = asset.headers.get('content-encoding');
    // The asset binding's response stream may have no Content-Length header.
    const size = videoSizes[new URL(request.url).pathname];
    if (asset.status !== 200 || !type?.startsWith('video/') || !Number.isSafeInteger(size) || size <= 0 ||
      (encoding && encoding !== 'identity')) return asset;

    const headers = new Headers(asset.headers);
    headers.set('accept-ranges', 'bytes');
    const range = request.method === 'GET' && byteRange(request.headers.get('range'), size);
    const ifRange = request.headers.get('if-range');
    const matches = !ifRange || (ifRange.startsWith('"') && ifRange === headers.get('etag')) ||
      ifRange === headers.get('last-modified');
    if (!range || !matches || !asset.body) return new Response(asset.body, { status: asset.status, headers });

    const { start, end } = range;
    if (start > end) {
      context.waitUntil(asset.body.cancel());
      headers.delete('content-length');
      headers.set('content-range', 'bytes */' + size);
      return new Response(null, { status: 416, headers });
    }

    // Keep seeking memory bounded and preserve Content-Length for the partial response.
    const length = end - start + 1;
    const { readable, writable } = new FixedLengthStream(length);
    context.waitUntil(sliceBody(asset.body, start, length).pipeTo(writable).catch(() => {}));
    headers.set('content-range', 'bytes ' + start + '-' + end + '/' + size);
    headers.set('content-length', String(length));
    return new Response(readable, { status: 206, headers });
  },
};

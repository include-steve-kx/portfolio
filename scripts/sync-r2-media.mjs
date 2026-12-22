import { AwsClient } from 'aws4fetch';
import { fileURLToPath } from 'node:url';
import { assetPaths } from './portfolio-build.mjs';
import { describeVideos, encodedObjectKey, isVideoFile, syncVideos } from './r2-videos.mjs';

const { PORTFOLIO_R2_ENDPOINT: endpoint, PORTFOLIO_R2_ACCESS_KEY_ID: accessKeyId,
    PORTFOLIO_R2_SECRET_ACCESS_KEY: secretAccessKey } = process.env;
const bucket = 'steve-portfolio-media';

async function run() {
    if (!endpoint || !accessKeyId || !secretAccessKey) {
        throw new Error('Set PORTFOLIO_R2_ENDPOINT, PORTFOLIO_R2_ACCESS_KEY_ID, and PORTFOLIO_R2_SECRET_ACCESS_KEY in Workers Builds.');
    }
    if (!/^https:\/\/[0-9a-f]{32}\.r2\.cloudflarestorage\.com\/?$/.test(endpoint)) {
        throw new Error('PORTFOLIO_R2_ENDPOINT must be the HTTPS R2 account endpoint.');
    }
    const bucketUrl = new URL(`/${bucket}/`, endpoint);
    const client = new AwsClient({ accessKeyId, secretAccessKey, region: 'auto', service: 's3', retries: 3 });
    const directory = fileURLToPath(new URL('../public/', import.meta.url));
    const videos = await describeVideos(directory, (await assetPaths(directory)).filter(isVideoFile));
    const result = await syncVideos(videos, (key, options) => client.fetch(new URL(encodedObjectKey(key), bucketUrl), {
        ...options, redirect: 'error',
        signal: AbortSignal.timeout(options.method === 'PUT' ? 120_000 : 20_000),
    }));
    console.log(`R2 media ready: ${result.uploaded} uploaded, ${result.reused} already current.`);
}

run().catch(error => {
    console.error(error.message);
    process.exitCode = 1;
});

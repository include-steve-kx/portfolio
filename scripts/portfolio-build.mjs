import { readdir } from 'node:fs/promises';
import { join, relative, sep } from 'node:path';

export const isScript = path => /\.[cm]?js$/i.test(path);

export async function assetPaths(directory) {
    const entries = await readdir(directory, { recursive: true, withFileTypes: true });
    return entries.filter(entry => entry.isFile())
        .map(entry => relative(directory, join(entry.parentPath, entry.name)).split(sep).join('/'))
        .sort();
}

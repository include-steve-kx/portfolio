// Content-Length can describe compressed transfer bytes or be absent entirely.
// Fetch decodes the body; allocate from those actual bytes instead of the header.
export async function readSplatResponse(response) {
    if (!response.ok) {
        throw new Error(`${response.status} Unable to load ${response.url}`);
    }
    const data = new Uint8Array(await response.arrayBuffer());
    if (data.byteLength === 0 || data.byteLength % 32 !== 0) {
        throw new Error("The 3D portrait file is incomplete. Reload the page to try again.");
    }
    return data;
}

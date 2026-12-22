export const galleryMuteKey = 'portfolio:gallery:muted';

const cueSeconds = 0.1;
const maxCueWait = 140;
let navigationPending = false;

export function storedGalleryMute(browser = window) {
    try {
        return browser.localStorage.getItem(galleryMuteKey) === 'true';
    } catch {
        return undefined;
    }
}

export function createNavigationCue(context, output, direction) {
    const sampleRate = 24000;
    const buffer = context.createBuffer(1, sampleRate * cueSeconds, sampleRate);
    const samples = buffer.getChannelData(0);
    const returning = direction === 'return';
    const low = 310;
    const high = 740;
    const start = returning ? high : low;
    const sweep = returning ? low - high : high - low;
    for (let frame = 0; frame < samples.length; frame++) {
        const time = frame / sampleRate;
        const progress = time / cueSeconds;
        const angle = 2 * Math.PI * (start + sweep * progress / 2) * time;
        const envelope = Math.min(1, time / .005) * (1 - progress) ** 2;
        samples[frame] = (.12 * Math.sin(angle) + .024 * Math.sin(2 * angle)) * envelope;
    }
    const cue = context.createBufferSource();
    cue.buffer = buffer;
    cue.connect(output);
    cue.start();
    return cue;
}

// The project and About pages only need a short cue when leaving.
export function playReturnCue(browser = window) {
    const AudioContext = browser.AudioContext || browser.webkitAudioContext;
    if (!AudioContext || storedGalleryMute(browser)) return;
    let context;
    try {
        context = new AudioContext();
        context.resume().catch(() => {});
        const cue = createNavigationCue(context, context.destination, 'return');
        const close = () => context.close().catch(() => {});
        const timer = browser.setTimeout(close, 2 * maxCueWait);
        cue.addEventListener('ended', () => {
            browser.clearTimeout(timer);
            close();
        }, { once: true });
        return cue;
    } catch {
        context?.close().catch(() => {});
    }
}

export function isDirectClick(event) {
    return !event.defaultPrevented && event.button === 0 &&
        !event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey;
}

// Let the cue finish before the browser suspends audio in this document.
export function navigateWithCue(event, play, navigate) {
    if (!isDirectClick(event)) return false;
    if (navigationPending) {
        event.preventDefault();
        return true;
    }
    const cue = play();
    if (!cue || !navigate) return false;
    event.preventDefault();
    navigationPending = true;
    const timer = setTimeout(finish, maxCueWait);
    cue.addEventListener('ended', finish, { once: true });
    return true;

    function finish() {
        clearTimeout(timer);
        cue.removeEventListener('ended', finish);
        navigationPending = false;
        navigate();
    }
}

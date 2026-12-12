const detailVideos = new Map();
let viewportObserver;

function updatePlayback(video, state) {
    if (!video.isConnected) {
        viewportObserver.unobserve(video);
        detailVideos.delete(video);
        video.autoplay = false;
        if (!video.paused) video.pause();
        if (!detailVideos.size) {
            viewportObserver.disconnect();
            viewportObserver = undefined;
            document.removeEventListener('visibilitychange', updateVisibleVideos);
        }
        return;
    }
    if (!state.visible || document.hidden) {
        video.autoplay = false;
        if (!video.paused) {
            state.resume = true;
            video.pause();
        }
        return;
    }

    if (!state.resume) return;
    state.resume = false;
    video.autoplay = true;
    video.play()?.catch(error => {
        // Native controls remain available when autoplay is blocked.
        if (detailVideos.get(video) === state && error.name !== 'NotAllowedError' && error.name !== 'AbortError') {
            console.warn('Project video could not start.', error);
        }
    });
}

function updateVisibleVideos() {
    for (const [video, state] of detailVideos) updatePlayback(video, state);
}

export function configureInlineLoop(video, preload = 'none') {
    video.defaultMuted = video.muted = true;
    video.playsInline = true;
    video.setAttribute('webkit-playsinline', '');
    video.loop = true;
    video.preload = preload;
}

export function configureProjectVideo(video, src) {
    if (detailVideos.get(video)?.src === src) return;
    configureInlineLoop(video);
    video.controls = true;

    if (typeof IntersectionObserver === 'undefined') {
        video.autoplay = true;
        if (video.src !== src) video.src = src;
        return;
    }

    if (!viewportObserver) {
        viewportObserver = new IntersectionObserver(entries => {
            for (const { target, intersectionRatio } of entries) {
                const state = detailVideos.get(target);
                if (!state) continue;
                state.visible = intersectionRatio >= 0.01;
                updatePlayback(target, state);
            }
        }, { threshold: 0.01 });
        document.addEventListener('visibilitychange', updateVisibleVideos);
    }

    if (detailVideos.has(video)) viewportObserver.unobserve(video);
    video.autoplay = false;
    if (video.src !== src) video.src = src;
    detailVideos.set(video, { src, visible: false, resume: true });
    viewportObserver.observe(video);
}

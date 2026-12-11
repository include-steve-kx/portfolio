const detailVideos = new Map();
let viewportObserver;

function updatePlayback(video, state) {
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
        if (error.name !== 'NotAllowedError' && error.name !== 'AbortError') {
            console.warn('Project video could not start.', error);
        }
    });
}

export function configureProjectVideo(video, src) {
    video.defaultMuted = video.muted = true;
    video.playsInline = true;
    video.setAttribute('webkit-playsinline', '');
    video.controls = true;
    video.loop = true;
    video.preload = 'none';

    if (typeof IntersectionObserver === 'undefined') {
        video.autoplay = true;
        video.src = src;
        return;
    }

    if (!viewportObserver) {
        viewportObserver = new IntersectionObserver(entries => {
            for (const { target, intersectionRatio } of entries) {
                const state = detailVideos.get(target);
                state.visible = intersectionRatio >= 0.01;
                updatePlayback(target, state);
            }
        }, { threshold: 0.01 });
        document.addEventListener('visibilitychange', () => {
            for (const [clip, state] of detailVideos) updatePlayback(clip, state);
        });
    }

    video.src = src;
    detailVideos.set(video, { visible: false, resume: true });
    viewportObserver.observe(video);
}

export class Video {
    constructor(src) {
        this.src = src;
        this.domElement = null;

        this.init();
    }

    init() {
        this.domElement = document.createElement('video');
        this.domElement.classList.add('temp-video');
        this.domElement.classList.add('temp-video-full');
        configureProjectVideo(this.domElement, this.src);
    }
}

import { pagePath } from './paths.js';
import { detailRoutes } from '../data/projects.js';
import { isDirectClick, navigateWithCue, playReturnCue } from './navigation-sound.js';

export const projectDemos = new Map([
    ['aer0lith', 'https://aer0lith.stevekx.com/'],
    ['buffer-experiments', 'https://buffer-os.stevekx.com/'],
    ['clothSimulation', 'https://include-steve-kx.github.io/A-hand-cloth-experience/'],
    ['cyberia', 'https://cyberia.stevekx.com/'],
    ['lookout-aerial', 'https://lookoutv2.web.app/'],
    ['pond', 'https://pond.stevekx.com/'],
    ['vertical-transit', 'https://elevator.stevekx.com/'],
]);

const portfolioSections = new Set([
    '', 'about', 'evolution', 'lab', 'work', ...detailRoutes.keys(),
]);

export const returnArrow = `
    <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" stroke-width="1.5" stroke="currentColor" aria-hidden="true">
        <path stroke-linecap="round" stroke-linejoin="round" d="M9 15 3 9m0 0 6-6M3 9h12a6 6 0 0 1 0 12h-3" />
    </svg>
`;

function portfolioPage(value, base) {
    if (!value) return null;
    let url;
    try { url = new URL(value, base); } catch { return null; }
    if (url.origin !== base.origin || url.username || url.password || !url.pathname.startsWith(base.pathname)) return null;
    const path = pagePath(url.pathname.slice(base.pathname.length));
    return portfolioSections.has(path) ? url : null;
}

export function projectDestination(href, base, from) {
    const destination = new URL(href, base);
    const source = portfolioPage(from, base);
    if (source && portfolioPage(destination, base)) {
        source.searchParams.delete('from');
        destination.searchParams.set('from', source.pathname + source.search + source.hash);
    }
    return destination.href;
}

export function projectReturn({ page, base, projectId, previous, referrer }) {
    const here = new URL(page, base);
    const supplied = portfolioPage(here.searchParams.get('from'), base);
    const entry = portfolioPage(previous, base);
    const referred = portfolioPage(referrer, base);
    const fallback = new URL(base);
    if (projectId) fallback.hash = new URLSearchParams({ project: projectId });
    // Referrers omit the fragment that identifies the gallery's selected project.
    const bareGallery = referred && pagePath(referred.pathname) === pagePath(base.pathname);
    const current = pagePath(here.pathname);
    const candidate = [entry, supplied, bareGallery ? null : referred]
        .find(url => url && pagePath(url.pathname) !== current);
    return { href: (candidate || fallback).href, useHistory: Boolean(candidate && candidate === entry) };
}

function previousEntry(navigation) {
    const index = navigation?.currentEntry?.index;
    if (!(index > 0) || typeof navigation.traverseTo !== 'function') return null;
    return navigation.entries().findLast(entry => entry.index < index && !entry.sameDocument);
}

export function enhanceProjectBackLink(link, base, projectId) {
    const resolve = () => {
        const previous = previousEntry(window.navigation);
        return {
            previous,
            ...projectReturn({ page: location.href, base, projectId, previous: previous?.url, referrer: document.referrer }),
        };
    };
    link.href = resolve().href;
    link.addEventListener('click', event => {
        if (!isDirectClick(event)) return;
        const { href, useHistory, previous } = resolve();
        link.href = href;
        function follow() {
            if (!useHistory) {
                location.assign(href);
                return;
            }
            window.navigation.traverseTo(previous.key).finished.catch(error => {
                if (error.name !== 'AbortError') location.assign(href);
            });
        }
        const returningToGallery = !pagePath(new URL(href).pathname.slice(base.pathname.length));
        if (returningToGallery && navigateWithCue(event, () => playReturnCue(), follow)) return;
        if (useHistory) {
            event.preventDefault();
            follow();
        }
    });
}

export function createPortfolioUrlWriter(browser = window) {
    const { history, location, performance } = browser;
    // Pointer-driven selections can change every frame, while browsers rate-limit history writes.
    const interval = 350;
    let pending;
    let timer;
    let lastWrite = -Infinity;

    function clearTimer() {
        browser.clearTimeout(timer);
        timer = undefined;
    }

    function cancel() {
        clearTimer();
        pending = undefined;
    }

    function flush() {
        clearTimer();
        if (!pending) return;
        if (pending.href === location.href) {
            pending = undefined;
            return;
        }
        lastWrite = performance.now();
        try {
            history.replaceState(history.state, '', pending);
            pending = undefined;
        } catch (error) {
            if (error.name !== 'SecurityError') console.warn('Could not update the portfolio URL.', error);
        }
    }

    browser.addEventListener('popstate', cancel);
    browser.addEventListener('hashchange', cancel);
    browser.addEventListener('pagehide', flush);
    return {
        get current() { return new URL(pending || location.href); },
        write(url) {
            pending = new URL(url, location.href);
            if (pending.href === location.href) {
                cancel();
                return;
            }
            const delay = lastWrite + interval - performance.now();
            if (delay <= 0) flush();
            else if (timer === undefined) timer = browser.setTimeout(flush, delay);
        },
        flush,
        cancel,
    };
}

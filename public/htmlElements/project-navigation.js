const projectDemos = new Map([
    ['aer0lith', 'https://include-steve-kx.github.io/aer0lith/'],
    ['buffer-experiments', 'https://include-steve-kx.github.io/buffer.js/computer.html'],
    ['clothSimulation', 'https://include-steve-kx.github.io/A-hand-cloth-experience/'],
    ['lookout-aerial', 'https://lookoutv2.web.app/'],
]);

export function addProjectLiveLink(row, projectId) {
    const href = projectDemos.get(projectId);
    if (!href) return;

    const link = document.createElement('a');
    link.className = 'portfolio-button project-live-link';
    link.href = href;
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
    link.textContent = '· VIEW LIVE';
    link.setAttribute('aria-label', 'View live (opens in a new tab)');
    row.append(link);
}

const routePattern = /^(?:index\.html|[a-z][\w-]*(?:\/(?:index\.html)?)?|work\/[a-z\d-]+\/(?:index\.html)?)?$/i;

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
    return routePattern.test(url.pathname.slice(base.pathname.length)) ? url : null;
}

function locationWithoutFrom(url) {
    const clean = new URL(url);
    clean.searchParams.delete('from');
    return clean.href;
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
    const bareGallery = referred && [base.pathname, base.pathname + 'index.html'].includes(referred.pathname);
    const current = locationWithoutFrom(here);
    const candidate = [entry, supplied, bareGallery ? null : referred]
        .find(url => url && locationWithoutFrom(url) !== current);
    const target = candidate || fallback;
    return { href: target.href, useHistory: Boolean(entry && locationWithoutFrom(entry) === locationWithoutFrom(target)) };
}

function previousEntry() {
    const navigation = window.navigation;
    const index = navigation?.currentEntry?.index;
    if (!(index > 0)) return null;
    return navigation.entries().find(entry => entry.index === index - 1)?.url;
}

export function createProjectBackLink(base, projectId) {
    const resolve = () => projectReturn({
        page: location.href, base, projectId, previous: previousEntry(), referrer: document.referrer,
    });
    const link = document.createElement('a');
    link.className = 'project-back-link portfolio-outline';
    link.href = resolve().href;
    link.title = 'Back to project';
    link.setAttribute('aria-label', 'Back to project');
    link.innerHTML = returnArrow;
    link.addEventListener('click', event => {
        if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
        const { href, useHistory } = resolve();
        link.href = href;
        if (useHistory) {
            event.preventDefault();
            history.back();
        }
    });
    return link;
}

const drawer = document.getElementById('page-about-me-drawer');
const toggle = document.getElementById('page-about-me-drawer-button');

toggle.addEventListener('click', () => {
    const expanded = toggle.getAttribute('aria-expanded') === 'false';
    toggle.setAttribute('aria-expanded', String(expanded));
    toggle.textContent = expanded ? '<' : '>';
    drawer.inert = !expanded;
});

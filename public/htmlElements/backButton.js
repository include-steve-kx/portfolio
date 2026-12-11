import { createProjectBackLink, returnArrow } from './project-navigation.js';
import { addPageIcons } from '../brand/page-icons.js';

addPageIcons();

export class TempBackButton {
    constructor(parent, isProjectButton = false) {
        this.parent = parent;
        this.isProjectButton = isProjectButton;
        this.domElement = null;

        this.init();
    }

    init() {
        if (this.isProjectButton) {
            const base = new URL('../', import.meta.url);
            const projectId = location.pathname.slice(base.pathname.length).split('/')[0];
            this.domElement = createProjectBackLink(base, projectId);
            this.parent.classList.add('has-project-back');
            this.parent.before(this.domElement);
            return;
        }
        this.domElement = document.createElement('div');
        this.domElement.innerHTML = returnArrow;
        this.domElement.classList.add('temp-back-button', 'portfolio-outline');
        this.parent.appendChild(this.domElement);
        this.domElement.addEventListener('pointerup', () => {
            this.parent.remove();
        })
    }
}

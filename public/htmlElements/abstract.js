import { addProjectLiveLink } from './project-navigation.js';

export class Abstract {
    constructor(items, projectId) {
        this.domElement = document.createElement('div');
        this.domElement.className = 'project-metadata-row';
        this.list = document.createElement('dl');
        this.list.className = 'project-metadata';
        this.domElement.append(this.list);
        for (const item of items ?? []) this.addAbstractItem(item);

        if (!projectId) {
            const base = new URL(/* @vite-ignore */ '../', import.meta.url);
            projectId = location.pathname.slice(base.pathname.length).split('/')[0];
        }
        addProjectLiveLink(this.domElement, projectId);
    }

    addAbstractItem(field) {
        const item = document.createElement('div');
        const term = document.createElement('dt');
        const value = document.createElement('dd');

        if (Array.isArray(field)) {
            [term.textContent, value.textContent] = field;
        } else {
            // Original pages use the first break to separate the label from its value.
            const separator = /<br\s*\/?>/i.exec(field);
            if (separator) {
                term.innerHTML = field.slice(0, separator.index);
                value.innerHTML = field.slice(separator.index + separator[0].length);
            } else {
                term.hidden = true;
                value.innerHTML = field;
            }
        }

        item.append(term, value);
        this.list.append(item);
    }
}

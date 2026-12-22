import { PerspectiveCamera, Vector3 } from 'three';
import { showFirstVisitGuide } from '../site/first-visit-guide.js';
import { navigateWithCue, playReturnCue } from '../site/navigation-sound.js';
import SplatViewer from './Splatting.js';
import Constants from './constants.js';
import { remapCurveEaseOut2, mix, clamp } from './mathUtils.js';
import './drawer.js';

const canvas = document.getElementById('gs-canvas');
const projectsLink = document.getElementById('page-projects-button-container');
projectsLink.addEventListener('click', event =>
    navigateWithCue(event, () => playReturnCue(), () => location.assign(projectsLink.href)),
);
const camera = new PerspectiveCamera(70, window.innerWidth / window.innerHeight, 0.01, 1000);

function showAboutGuide() {
    const controls = [
        ['Scroll down, swipe up', 'Move the camera'],
        ['Keep going', 'Back to projects'],
    ];
    if (matchMedia('(any-hover: hover)').matches) controls.push(['Hover over portrait', 'Scatter points']);
    controls.push(['Click, tap the arrow', 'Show or hide bio']);
    showFirstVisitGuide({
        page: 'about',
        title: 'Explore the portrait',
        controls,
        focusAfter: projectsLink,
    });
}

function showPortraitError(error) {
    console.error(error);
    const status = document.createElement('p');
    status.setAttribute('role', 'status');
    status.textContent = `The 3D portrait couldn't load. ${error.message}`;
    document.querySelector('#page-about-me-drawer').appendChild(status);
}

function setCamera(t) {
    const actualT = remapCurveEaseOut2(t, 0, 1, 0, 1, 2);
    const azimuth = mix(Constants.azimuthalAngleStart, Constants.azimuthalAngleEnd, actualT);
    const polar = mix(Constants.polarAngleStart, Constants.polarAngleEnd, actualT);
    const distance = mix(Constants.cameraTargetDistanceStart, Constants.cameraTargetDistanceEnd, actualT);
    const target = new Vector3().lerpVectors(Constants.camTargetPosStart, Constants.camTargetPosEnd, actualT);
    camera.position.set(
        target.x + distance * Math.sin(polar) * Math.sin(azimuth),
        target.y + distance * Math.cos(polar),
        target.z + distance * Math.sin(polar) * Math.cos(azimuth),
    );
    camera.lookAt(target);
    camera.updateMatrixWorld(true);
    SplatViewer.updateCameraMatrix(camera.matrixWorld.elements, t);
}

function setupEventListeners() {
    const minimumDelta = 1e-7;
    let t = 0;
    let wheelId;
    let touchEndId;
    let lastY = 0;
    let lastTime = 0;
    let touchDelta = 0;

    function moveCamera(delta) {
        const next = clamp(t + delta, 0, 1);
        if (next === t) return;
        t = next;
        setCamera(t);
        if (t === 1) projectsLink.click();
    }

    canvas.addEventListener('wheel', event => {
        let delta = clamp(event.deltaY, -5, 5) / 1000;
        moveCamera(delta);
        clearInterval(wheelId);
        wheelId = setInterval(() => {
            delta *= 0.9;
            if (Math.abs(delta) < minimumDelta) clearInterval(wheelId);
            else moveCamera(delta);
        }, 1000 / 60);
    }, { passive: true });

    canvas.addEventListener('touchstart', event => {
        event.stopPropagation();
        lastY = event.touches[0].clientY;
        lastTime = event.timeStamp;
        clearInterval(touchEndId);
        touchDelta = 0;
    }, { passive: true });

    canvas.addEventListener('touchmove', event => {
        event.stopPropagation();
        const currentY = event.touches[0].clientY;
        const currentTime = event.timeStamp;
        const elapsed = currentTime - lastTime;
        if (elapsed > 0) {
            touchDelta = clamp((lastY - currentY) / elapsed, -5, 5) / 150;
            moveCamera(touchDelta);
        }
        lastY = currentY;
        lastTime = currentTime;
    }, { passive: true });

    canvas.addEventListener('touchend', event => {
        event.stopPropagation();
        clearInterval(touchEndId);
        touchEndId = setInterval(() => {
            touchDelta *= 0.95;
            if (Math.abs(touchDelta) < minimumDelta) clearInterval(touchEndId);
            else moveCamera(touchDelta);
        }, 1000 / 60);
    }, { passive: true });

    canvas.addEventListener('touchcancel', () => {
        clearInterval(touchEndId);
        touchDelta = 0;
    }, { passive: true });

    window.addEventListener('pagehide', () => {
        clearInterval(wheelId);
        clearInterval(touchEndId);
        touchDelta = 0;
    });
}

setCamera(0);
setupEventListeners();
SplatViewer.startSplatViewer(canvas, showPortraitError).then(showAboutGuide, showPortraitError);

import { vertexShaderSource, fragmentShaderSource } from './shader.js';
import { multiply4, invert4, projectionMatrixFrom } from './gsMath.js';
import { readSplatResponse } from './readSplatResponse.js';
import { assetUrl } from '../site/paths.js';

const rowLength = 32;
const splatAxes = [
    1, 0, 0, 0,
    0, -1, 0, 0,
    0, 0, -1, 0,
    0, 0, 0, 1,
];
let viewMatrix = splatAxes;
let animateTime = 0;
let viewChanged = true;

function updateCameraMatrix(matrix, progress) {
    viewMatrix = invert4(multiply4(matrix, splatAxes));
    animateTime = progress;
    viewChanged = true;
}

function createProgram(gl) {
    const program = gl.createProgram();
    if (!program) throw new Error('The portrait shader program could not start.');
    try {
        for (const [type, source] of [[gl.VERTEX_SHADER, vertexShaderSource], [gl.FRAGMENT_SHADER, fragmentShaderSource]]) {
            const shader = gl.createShader(type);
            if (!shader) throw new Error('The portrait shader could not start.');
            try {
                gl.shaderSource(shader, source);
                gl.compileShader(shader);
                if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
                    throw new Error(gl.getShaderInfoLog(shader) || 'The portrait shader did not compile.');
                }
                gl.attachShader(program, shader);
            } finally {
                gl.deleteShader(shader);
            }
        }
        gl.linkProgram(program);
        if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
            throw new Error(gl.getProgramInfoLog(program) || 'The portrait shader program did not link.');
        }
        return program;
    } catch (error) {
        gl.deleteProgram(program);
        throw error;
    }
}

async function startSplatViewer(canvas, onError) {
    const gl = canvas.getContext('webgl2', { antialias: false });
    if (!gl) throw new Error('This browser could not start WebGL 2. Try another browser to view the 3D portrait.');

    const listeners = new AbortController();
    const options = { signal: listeners.signal };
    let worker, program, texture, vertexBuffer, indexBuffer, frameId;

    function dispose() {
        listeners.abort();
        cancelAnimationFrame(frameId);
        worker?.terminate();
        if (program) gl.deleteProgram(program);
        if (texture) gl.deleteTexture(texture);
        if (vertexBuffer) gl.deleteBuffer(vertexBuffer);
        if (indexBuffer) gl.deleteBuffer(indexBuffer);
    }

    function fail(error) {
        dispose();
        onError(error);
    }

    window.addEventListener('pagehide', event => {
        if (!event.persisted) dispose();
    }, options);
    canvas.addEventListener('webglcontextlost', () => {
        fail(new Error('The portrait lost its graphics connection. Reload the page to try again.'));
    }, options);

    try {
        const response = await fetch(assetUrl('models/me.splat'), { credentials: 'omit', signal: listeners.signal });
        const { buffer, byteLength } = await readSplatResponse(response);
        listeners.signal.throwIfAborted();
        const count = byteLength / rowLength;
        const downsample = count > 500000 ? 1 : 1 / devicePixelRatio;

        program = createProgram(gl);
        texture = gl.createTexture();
        vertexBuffer = gl.createBuffer();
        indexBuffer = gl.createBuffer();
        if (!texture || !vertexBuffer || !indexBuffer) throw new Error('The portrait could not allocate graphics resources.');
        gl.useProgram(program);
        gl.disable(gl.DEPTH_TEST);
        gl.enable(gl.BLEND);
        gl.blendFuncSeparate(gl.ONE_MINUS_DST_ALPHA, gl.ONE, gl.ONE_MINUS_DST_ALPHA, gl.ONE);
        gl.blendEquationSeparate(gl.FUNC_ADD, gl.FUNC_ADD);

        const uProjection = gl.getUniformLocation(program, 'projection');
        const uViewport = gl.getUniformLocation(program, 'viewport');
        const uFocal = gl.getUniformLocation(program, 'focal');
        const uView = gl.getUniformLocation(program, 'view');
        const uMouse = gl.getUniformLocation(program, 'uMouse');
        const uTime = gl.getUniformLocation(program, 'uTime');
        const uAnimateTime = gl.getUniformLocation(program, 'uAnimateTime');
        gl.uniform1i(gl.getUniformLocation(program, 'u_texture'), 0);

        gl.bindBuffer(gl.ARRAY_BUFFER, vertexBuffer);
        gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-2, -2, 2, -2, 2, 2, -2, 2]), gl.STATIC_DRAW);
        const position = gl.getAttribLocation(program, 'position');
        gl.vertexAttribPointer(position, 2, gl.FLOAT, false, 0, 0);
        gl.enableVertexAttribArray(position);

        gl.bindBuffer(gl.ARRAY_BUFFER, indexBuffer);
        const index = gl.getAttribLocation(program, 'index');
        gl.enableVertexAttribArray(index);
        gl.vertexAttribIPointer(index, 1, gl.INT, false, 0, 0);
        gl.vertexAttribDivisor(index, 1);

        let projectionMatrix;
        let viewportWidth, viewportHeight;
        function resize() {
            const width = Math.max(1, window.innerWidth);
            const height = Math.max(1, window.innerHeight);
            if (width === viewportWidth && height === viewportHeight) return;
            viewportWidth = width;
            viewportHeight = height;
            projectionMatrix = projectionMatrixFrom(70, width / height, 10, 300000);
            gl.uniform2f(uFocal, projectionMatrix[0] * width / 2, projectionMatrix[5] * -height / 2);
            gl.uniform2f(uViewport, width, height);
            canvas.width = Math.round(width / downsample);
            canvas.height = Math.round(height / downsample);
            gl.viewport(0, 0, canvas.width, canvas.height);
            gl.uniformMatrix4fv(uProjection, false, projectionMatrix);
            viewChanged = true;
        }
        window.addEventListener('resize', resize, options);
        resize();

        let vertexCount = 0;
        worker = new Worker(new URL('./worker.js', import.meta.url), { type: 'module' });
        worker.addEventListener('error', event => {
            fail(new Error(event.message || 'The portrait worker could not start.'));
        }, options);
        worker.addEventListener('message', ({ data }) => {
            if (data.texdata) {
                const { texdata, texwidth, texheight } = data;
                gl.activeTexture(gl.TEXTURE0);
                gl.bindTexture(gl.TEXTURE_2D, texture);
                gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
                gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
                gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
                gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
                gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA32UI, texwidth, texheight, 0, gl.RGBA_INTEGER, gl.UNSIGNED_INT, texdata);
            } else if (data.depthIndex) {
                gl.bindBuffer(gl.ARRAY_BUFFER, indexBuffer);
                gl.bufferData(gl.ARRAY_BUFFER, data.depthIndex, gl.DYNAMIC_DRAW);
                vertexCount = data.vertexCount;
            }
        }, options);
        // Only the worker needs the stored splat data after this point.
        worker.postMessage({ buffer, vertexCount: count }, [buffer]);

        let mouseX = 0, mouseY = 0;
        window.addEventListener('pointermove', event => {
            mouseX = (Math.round(event.clientX) / viewportWidth) * 2 - 1;
            mouseY = 1 - (Math.round(event.clientY) / viewportHeight) * 2;
        }, options);

        function preventDrop(event) {
            event.preventDefault();
            event.stopPropagation();
        }
        for (const type of ['dragenter', 'dragover', 'dragleave', 'drop']) {
            document.addEventListener(type, preventDrop, options);
        }

        let startTime;
        function frame(now) {
            startTime ??= now;
            if (viewChanged) {
                viewChanged = false;
                gl.uniformMatrix4fv(uView, false, viewMatrix);
                gl.uniform1f(uAnimateTime, animateTime);
                worker.postMessage({ view: multiply4(projectionMatrix, viewMatrix) });
            }
            gl.uniform2f(uMouse, mouseX, mouseY);
            gl.uniform1f(uTime, (now - startTime) / 1000);
            gl.clear(gl.COLOR_BUFFER_BIT);
            if (vertexCount > 0) gl.drawArraysInstanced(gl.TRIANGLE_FAN, 0, 4, vertexCount);
            frameId = requestAnimationFrame(frame);
        }
        frameId = requestAnimationFrame(frame);
    } catch (error) {
        if (listeners.signal.aborted) return;
        dispose();
        throw error;
    }
}

export default { updateCameraMatrix, startSplatViewer };

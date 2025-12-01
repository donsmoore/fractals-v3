import initWasm, { compute as wasmCompute } from './wasm/fractal_wasm.js';

const canvas = document.getElementById('fractalCanvas');
const ctx = canvas.getContext('2d', { alpha: false });
const overlayCanvas = document.getElementById('zoomOverlay');
const overlayCtx = overlayCanvas.getContext('2d');
const zoomInBtn = document.getElementById('zoomIn');
const zoomOutBtn = document.getElementById('zoomOut');
const resetBtn = document.getElementById('reset');
const fractalSelect = document.getElementById('fractalSelect');
const paletteSelect = document.getElementById('paletteSelect');
const iterationsInput = document.getElementById('iterations');
const colorCycleCheckbox = document.getElementById('colorCycle');
const zoomBoxBtn = document.getElementById('zoomBox');
const collapseBtn = document.getElementById('collapseControls');
const controlsPanel = document.querySelector('.controls');

const state = {
    centerX: -0.75,
    centerY: 0.0,
    scale: 3.0,
    maxIter: 600,
    palette: 'rainbow',
    fractal: 'mandelbrot',
    colorCycle: false,
    colorPhase: 0,
    isDragging: false,
    dragX: 0,
    dragY: 0,
    zoomBoxEnabled: false,
    zoomBoxActive: false,
    zoomStartX: 0,
    zoomStartY: 0,
    zoomCurrentX: 0,
    zoomCurrentY: 0,
};

let wasmReady = false;
let renderQueued = false;
let colorCycleFrameId = null;

function resizeCanvas() {
    const dpr = window.devicePixelRatio || 1;
    const width = Math.floor(window.innerWidth * dpr);
    const height = Math.floor(window.innerHeight * dpr);
    if (canvas.width !== width || canvas.height !== height) {
        canvas.width = width;
        canvas.height = height;
        canvas.style.width = '100%';
        canvas.style.height = '100%';
        queueRender();
    }
    if (overlayCanvas.width !== width || overlayCanvas.height !== height) {
        overlayCanvas.width = width;
        overlayCanvas.height = height;
    }
    overlayCanvas.style.width = '100%';
    overlayCanvas.style.height = '100%';
    clearOverlay();
}

function queueRender() {
    if (!wasmReady || renderQueued) {
        return;
    }
    renderQueued = true;
    requestAnimationFrame(() => {
        renderQueued = false;
        drawFractal();
    });
}

function drawFractal() {
    const buffer = wasmCompute(
        canvas.width,
        canvas.height,
        state.centerX,
        state.centerY,
        state.scale,
        state.maxIter,
        state.palette,
        state.fractal,
        state.colorPhase
    );
    const imageData = new ImageData(new Uint8ClampedArray(buffer), canvas.width, canvas.height);
    ctx.putImageData(imageData, 0, 0);
}

function adjustZoom(multiplier, focusX, focusY) {
    const previousScale = state.scale;
    state.scale *= multiplier;
    const dpr = window.devicePixelRatio || 1;
    const fx = (focusX ?? window.innerWidth / 2) * dpr;
    const fy = (focusY ?? window.innerHeight / 2) * dpr;
    const normX = fx / canvas.width - 0.5;
    const normY = fy / canvas.height - 0.5;
    state.centerX += normX * previousScale - normX * state.scale;
    state.centerY += normY * previousScale - normY * state.scale;
    queueRender();
}

function resetView() {
    state.centerX = -0.75;
    state.centerY = 0.0;
    state.scale = 3.0;
    state.maxIter = Number(iterationsInput.value) || 600;
    queueRender();
}

function clearOverlay() {
    overlayCtx.clearRect(0, 0, overlayCanvas.width, overlayCanvas.height);
}

function drawZoomBox() {
    if (!state.zoomBoxActive) {
        clearOverlay();
        return;
    }
    clearOverlay();
    const x = Math.min(state.zoomStartX, state.zoomCurrentX);
    const y = Math.min(state.zoomStartY, state.zoomCurrentY);
    const width = Math.abs(state.zoomCurrentX - state.zoomStartX);
    const height = Math.abs(state.zoomCurrentY - state.zoomStartY);
    if (width < 4 || height < 4) {
        return;
    }
    overlayCtx.save();
    overlayCtx.lineWidth = 2;
    overlayCtx.setLineDash([6, 4]);
    overlayCtx.strokeStyle = 'rgba(125, 211, 252, 0.9)';
    overlayCtx.fillStyle = 'rgba(125, 211, 252, 0.15)';
    overlayCtx.strokeRect(x + 1, y + 1, width - 2, height - 2);
    overlayCtx.setLineDash([]);
    overlayCtx.fillRect(x, y, width, height);
    overlayCtx.restore();
}

function getCanvasCoords(event) {
    const dpr = window.devicePixelRatio || 1;
    return {
        x: event.offsetX * dpr,
        y: event.offsetY * dpr,
    };
}

function setZoomBoxEnabled(enabled) {
    state.zoomBoxEnabled = enabled;
    zoomBoxBtn.classList.toggle('active', enabled);
    if (!enabled) {
        resetZoomBoxSelection();
    }
}

function resetZoomBoxSelection() {
    state.zoomBoxActive = false;
    clearOverlay();
}

function deviceToComplex(px, py) {
    const spanX = state.scale;
    const spanY = spanX * (canvas.height / canvas.width);
    const left = state.centerX - spanX / 2;
    const top = state.centerY + spanY / 2;
    const worldX = left + (px / canvas.width) * spanX;
    const worldY = top - (py / canvas.height) * spanY;
    return { x: worldX, y: worldY };
}

function applyZoomBoxSelection() {
    const width = Math.abs(state.zoomCurrentX - state.zoomStartX);
    const height = Math.abs(state.zoomCurrentY - state.zoomStartY);
    if (width < 10 || height < 10) {
        resetZoomBoxSelection();
        return;
    }

    const start = deviceToComplex(state.zoomStartX, state.zoomStartY);
    const end = deviceToComplex(state.zoomCurrentX, state.zoomCurrentY);
    const xMin = Math.min(start.x, end.x);
    const xMax = Math.max(start.x, end.x);
    const yMin = Math.min(start.y, end.y);
    const yMax = Math.max(start.y, end.y);
    const centerX = (xMin + xMax) / 2;
    const centerY = (yMin + yMax) / 2;
    const worldWidth = xMax - xMin;
    const worldHeight = yMax - yMin;
    const newScale = Math.max(worldWidth, worldHeight * (canvas.width / canvas.height));
    if (!Number.isFinite(newScale) || newScale <= 0) {
        resetZoomBoxSelection();
        return;
    }

    state.centerX = centerX;
    state.centerY = centerY;
    state.scale = newScale;
    resetZoomBoxSelection();
    queueRender();
}

function handlePointerDown(event) {
    if (state.zoomBoxEnabled && event.button === 0) {
        const coords = getCanvasCoords(event);
        state.zoomBoxActive = true;
        state.zoomStartX = coords.x;
        state.zoomStartY = coords.y;
        state.zoomCurrentX = coords.x;
        state.zoomCurrentY = coords.y;
        drawZoomBox();
        canvas.setPointerCapture(event.pointerId);
        return;
    }

    state.isDragging = true;
    state.dragX = event.clientX;
    state.dragY = event.clientY;
    canvas.classList.add('dragging');
    canvas.setPointerCapture(event.pointerId);
}

function handlePointerMove(event) {
    if (state.zoomBoxActive) {
        const coords = getCanvasCoords(event);
        state.zoomCurrentX = coords.x;
        state.zoomCurrentY = coords.y;
        drawZoomBox();
        return;
    }

    if (!state.isDragging) {
        return;
    }

    const dx = event.clientX - state.dragX;
    const dy = event.clientY - state.dragY;
    state.dragX = event.clientX;
    state.dragY = event.clientY;
    const dpr = window.devicePixelRatio || 1;
    const worldPerPixel = state.scale / canvas.width;
    state.centerX -= dx * dpr * worldPerPixel;
    state.centerY -= dy * dpr * worldPerPixel;
    queueRender();
}

function handlePointerUp(event) {
    if (state.zoomBoxActive) {
        const coords = getCanvasCoords(event);
        state.zoomCurrentX = coords.x;
        state.zoomCurrentY = coords.y;
        applyZoomBoxSelection();
        canvas.releasePointerCapture(event.pointerId);
        return;
    }

    if (!state.isDragging) {
        return;
    }
    state.isDragging = false;
    canvas.classList.remove('dragging');
    canvas.releasePointerCapture(event.pointerId);
}

function updateCollapseLabel() {
    if (!collapseBtn) {
        return;
    }
    const collapsed = controlsPanel.classList.contains('collapsed');
    collapseBtn.textContent = collapsed ? 'Show Controls' : 'Hide Controls';
    collapseBtn.setAttribute('aria-expanded', (!collapsed).toString());
}

function toggleControlsPanel() {
    controlsPanel.classList.toggle('collapsed');
    updateCollapseLabel();
}

function startColorCycle() {
    if (colorCycleFrameId !== null) {
        return;
    }
    const loop = (timestamp) => {
        if (!state.colorCycle) {
            colorCycleFrameId = null;
            return;
        }
        state.colorPhase = (timestamp / 5000) % (Math.PI * 2);
        queueRender();
        colorCycleFrameId = requestAnimationFrame(loop);
    };
    colorCycleFrameId = requestAnimationFrame(loop);
}

function stopColorCycle() {
    if (colorCycleFrameId !== null) {
        cancelAnimationFrame(colorCycleFrameId);
        colorCycleFrameId = null;
    }
    state.colorPhase = 0;
}

async function bootstrap() {
    await initWasm();
    wasmReady = true;
    resizeCanvas();
    queueRender();
}

window.addEventListener('resize', resizeCanvas);
canvas.addEventListener('pointerdown', handlePointerDown);
canvas.addEventListener('pointermove', handlePointerMove);
canvas.addEventListener('pointerup', handlePointerUp);
canvas.addEventListener('pointerleave', handlePointerUp);
canvas.addEventListener('wheel', (event) => {
    event.preventDefault();
    const factor = event.deltaY > 0 ? 1.15 : 0.85;
    adjustZoom(factor, event.clientX, event.clientY);
}, { passive: false });

zoomInBtn.addEventListener('click', () => adjustZoom(0.85));
zoomOutBtn.addEventListener('click', () => adjustZoom(1.15));
resetBtn.addEventListener('click', resetView);

fractalSelect.addEventListener('change', (event) => {
    state.fractal = event.target.value;
    queueRender();
});

paletteSelect.addEventListener('change', (event) => {
    state.palette = event.target.value;
    queueRender();
});

iterationsInput.addEventListener('change', (event) => {
    const value = Number(event.target.value);
    if (!Number.isFinite(value)) {
        return;
    }
    state.maxIter = Math.min(Math.max(value, 64), 4096);
    queueRender();
});

colorCycleCheckbox.addEventListener('change', (event) => {
    state.colorCycle = event.target.checked;
    if (state.colorCycle) {
        startColorCycle();
    } else {
        stopColorCycle();
        queueRender();
    }
});

zoomBoxBtn.addEventListener('click', () => setZoomBoxEnabled(!state.zoomBoxEnabled));

collapseBtn.addEventListener('click', toggleControlsPanel);

bootstrap().catch((error) => {
    console.error('Failed to initialize WASM', error);
    alert('Unable to load the Rust WebAssembly module. Check console for details.');
});

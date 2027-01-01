// Pictures of the authentic PolyTrack car in car3d.js: one for each leaderboard row, and a turntable on the player sheet.
import * as THREE from './three.module.min.js?v=ASSET_VERSION';
import { makeCar, addSunlight, openGraphics, loadCarAssets } from './car3d.js?v=ASSET_VERSION';

const REST = 0.92;          // how far the car is turned toward you, in radians. 0 points it straight at the camera.
const KEEP = 300;           // finished pictures to remember
const taken = new Map();
let studio = null;
let ready = false;
let loading = null;

function ensureReady() {
    if (ready) return Promise.resolve();
    if (!loading) {
        studio ??= openStudio();
        loading = loadCarAssets().then(() => { ready = true; });
    }
    return loading;
}

function openStudio() {
    const renderer = openGraphics();
    renderer.domElement.addEventListener('webglcontextlost', () => { studio = null; });
    const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(17, 1, 1, 60);
    const sun = addSunlight(scene, new THREE.Vector3(-3, 9, 5), 512);
    Object.assign(sun.shadow.camera, { left: -3.5, right: 3.5, top: 3.5, bottom: -3.5, near: 1, far: 20 });
    sun.shadow.bias = -0.001; sun.shadow.normalBias = 0.03;
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(20, 20).rotateX(-Math.PI / 2), new THREE.ShadowMaterial({ color: '#0d1e30', opacity: 0.83 }));
    floor.receiveShadow = true;
    scene.add(floor);
    return { renderer, scene, camera };
}

// Draws a car onto an ordinary canvas. The camera backs off until the whole car fits, whichever way it points.
function shoot(canvas, car, turn, tilt = 0.36) {
    const { renderer, scene, camera } = studio ??= openStudio(), { width, height } = canvas;
    if (!width || !height) return;
    renderer.setSize(width, height, false);
    camera.aspect = width / height;
    const distance = Math.max(4.4 / camera.aspect, 2.5) / 2 / Math.tan(camera.fov * Math.PI / 360), middle = 0.42;
    camera.position.set(0, middle + Math.sin(tilt) * distance, Math.cos(tilt) * distance);
    camera.lookAt(0, middle, 0);
    camera.updateProjectionMatrix();
    car.rotation.y = turn;
    scene.add(car);
    renderer.render(scene, camera);
    scene.remove(car);
    const pen = canvas.getContext('2d');
    pen.clearRect(0, 0, width, height);
    pen.drawImage(renderer.domElement, 0, 0);
}

// Fills a list of canvases, a few per frame so the page never stalls. Ones that left the page are skipped.
// All three functions below throw right away when there's no 3D, so the caller can put a flat drawing there.
let waiting = 0;
const queue = [];
export function takePictures(jobs) {
    ensureReady().then(() => {
        queue.push(...jobs.filter(({ canvas, paint }) => {
            const key = `${canvas.width}x${canvas.height}${JSON.stringify(paint)}`, done = taken.get(key);
            if (done) canvas.getContext('2d').drawImage(done, 0, 0);
            canvas.dataset.key = key;
            return !done;
        }));
        waiting ||= requestAnimationFrame(work);
    }).catch(() => {});
}
function work() {
    waiting = 0;
    const start = performance.now();
    while (queue.length && performance.now() - start < 9) {
        const { canvas, paint } = queue.shift();
        if (!canvas.isConnected) continue;
        const car = makeCar(paint, 256);
        car.userData.roll(0, 0.3);
        shoot(canvas, car, REST);
        car.userData.dispose();
        const copy = Object.assign(document.createElement('canvas'), { width: canvas.width, height: canvas.height });
        copy.getContext('2d').drawImage(canvas, 0, 0);
        taken.set(canvas.dataset.key, copy);
        if (taken.size > KEEP) taken.delete(taken.keys().next().value);
    }
    if (queue.length) waiting = requestAnimationFrame(work);
}

// A small car facing left, for the toys on How it works. Call the result with a distance to roll it there.
export function driver(canvas, paint) {
    let car = null, lastDistance = 0;
    const render = distance => {
        lastDistance = distance;
        if (!car || !canvas.isConnected) return;
        car.userData.roll(-distance);
        shoot(canvas, car, -1.15, 0.3);
    };
    ensureReady().then(() => {
        if (!canvas.isConnected) return;
        car = makeCar(paint, 256);
        render(lastDistance);
    }).catch(() => {});
    return render;
}

// The car on the player sheet. It swings round once as it arrives, then it's yours to drag.
export function turntable(canvas, paint, spin) {
    let car = null, turn = REST, push = 0, held = null, frame = 0, start = 0;
    const draw = now => {
        frame = 0;
        if (!canvas.isConnected) return car?.userData.dispose();
        if (!car) return;
        start ||= now;
        const t = spin ? Math.min(1, (now - start) / 1300) : 1;
        if (!held) { turn += push; push *= 0.94; }
        car.userData.roll(turn * 2, 0.3);
        shoot(canvas, car, turn - (1 - t) ** 3 * 2.6);
        if (t < 1 || held || Math.abs(push) > 0.001) wake();
    };
    const wake = () => { frame ||= requestAnimationFrame(draw); };
    canvas.addEventListener('pointerdown', event => { held = event.clientX; push = 0; canvas.setPointerCapture(event.pointerId); wake(); });
    canvas.addEventListener('pointermove', event => {
        if (held === null) return;
        push = (event.clientX - held) * 0.011;
        turn += push;
        held = event.clientX;
        wake();
    });
    for (const type of ['pointerup', 'pointercancel']) canvas.addEventListener(type, () => { held = null; wake(); });
    ensureReady().then(() => {
        if (!canvas.isConnected) return;
        car = makeCar(paint, 1024);
        draw(performance.now());
    }).catch(() => {});
}

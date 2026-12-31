// The 3D road at the top of the Rankings page. The track is built from the pieces listed in ROUTES.
// road-flat.js draws the same rows as a flat road and takes over when a browser can't do 3D.
import * as THREE from './three.module.min.js?v=ASSET_VERSION';
import { makeCar, addSunlight, openGraphics, CAR_LENGTH, DAYLIGHT } from './car3d.js?v=ASSET_VERSION';

// PolyTrack's own colors, as they look on level ground in daylight.
const COLOR = { road: '#617284', barrier: '#15181f', under: '#2a303a', red: '#d12929', white: '#f4f4f4', yellow: '#e2c026', navy: '#28346a', navyTop: '#334b77', pillar: '#4a5666' };
const LANE = 2.15;           // lane width in car units (about a meter)
const RUNOUT = 7;            // road after the finish line
const LEAD_IN = 104;         // road before the last parked car, most of it off the screen
const SHIFT = 7.6;           // how far a loop moves the road sideways

/* ---------- Laying the route ---------- */

const straight = (length, rise = 0) => ({ length, rise });
const turn = (degrees, radius, rise = 0, bank = 0) => ({ length: bend(radius, Math.abs(degrees)), degrees, radius, rise, bank });
const loop = (radius, shift) => ({ length: 2 * Math.PI * radius, loop: radius, shift, rise: 0 });
const bend = (radius, degrees) => radius * degrees * Math.PI / 180;
const ease = t => t * t * (3 - 2 * t);

// Lays pieces end to end and returns the road as evenly spaced points, each with its direction, up and right.
function layRoute(from, pieces) {
    const raw = [];
    let position = new THREE.Vector3(...from), angle = 0, looped = 0;
    for (const piece of pieces) {
        const steps = Math.max(2, Math.ceil(piece.length / 0.25));
        const forward = new THREE.Vector3(Math.cos(angle), 0, -Math.sin(angle));
        const right = new THREE.Vector3(Math.sin(angle), 0, Math.cos(angle));
        const side = Math.sign(piece.degrees || 0);     // 1 turns left, -1 turns right
        const sweep = (piece.degrees || 0) * Math.PI / 180;
        const place = t => {
            const point = position.clone(), up = new THREE.Vector3(0, 1, 0);
            if (piece.loop) {
                const round = t * 2 * Math.PI;
                point.addScaledVector(forward, piece.loop * Math.sin(round)).addScaledVector(right, piece.shift * ease(t));
                point.y += piece.loop * (1 - Math.cos(round));
                up.set(0, Math.cos(round), 0).addScaledVector(forward, -Math.sin(round));
            } else if (piece.radius) {
                const turned = Math.abs(sweep) * t;
                point.addScaledVector(forward, piece.radius * Math.sin(turned)).addScaledVector(right, -side * piece.radius * (1 - Math.cos(turned)));
                const inward = new THREE.Vector3(Math.sin(angle + sweep * t), 0, Math.cos(angle + sweep * t)).multiplyScalar(-side);
                up.addScaledVector(inward, Math.tan(piece.bank) * ease(Math.min(1, t * 4, (1 - t) * 4)));
            } else point.addScaledVector(forward, piece.length * t);
            point.y += piece.rise * ease(t);
            if (piece.loop) looped = ease(t);
            return { point, up, narrow: piece.loop ? ease(Math.min(1, t * 5, (1 - t) * 5)) : 0, looped };
        };
        for (let step = raw.length ? 1 : 0; step <= steps; step++) raw.push(place(step / steps));
        position = raw.at(-1).point.clone();
        angle += sweep;
    }
    let length = 0;
    raw.forEach((entry, index) => { if (index) length += entry.point.distanceTo(raw[index - 1].point); entry.along = length; });
    const between = along => {
        let low = 0, high = raw.length - 1;
        while (high - low > 1) { const middle = low + high >> 1; if (raw[middle].along <= along) low = middle; else high = middle; }
        const a = raw[low], b = raw[high], mix = Math.min(1, Math.max(0, (along - a.along) / (b.along - a.along || 1)));
        const forward = b.point.clone().sub(a.point).normalize();
        const up = a.up.clone().lerp(b.up, mix);
        up.addScaledVector(forward, -up.dot(forward)).normalize();
        return { point: a.point.clone().lerp(b.point, mix), forward, up, right: forward.clone().cross(up), narrow: a.narrow + (b.narrow - a.narrow) * mix, looped: a.looped + (b.looped - a.looped) * mix };
    };
    return { length, at: along => between(Math.min(length, Math.max(0, along))) };
}

// Wide screens: in from the left, round the far turn and back to a finish under the headline.
// The loop goes before or after the far turn, wherever nobody is parked. With no room for one, an S-bend goes there instead.
// `home` is the last straight. It's shorter after the S-bend, which already covers some of that distance.
const wideRoute = ({ size, near, home } = { home: 35 }) => [
    straight(118), straight(13, 2.2), straight(13, -2.2),
    ...(size && near ? [straight(29), loop(size, -SHIFT), straight(4)] : [straight(33)]),
    turn(180, 10, 3.2, 0.32),
    ...(size && near ? [] : size ? [straight(2), loop(size, SHIFT), straight(2)] : [turn(-35, 21), turn(35, 21)]),
    turn(-10, 60, 0.9), turn(10, 60, 0.9), straight(home, 0.5),
];
// Phones: a climb with three hairpins, and room for ten cars.
const tallRoute = () => [straight(66), turn(180, 6.2, 2.2, 0.25), straight(12, 0.6), turn(-180, 6.2, 2.2, 0.25), straight(12, 0.6), turn(180, 6.2, 2.2, 0.25), straight(16, 0.6)];

// view: units across the screen. tilt and distance: where the camera is. leadIn: road before the last parked car.
// lanes: the usual width of the road. most: the widest it can get before the turns are too tight for it.
const ROUTES = {
    wide: { view: 112, tilt: 38, distance: 160, lanes: 4, most: 6, from: [-144, 0.35, 11], pieces: wideRoute, leadIn: LEAD_IN },
    tall: { view: 36, tilt: 42, distance: 105, lanes: 3, most: 4, from: [-60, 0.35, 18.6], pieces: tallRoute, leadIn: 47 },
};

// The biggest loop that fits where no car is parked. `back` is how far behind the leader each car is, from 0 to 1.
function findLoop(back) {
    for (let size = 7; size >= 4.8; size -= 0.3) for (const home of [60, 57, 54, 51, 63, 48]) for (const near of [false, true]) {
        const pieces = wideRoute({ size, near, home }), length = pieces.reduce((sum, piece) => sum + piece.length, 0.8);
        const after = pieces.slice(pieces.findIndex(piece => piece.loop) + 1).reduce((sum, piece) => sum + piece.length, 0);
        const usable = length - RUNOUT - 2 - LEAD_IN, end = after - RUNOUT, start = end + 2 * Math.PI * size;
        if (back.every(share => share * usable + CAR_LENGTH + 0.6 < end || share * usable > start + 0.6)) return { size, near, home };
    }
}

/* ---------- Building the track ---------- */

// The paint that shows up as this color once the daylight is on it.
const paintFor = seen => { const { r, g, b } = new THREE.Color(seen); return { r: r / DAYLIGHT.r, g: g / DAYLIGHT.g, b: b / DAYLIGHT.b }; };

// Collects flat-colored faces and turns them into one mesh.
class Faces {
    constructor() { this.points = []; this.colors = []; this.normals = []; }
    quad(a, b, c, d, color, normals = null) {
        const tint = paintFor(color), flat = b.clone().sub(a).cross(c.clone().sub(a)).normalize();
        for (const index of [0, 1, 2, 0, 2, 3]) {
            const point = [a, b, c, d][index], normal = normals ? normals[index] : flat;
            this.points.push(point.x, point.y, point.z); this.colors.push(tint.r, tint.g, tint.b); this.normals.push(normal.x, normal.y, normal.z);
        }
    }
    // A box set on a frame: center, size across (right), up and along (forward).
    box(center, { right, up, forward }, [width, height, depth], color, topColor = color) {
        const corner = (i, j, k) => center.clone().addScaledVector(right, i * width / 2).addScaledVector(up, j * height / 2).addScaledVector(forward, k * depth / 2);
        const [a, b, c, d, e, f, g, h] = [corner(-1, -1, 1), corner(1, -1, 1), corner(1, 1, 1), corner(-1, 1, 1), corner(-1, -1, -1), corner(1, -1, -1), corner(1, 1, -1), corner(-1, 1, -1)];
        this.quad(d, c, b, a, color); this.quad(g, h, e, f, color); this.quad(c, g, f, b, color); this.quad(h, d, a, e, color); this.quad(h, g, c, d, topColor); this.quad(a, b, f, e, color);
    }
    mesh() {
        const shape = new THREE.BufferGeometry();
        shape.setAttribute('position', new THREE.Float32BufferAttribute(this.points, 3));
        shape.setAttribute('color', new THREE.Float32BufferAttribute(this.colors, 3));
        shape.setAttribute('normal', new THREE.Float32BufferAttribute(this.normals, 3));
        const mesh = new THREE.Mesh(shape, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.8, side: THREE.DoubleSide }));
        mesh.castShadow = mesh.receiveShadow = true;
        return mesh;
    }
}

const WORLD = { right: new THREE.Vector3(1, 0, 0), up: new THREE.Vector3(0, 1, 0), forward: new THREE.Vector3(0, 0, 1) };

const PLATE = [5.2, 2.1];     // width and height of a sign
function sign(text) {
    const canvas = document.createElement('canvas');
    canvas.width = 256; canvas.height = 104;
    const pen = canvas.getContext('2d');
    pen.fillStyle = COLOR.yellow; pen.fillRect(0, 0, 256, 104);
    pen.fillStyle = '#161c2d'; pen.font = '800 82px Overpass, sans-serif'; pen.textAlign = 'center'; pen.textBaseline = 'middle';
    pen.fillText(text, 128, 58);
    const texture = new THREE.CanvasTexture(canvas);
    texture.anisotropy = 8;
    const plate = new THREE.Mesh(new THREE.PlaneGeometry(...PLATE), new THREE.MeshBasicMaterial({ map: texture, side: THREE.DoubleSide }));
    plate.castShadow = true;
    return plate;
}

const spot = (frame, across, high) => frame.point.clone().addScaledVector(frame.right, across).addScaledVector(frame.up, high);

function buildTrack(route, width, finishAt, marks, tilt) {
    const track = new THREE.Group(), faces = new Faces(), half = width(route.at(finishAt));
    // The road's cross-section, left half: how far across (from the edge or the middle), how high, and the color between points.
    const slice = frame => {
        const edge = width(frame);
        const points = [[edge - 0.55, 0.02], [edge, 0.02], [edge, 0.5], [edge + 0.45, 0.5], [edge + 0.45, -0.45]];
        return { frame, left: points.map(([x, y]) => spot(frame, -x, y)), right: points.map(([x, y]) => spot(frame, x, y)) };
    };
    const count = Math.ceil(route.length);
    let last = slice(route.at(0));
    for (let step = 1; step <= count; step++) {
        const next = slice(route.at(step * route.length / count));
        const kerb = Math.floor((step - 1) / 2) % 2 ? COLOR.red : COLOR.white;
        faces.quad(last.left[0], last.right[0], next.right[0], next.left[0], COLOR.road, [last.frame.up, last.frame.up, next.frame.up, next.frame.up]);
        for (const side of ['left', 'right']) [kerb, COLOR.barrier, COLOR.barrier, COLOR.barrier].forEach((color, index) => faces.quad(last[side][index], last[side][index + 1], next[side][index + 1], next[side][index], color));
        faces.quad(last.left[4], last.right[4], next.right[4], next.left[4], COLOR.under);
        last = next;
    }
    faces.box(spot(last.frame, 0, 0.1), last.frame, [2 * half + 0.9, 1.1, 0.5], COLOR.barrier);

    // Pillars under the raised parts, and navy blocks under the finish.
    const ground = (point, size, top, color, topColor) => faces.box(new THREE.Vector3(point.x, top / 2, point.z), WORLD, [size, top, size], color, topColor);
    for (let along = 4; along < finishAt - 8; along += 11) {
        const frame = route.at(along);
        if (frame.point.y > 1.6 && frame.up.y > 0.8 && !frame.narrow) for (const side of [-1, 1]) {
            const top = spot(frame, side * (width(frame) - 1.4), -0.6);
            if (top.y > 0.8) ground(top, 0.9, top.y, COLOR.pillar);
        }
    }
    const end = route.at(finishAt + RUNOUT / 2 - 1.5), deck = end.point.y - 0.5;
    faces.box(end.point.clone().setY(deck / 2), { ...end, up: WORLD.up }, [2 * half + 3.4, deck, RUNOUT + 7], COLOR.navy, COLOR.navyTop);

    // Yellow checkpoint gates every 500 points, each with its number on the far side.
    const gate = (along, color, high, thick) => {
        const frame = route.at(along), edge = width(frame) + 0.22;
        for (const side of [-1, 1]) faces.box(spot(frame, side * edge, high / 2), frame, [0.22, high, 0.22], COLOR.barrier);
        faces.box(spot(frame, 0, high), frame, [2 * edge + 0.3, thick, thick], color);
        return { frame, edge };
    };
    const signs = [];
    for (const { along, text } of marks) {
        const line = route.at(along);
        faces.box(spot(line, 0, 0.03), line, [2 * width(line) - 1.1, 0.03, 0.5], COLOR.yellow);
        if (line.narrow) continue;      // no room for a gate inside the loop
        const { frame, edge } = gate(along, COLOR.yellow, 3.1, 0.34);
        const far = frame.right.z < 0 ? 1 : -1, plate = sign(text);
        plate.position.copy(spot(frame, far * edge, 4.1));
        plate.rotation.x = -tilt * 0.6;
        track.add(plate);
        signs.push(plate);
    }

    // Checkered line and a red gate at the finish.
    const square = 2 * (half - 0.55) / 12;
    for (let row = 0; row < 2; row++) for (let step = 0; step < 12; step++) {
        faces.box(spot(route.at(finishAt + (row + 0.5) * square), -half + 0.55 + (step + 0.5) * square, 0.03), route.at(finishAt), [square, 0.03, square], (row + step) % 2 ? COLOR.white : COLOR.barrier);
    }
    gate(finishAt + square, COLOR.red, 4.6, 0.5);
    track.add(faces.mesh());
    return { track, signs };
}

/* ---------- The scene ---------- */

// stage: the element to fill. list: an <ol> for the links. keepClear: boxes that name tags must stay out of.
export async function createRoad({ stage, list, keepClear, packLanes, still }) {
    const renderer = openGraphics();
    renderer.shadowMap.autoUpdate = false;
    const canvas = renderer.domElement;
    canvas.className = 'road-canvas';
    canvas.setAttribute('aria-hidden', 'true');
    stage.prepend(canvas);
    await Promise.all(['800 82px Overpass', '700 14px Overpass'].map(font => document.fonts.load(font)));

    const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(20, 1, 10, 900);
    const sun = addSunlight(scene, new THREE.Vector3(-34, 78, 46), stage.clientWidth < 700 ? 2048 : 4096);
    sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.05;
    const grass = new THREE.Mesh(new THREE.PlaneGeometry(900, 900).rotateX(-Math.PI / 2), new THREE.ShadowMaterial({ color: '#092024', opacity: 0.83 }));
    grass.receiveShadow = true;
    scene.add(grass);

    const cars = new Map();
    let rows = [], route = null, track = null, signs = [], width = null, layout = '', finishAt = 0, spec = null, size = 1, frameWanted = 0;
    const look = { yaw: 0, tilt: 0, wantYaw: 0, wantTilt: 0 };

    const drop = object => object.traverse(part => { part.geometry?.dispose(); if (part.material) { part.material.map?.dispose(); part.material.dispose(); } });

    // Picks the route for this screen and fits the road to these rows.
    function plan() {
        spec = stage.clientWidth < 700 ? ROUTES.tall : ROUTES.wide;
        const lead = rows[0].rating, spread = Math.max(1, lead - rows.at(-1).rating), back = rows.map(row => (lead - row.rating) / spread);
        const gap = spec === ROUTES.wide ? findLoop(back) : undefined;
        route = layRoute(spec.from, spec.pieces(gap));
        finishAt = route.length - RUNOUT;
        const scale = finishAt - 2 - spec.leadIn;
        rows.forEach((row, index) => { row.along = finishAt - 0.4 - CAR_LENGTH / 2 - back[index] * scale; });

        // The road is as wide as its busiest spot needs. Nobody parks in the loop, so it can change width there.
        // When a pack won't fit side by side, everyone gets a smaller car.
        const after = rows.filter(row => route.at(row.along).looped > 0.5), before = rows.filter(row => !after.includes(row));
        const pack = () => [before, after].map(group => ({ group, ...packLanes(group.map(row => finishAt - row.along), CAR_LENGTH * size, 0.6 * size) }));
        size = 1;
        let packed = pack();
        while (size > 0.6 && packed.some(({ count }) => count * size > spec.most)) { size -= 0.08; packed = pack(); }
        const halves = packed.map(({ group, count, lanes }) => {
            if (!group.length) return 0;
            const order = { 2: [0, 1], 3: [1, 0, 2], 4: [1, 3, 0, 2], 5: [2, 0, 4, 1, 3], 6: [2, 5, 1, 4, 0, 3], 7: [3, 1, 5, 0, 4, 2, 6] }[count] || lanes.map((_, index) => index);
            const lane = LANE * Math.min(size, spec.most / count);
            group.forEach((row, index) => { row.across = (order[lanes[index]] + 0.5 - count / 2) * lane; });
            return Math.max(spec.lanes * LANE, count * lane) / 2 + 0.95;
        });
        width = frame => {
            const half = halves[0] + (halves[1] || halves[0]) * frame.looped - halves[0] * frame.looped;
            return half - frame.narrow * Math.max(0, half - 3.2);
        };
        const marks = [];
        for (let mark = Math.ceil(rows.at(-1).rating / 500) * 500; mark < lead - spread * 0.02; mark += 500) marks.push({ along: finishAt - 0.4 - (lead - mark) / spread * scale, text: mark.toLocaleString('en-US') });
        const key = JSON.stringify([spec.view, gap, halves, marks.map(mark => [Math.round(mark.along * 5), mark.text])]);
        if (key !== layout) {
            if (track) { scene.remove(track); drop(track); }
            ({ track, signs } = buildTrack(route, width, finishAt, marks, spec.tilt * Math.PI / 180));
            scene.add(track);
            layout = key;
        }
    }

    // Fits the canvas to the track. The finish gate sits just under the text, whatever the text's height.
    let unit = 1;
    function fit() {
        const across = stage.clientWidth, text = parseFloat(getComputedStyle(stage).getPropertyValue('--text-height')) || 0;
        const tilt = spec.tilt * Math.PI / 180;
        unit = Math.min(14.5, across / spec.view);
        // How high a point appears on the screen, in units above the middle of the world.
        const rise = ({ y, z }) => (y * Math.cos(tilt) - z * Math.sin(tilt)) * spec.distance / (spec.distance - y * Math.sin(tilt) - z * Math.cos(tilt));
        const both = (along, high, out) => [-1, 1].map(side => { const frame = route.at(along); return rise(spot(frame, side * (width(frame) + out), high)); });
        const middle = Math.round(text + 14 + Math.max(...both(finishAt, 6.4, 0)) * unit);
        const height = Math.round(middle - Math.min(...both(spec.leadIn, -0.45, 0.45)) * unit + 10);
        stage.style.height = `${height}px`;
        renderer.setPixelRatio(Math.min(2, devicePixelRatio));
        renderer.setSize(across, height, false);
        camera.aspect = across / height;
        camera.fov = Math.atan(height / unit / 2 / spec.distance) * 360 / Math.PI;
        // Slide the picture so the middle of the world lands where we want it, without bending the perspective.
        camera.setViewOffset(across, height, 0, height / 2 - middle, across, height);
        const reach = spec === ROUTES.wide ? 75 : 34;
        Object.assign(sun.shadow.camera, { left: -reach, right: reach, top: reach * 0.7, bottom: -reach * 0.7, near: 1, far: 220 });
        sun.shadow.camera.updateProjectionMatrix();
        renderer.shadowMap.needsUpdate = true;
    }

    function aim() {
        const tilt = spec.tilt * Math.PI / 180 + look.tilt, yaw = look.yaw;
        camera.position.set(Math.sin(yaw) * Math.cos(tilt), Math.sin(tilt), Math.cos(yaw) * Math.cos(tilt)).multiplyScalar(spec.distance);
        camera.lookAt(0, 0, 0);
        camera.updateMatrixWorld();
    }

    const matrix = new THREE.Matrix4(), left = new THREE.Vector3();
    function park(entry, along, across, scale) {
        const frame = route.at(along), squeeze = 1 - frame.narrow * 0.45;
        entry.car.position.copy(frame.point).addScaledVector(frame.right, across * squeeze).addScaledVector(frame.up, 0.03);
        entry.car.quaternion.setFromRotationMatrix(matrix.makeBasis(left.copy(frame.right).negate(), frame.up, frame.forward));
        const ahead = route.at(along + 1.4).forward;
        entry.car.userData.roll(along, Math.max(-0.5, Math.min(0.5, -ahead.dot(frame.right) * 1.8)));
        entry.car.scale.setScalar(scale);
        entry.along = along; entry.across = across; entry.scale = scale;
    }

    const at = new THREE.Vector3();
    const onScreen = point => { point.project(camera); return { x: (point.x + 1) / 2 * stage.clientWidth, y: (1 - point.y) / 2 * stage.clientHeight }; };
    function moveLinks() {
        for (const row of rows) {
            const entry = cars.get(row.key);
            Object.assign(entry, onScreen(at.set(0, 0.7, 0).applyMatrix4(entry.car.matrixWorld)));
            entry.link.style.transform = `translate(${entry.x.toFixed(1)}px, ${entry.y.toFixed(1)}px)`;
            if (entry.sign) drawPole(entry);
        }
    }

    // The part of the screen a sign covers.
    const boxOf = plate => {
        const [a, b] = [-0.5, 0.5].map(side => onScreen(plate.localToWorld(at.set(side * PLATE[0], -side * PLATE[1], 0))));
        return { left: a.x, right: b.x, top: a.y, bottom: b.y };
    };
    // A pole is two borders with a gap between them. A sign in its way sits in the gap, so its number stays readable.
    function drawPole({ link, y, up, lift, sign }) {
        const top = up ? y - lift : y, box = sign && boxOf(sign);
        const above = box ? Math.max(0, box.top - top) : lift, under = box ? Math.max(0, top + lift - box.bottom) : 0;
        link.firstChild.style.borderWidth = `${above.toFixed(1)}px 0 ${under.toFixed(1)}px`;
    }

    // Split overlapping tap targets halfway between the cars. Otherwise the last link
    // in the list can cover a neighbor's cockpit, especially on a small screen.
    function fitTargets(spots) {
        for (const car of spots) {
            const inset = [0, 0, 0, 0];
            for (const other of spots) {
                const dx = other.x - car.x, dy = other.y - car.y;
                if (other === car || Math.abs(dx) >= 46 || Math.abs(dy) >= 30) continue;
                const across = Math.abs(dx) / 46 > Math.abs(dy) / 30;
                const side = across ? (dx > 0 ? 1 : 3) : (dy > 0 ? 2 : 0);
                const cut = across ? 23 - Math.abs(dx) / 2 : 15 - Math.abs(dy) / 2;
                inset[side] = Math.max(inset[side], cut);
            }
            car.link.style.setProperty('--hit-area', 'inset(' + inset.map(value => value.toFixed(2) + 'px').join(' ') + ')');
        }
    }

    // Tags stand on thin poles above or below their car. The best rank picks first, but tries to leave its neighbors room.
    // Whoever is left without a spot shows their name on hover or focus.
    function placeTags() {
        const frame = stage.getBoundingClientRect(), across = stage.clientWidth, height = stage.clientHeight;
        const hit = (a, b, room = 0) => a.left < b.right + room && a.right > b.left - room && a.top < b.bottom + room && a.bottom > b.top - room;
        const text = keepClear().map(box => ({ left: box.left - frame.left, right: box.right - frame.left, top: box.top - frame.top, bottom: box.bottom - frame.top }));
        const plates = signs.map(boxOf);
        const spots = rows.map(row => cars.get(row.key)), sizes = spots.map(({ tag }) => [tag.offsetWidth, tag.offsetHeight]);
        fitTargets(spots);
        const bodies = spots.map(({ x, y }) => ({ left: x - 21, right: x + 21, top: y - 13, bottom: y + 13 })), taken = [];
        spots.forEach((entry, index) => {
            const { link, tag, x, y } = entry, [wide, tall] = sizes[index], waiting = spots.slice(index + 1);
            let best = null;
            for (const lift of [18, 34, 50, 66, 82, 98, 114]) for (const up of [true, false]) for (const lean of [0, 0.25, 0.5, 0.75, 1]) {
                const box = { left: x - 7 - lean * (wide - 14), top: up ? y - lift - tall : y + lift };
                box.right = box.left + wide; box.bottom = box.top + tall;
                const pole = { left: x - 1, right: x + 1, top: up ? box.bottom : y, bottom: up ? y : box.top };
                if (box.left < 6 || box.right > across - 6 || box.top < 4 || box.bottom > height - 2) continue;
                if (text.some(other => hit(box, other, 5) || hit(pole, other)) || plates.some(other => hit(box, other, 5)) || bodies.some(other => hit(box, other, 1))) continue;
                if (taken.some(other => hit(box, other.box, 4) || hit(box, other.pole, 3) || hit(pole, other.box, 3))) continue;
                const crossed = signs.filter((_, sign) => hit(pole, plates[sign]));
                if (crossed.length > 1) continue;
                // Short poles are best. Standing in a neighbor's way or going behind a sign costs extra.
                const walled = waiting.filter(other => other.x > box.left - 4 && other.x < box.right + 4 && (up ? other.y - box.bottom : box.top - other.y) > 0 && Math.abs(other.y - y) < 60).length;
                const cost = lift + (up ? 0 : 6) + lean * 4 + walled * 22 + (crossed.length ? 70 : 0);
                if (!best || cost < best.cost) best = { box, pole, up, lift, cost, sign: crossed[0] };
            }
            const pick = best || { up: true, lift: 18, box: { left: Math.max(6, Math.min(across - 6 - wide, x - wide / 2)) } };
            if (best) taken.push(best);
            link.classList.toggle('quiet', !best);
            tag.style.transform = `translate(${(pick.box.left - x).toFixed(1)}px, ${pick.up ? -pick.lift - tall : pick.lift}px)`;
            link.style.setProperty('--pole', `${pick.lift}px`);
            link.classList.toggle('below', !pick.up);
            Object.assign(entry, { up: pick.up, lift: pick.lift, sign: pick.sign });
            drawPole(entry);
        });
    }

    let drive = null;
    function draw(now) {
        frameWanted = 0;
        let busy = false;
        if (drive) {
            let moving = false;
            for (const row of rows) {
                const entry = cars.get(row.key), t = Math.min(1, Math.max(0, (now - drive.start - entry.wait) / entry.time));
                const eased = t < 0.5 ? 4 * t ** 3 : 1 - (2 - 2 * t) ** 3 / 2;
                park(entry, entry.from + (row.along - entry.from) * eased, entry.fromAcross + (row.across - entry.fromAcross) * ease(t), entry.fromScale + (size - entry.fromScale) * ease(t));
                if (t < 1) moving = true;
            }
            renderer.shadowMap.needsUpdate = true;
            if (moving) busy = true; else { drive = null; stage.classList.remove('driving'); }
        }
        const settle = (is, want) => { look[is] += (look[want] - look[is]) * 0.12; return Math.abs(look[want] - look[is]) > 0.0004; };
        if (settle('yaw', 'wantYaw') | settle('tilt', 'wantTilt')) busy = true;
        aim();
        scene.updateMatrixWorld();
        moveLinks();
        if (!drive && (!placed || (!busy && moved))) { placeTags(); placed = true; moved = false; }
        renderer.render(scene, camera);
        if (busy) wake();
    }
    let placed = false, moved = false;
    const wake = () => { frameWanted ||= requestAnimationFrame(draw); };

    // The view leans a little toward the pointer. Touch screens and reduced motion keep it still.
    const follow = event => {
        if (event.pointerType !== 'mouse' || still.matches) return;
        const box = stage.getBoundingClientRect();
        if (event.clientY < box.top || event.clientY > box.bottom) return;
        look.wantYaw = ((event.clientX - box.left) / box.width - 0.5) * -0.055;
        look.wantTilt = ((event.clientY - box.top) / box.height - 0.5) * 0.025;
        moved = true;
        wake();
    };
    stage.parentElement.addEventListener('pointermove', follow, { passive: true });

    return {
        show(next, animate) {
            rows = next.slice(0, stage.clientWidth < 700 ? 10 : 30);
            if (!rows.length || !stage.clientWidth) return;
            const firstTime = !cars.size;
            plan();
            fit();
            const keep = new Set(rows.map(row => row.key));
            for (const [key, entry] of cars) if (!keep.has(key)) { scene.remove(entry.car); entry.car.userData.dispose(); entry.item.remove(); cars.delete(key); }
            rows.forEach((row, index) => {
                let entry = cars.get(row.key);
                const paint = JSON.stringify(row.paint);
                if (!entry) {
                    const item = document.createElement('li');
                    item.innerHTML = '<a class="car"><i class="car-pole"></i><span class="car-tag"></span></a>';
                    entry = { item, link: item.firstChild, tag: item.querySelector('.car-tag'), along: firstTime ? 34 + (rows.length - index) * 1.2 : 40, across: row.across, scale: size };
                    cars.set(row.key, entry);
                }
                if (entry.paint !== paint) {
                    if (entry.car) { scene.remove(entry.car); entry.car.userData.dispose(); }
                    entry.car = makeCar(row.paint);
                    entry.paint = paint;
                    scene.add(entry.car);
                }
                entry.link.href = row.href;
                entry.link.dataset.rank = row.player;
                entry.link.setAttribute('aria-label', row.spoken);
                entry.tag.innerHTML = row.tag;
                if (list.children[index] !== entry.item) list.insertBefore(entry.item, list.children[index] || null);
                Object.assign(entry, { from: entry.along, fromAcross: entry.across, fromScale: entry.scale, wait: animate ? index * 14 : 0, time: animate ? 700 + 9 * Math.abs(row.along - entry.along) : 1 });
            });
            placed = false;
            stage.classList.toggle('driving', animate);
            drive = animate ? { start: performance.now() } : null;
            if (!animate) for (const row of rows) park(cars.get(row.key), row.along, row.across, size);
            renderer.shadowMap.needsUpdate = true;
            wake();
        },
        remove() {
            cancelAnimationFrame(frameWanted);
            stage.parentElement.removeEventListener('pointermove', follow);
            for (const entry of cars.values()) entry.car.userData.dispose();
            renderer.dispose();
            canvas.remove();
            list.replaceChildren();
            stage.classList.remove('driving');
            stage.style.height = '';
        },
        lost: new Promise(resolve => canvas.addEventListener('webglcontextlost', () => resolve())),
    };
}

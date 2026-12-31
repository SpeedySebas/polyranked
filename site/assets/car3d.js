// A low-poly race car drawn from the points below, painted the way PolyTrack paints its cars.
// It's our own drawing. No game models or textures are used.
import * as THREE from './three.module.min.js?v=ASSET_VERSION';

// PolyTrack multiplies paint by its sky and sun and shows the result as is, with no color management.
// That's why #ff8e00 looks yellow in the game, not orange. Doing the same keeps every car the color its driver knows.
THREE.ColorManagement.enabled = false;
const SKY = '#3b618d', GROUND = '#b2c0c3', STRENGTH = 4.7;      // the game's daylight
const SUN_HEIGHT = 0.615;                                       // its sun, from 0 at the horizon to 1 overhead
// How much red, green and blue light level ground gets. rules.js has the same numbers for the flat drawings.
export const DAYLIGHT = new THREE.Color(SKY).addScalar(SUN_HEIGHT).multiplyScalar(STRENGTH / Math.PI);

// Car space: x to the driver's left, y up from the road, z forward. One unit is about a meter.
export const CAR_LENGTH = 3.7;
const WHEELS = [[0.68, 0.35, 1.32, 0.35, 0.32], [-0.68, 0.35, 1.32, 0.35, 0.32], [0.78, 0.39, -1.46, 0.39, 0.42], [-0.78, 0.39, -1.46, 0.39, 0.42]];

/* ---------- Shape ---------- */

// The left half of the body as triangles and quads. The right half is a mirror image.
const PAINTED = [
    // nose: top, side, tip
    [[0, 0.42, 1.82], [0.13, 0.40, 1.80], [0.27, 0.62, 0.74], [0, 0.65, 0.74]],
    [[0.13, 0.40, 1.80], [0.15, 0.22, 1.78], [0.31, 0.18, 0.72], [0.27, 0.62, 0.74]],
    [[0, 0.42, 1.82], [0, 0.22, 1.80], [0.15, 0.22, 1.78], [0.13, 0.40, 1.80]],
    // deck in front of the cockpit
    [[0, 0.65, 0.74], [0.27, 0.62, 0.74], [0.25, 0.72, 0.18], [0, 0.75, 0.18]],
    // side pod: top, outer side, front, back
    [[0.27, 0.62, 0.74], [0.71, 0.53, 0.56], [0.25, 0.72, 0.18]],
    [[0.71, 0.53, 0.56], [0.67, 0.56, -0.78], [0.25, 0.72, 0.18]],
    [[0.25, 0.72, 0.18], [0.67, 0.56, -0.78], [0.27, 0.74, -0.44]],
    [[0.27, 0.74, -0.44], [0.67, 0.56, -0.78], [0.29, 0.62, -1.24]],
    [[0.71, 0.53, 0.56], [0.62, 0.18, 0.50], [0.58, 0.18, -0.74], [0.67, 0.56, -0.78]],
    [[0.27, 0.62, 0.74], [0.31, 0.18, 0.70], [0.62, 0.18, 0.50], [0.71, 0.53, 0.56]],
    [[0.67, 0.56, -0.78], [0.58, 0.18, -0.74], [0.30, 0.18, -1.24], [0.29, 0.62, -1.24]],
    // engine cover and tail
    [[0, 0.98, -0.36], [0.15, 0.96, -0.36], [0.19, 0.74, -1.24], [0, 0.76, -1.24]],
    [[0.15, 0.96, -0.36], [0.27, 0.74, -0.44], [0.29, 0.62, -1.24], [0.19, 0.74, -1.24]],
    [[0, 0.76, -1.24], [0.19, 0.74, -1.24], [0.22, 0.62, -1.84], [0, 0.63, -1.84]],
    [[0.19, 0.74, -1.24], [0.29, 0.62, -1.24], [0.28, 0.50, -1.84], [0.22, 0.62, -1.84]],
    [[0.29, 0.62, -1.24], [0.30, 0.18, -1.24], [0.28, 0.22, -1.84], [0.28, 0.50, -1.84]],
    [[0, 0.63, -1.84], [0.22, 0.62, -1.84], [0.28, 0.50, -1.84], [0.28, 0.22, -1.84], [0, 0.22, -1.84]],
];
const BLACK = [
    // cockpit glass, air intake, tail opening
    [[0, 0.755, 0.17], [0.24, 0.725, 0.17], [0.15, 0.965, -0.35], [0, 0.985, -0.35]],
    [[0.24, 0.725, 0.17], [0.26, 0.745, -0.42], [0.15, 0.965, -0.35]],
    [[0.35, 0.53, 0.735], [0.37, 0.26, 0.695], [0.58, 0.26, 0.565], [0.63, 0.47, 0.605]],
    [[0, 0.46, -1.86], [0.20, 0.46, -1.86], [0.20, 0.34, -1.86], [0, 0.34, -1.86]],
];
// Boxes: center, then size. Wings take paint, the rest is frame.
const FRONT_WING = [[0, 0.21, 1.68, 0.86, 0.05, 0.27]];
const REAR_WING = [[0, 1.0, -1.72, 1.12, 0.05, 0.3], [0.56, 0.93, -1.72, 0.04, 0.22, 0.36], [-0.56, 0.93, -1.72, 0.04, 0.22, 0.36]];
const FRAME = [
    [0.18, 0.8, -1.7, 0.04, 0.38, 0.1], [-0.18, 0.8, -1.7, 0.04, 0.38, 0.1],
    [0, 0.42, 1.4, 1.1, 0.05, 0.06], [0, 0.3, 1.24, 1.1, 0.05, 0.06], [0, 0.46, -1.38, 1.2, 0.06, 0.07], [0, 0.32, -1.54, 1.2, 0.06, 0.07],
    [0.11, 0.33, -1.93, 0.08, 0.08, 0.22], [-0.11, 0.33, -1.93, 0.08, 0.08, 0.22],
];

/* ---------- Paint ---------- */

// The paint sheet has a top view, both sides, the two wings and a column of plain colors. Nose up, driver's left on the right.
const SHEET = { top: 0, left: 0.4, right: 0.55, front: 0.7, rear: 0.8, plain: 0.9 };
const PLAIN = ['frame', 'rims', 'rubber', 'glass', 'inside'];
const NOSE = 1.9, TAIL = -1.95, WIDE = 0.75;
const along = z => (NOSE - z) / (NOSE - TAIL);
const topU = x => SHEET.top + (x + WIDE) / (2 * WIDE) * 0.4;

const everywhereBehind = z => [[WIDE, z], [WIDE, TAIL], [-WIDE, TAIL], [-WIDE, z]];
const strip = (from, to) => [[from, NOSE], [to, NOSE], [to, TAIL], [from, TAIL]];
const nose = [[-WIDE, NOSE], [WIDE, NOSE], [WIDE, 0.6], [-WIDE, 0.6]];

// One entry per PolyTrack pattern, in the game's order. Shapes are filled with the second color.
const PATTERNS = [
    { shapes: [[[-0.33, NOSE], [0.33, NOSE], [0.33, 0.74], [0.27, 0.74], [0.27, TAIL], [-0.27, TAIL], [-0.27, 0.74], [-0.33, 0.74]]] },      // stripe
    { shapes: [strip(-0.16, 0.16)] },                                                                                                         // stripe2
    { shapes: [strip(-0.11, 0.11), strip(0.15, 0.19), strip(-0.19, -0.15)] },                                                                 // stripe3
    { shapes: [strip(0.03, 0.15), strip(-0.15, -0.03)] },                                                                                     // double stripe
    { shapes: [], sills: true, front: true },                                                                                                 // edge
    { shapes: [strip(0, WIDE)], half: true },                                                                                                 // half
    { shapes: [[[0, 0.7], [WIDE, -0.12], [WIDE, TAIL], [-WIDE, TAIL], [-WIDE, -0.12]]], rear: true },                                         // arrow
    { shapes: [everywhereBehind(-0.1)], disc: [0, -0.08, 0.76], rear: true },                                                                 // circle
    { shapes: [[[WIDE, 0.62], [0.27, -0.44], [-0.27, -0.44], [-WIDE, 0.62], [-WIDE, TAIL], [WIDE, TAIL]]], rear: true },                      // horseshoe
    { shapes: [], needle: true, rear: true },                                                                                                 // needle
    { shapes: [nose, [[-WIDE, 0.6], [WIDE, 0.6], [0.1, TAIL], [-0.1, TAIL]]], front: true },                                                  // triangle
    { shapes: [nose], diamonds: true, front: true },                                                                                          // diamonds
    { shapes: [nose, [[-WIDE, 0.6], [WIDE, 0.6], [0.6, -0.3], [0.45, 0.4], [0.3, -0.3], [0.15, 0.4], [0, -0.3], [-0.15, 0.4], [-0.3, -0.3], [-0.45, 0.4], [-0.6, -0.3]]], front: true },   // zigzag
    { shapes: [nose], rings: true, front: true },                                                                                             // circles
    { shapes: [], fade: true, front: true },                                                                                                  // gradient
    { shapes: [], outline: true },                                                                                                            // outline
];

// Draws a car's paint sheet onto a canvas. Bigger sheets are for bigger pictures.
function paintSheet(paint, height) {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = height;
    const pen = canvas.getContext('2d');
    const pattern = PATTERNS[paint.pattern] || PATTERNS[0];
    const at = ([x, z]) => [topU(x) * height, along(z) * height];
    const unit = height / (NOSE - TAIL);
    const box = (from, to, color, top = 0, tall = 1) => { pen.fillStyle = color; pen.fillRect(from * height, top * height, (to - from) * height, tall * height); };
    pen.fillStyle = paint.body;
    pen.fillRect(0, 0, height, height);

    pen.save();
    pen.beginPath();
    pen.rect(0, 0, SHEET.left * height, height);
    pen.clip();
    pen.fillStyle = pen.strokeStyle = paint.stripe;
    // Across the car a unit is a little wider than along it, so round shapes are drawn squashed to match.
    const across = 0.4 * height / (2 * WIDE);
    const round = (x, z, radius) => { pen.beginPath(); pen.ellipse(...at([x, z]), radius * across, radius * unit, 0, 0, 7); };
    const area = points => { pen.beginPath(); points.forEach(point => pen.lineTo(...at(point))); pen.fill(); };
    pattern.shapes.forEach(area);
    if (pattern.disc) { round(...pattern.disc); pen.fill(); }
    if (pattern.needle) {
        pen.beginPath();
        pen.moveTo(...at([0, 1.75]));
        pen.quadraticCurveTo(...at([0.06, 0]), ...at([WIDE, -0.35]));
        pen.lineTo(...at([WIDE, TAIL]));
        pen.lineTo(...at([-WIDE, TAIL]));
        pen.lineTo(...at([-WIDE, -0.35]));
        pen.quadraticCurveTo(...at([-0.06, 0]), ...at([0, 1.75]));
        pen.fill();
    }
    if (pattern.diamonds) for (let row = 0; row < 4; row++) for (let step = -5; step <= 5; step++) {
        const x = (step + (row % 2) / 2) * 0.15, z = 0.42 - row * 0.21, size = 0.075 - row * 0.012;
        area([[x, z + size * 1.7], [x + size, z], [x, z - size * 1.7], [x - size, z]]);
    }
    if (pattern.rings) for (const [radius, strength] of [[1.6, 0.35], [1.42, 0.55], [1.24, 0.75], [1.06, 1]]) {
        pen.globalAlpha = strength; round(0.75, 1.15, radius); pen.fill(); pen.globalAlpha = 1;
    }
    if (pattern.outline) {
        pen.lineWidth = 0.05 * unit;
        const line = (...points) => { pen.beginPath(); points.forEach(point => pen.lineTo(...at(point))); pen.stroke(); };
        for (const side of [1, -1]) {
            line([0.13 * side, NOSE], [0.27 * side, 0.74], [0.71 * side, 0.56], [0.67 * side, -0.78], [0.29 * side, -1.24], [0.28 * side, TAIL]);
            line([0.27 * side, 0.74], [0.25 * side, 0.18], [0.27 * side, -0.44], [0.67 * side, -0.78]);
            line([0.71 * side, 0.56], [0.25 * side, 0.18]);
            line([0.15 * side, -0.36], [0.19 * side, -1.24], [0.22 * side, TAIL]);
        }
        line([-0.27, 0.74], [0.27, 0.74]); line([-0.25, 0.18], [0.25, 0.18]); line([-0.29, -1.24], [0.29, -1.24]);
    }
    if (pattern.fade) for (let row = 0; row < height; row++) {
        pen.globalAlpha = 1 - 0.6 * Math.min(1, Math.max(0, row / height - 0.3) / 0.65);
        pen.fillRect(0, row, SHEET.left * height, 1);
    }
    pen.restore();

    // Each side repeats the color at that edge of the top view.
    const edge = x => Math.round(topU(x) * height);
    pen.drawImage(canvas, edge(0.7), 0, 1, height, SHEET.left * height, 0, 0.15 * height, height);
    pen.drawImage(canvas, edge(-0.7) - 1, 0, 1, height, SHEET.right * height, 0, 0.15 * height, height);
    if (pattern.sills) for (const side of [SHEET.left, SHEET.right]) box(side, side + 0.06, paint.stripe);
    if (pattern.outline) for (const side of [SHEET.left, SHEET.right]) { box(side, side + 0.04, paint.stripe); box(side + 0.075, side + 0.09, paint.stripe); }

    // Wings, left half then right half.
    const wing = (from, on) => {
        box(from, from + 0.1, on ? paint.stripe : paint.body);
        if (pattern.half) box(from + 0.05, from + 0.1, paint.stripe);
        if (pattern.outline) { box(from, from + 0.1, paint.stripe, 0, 0.12); box(from, from + 0.1, paint.stripe, 0.88, 0.12); }
    };
    wing(SHEET.front, pattern.front);
    wing(SHEET.rear, pattern.rear);
    if (pattern.fade) { pen.globalAlpha = 0.4; box(SHEET.rear, SHEET.rear + 0.1, paint.stripe); pen.globalAlpha = 1; }
    const colors = { frame: paint.frame, rims: paint.rims, rubber: '#080808', glass: '#000000', inside: '#0d0d0d' };
    PLAIN.forEach((name, index) => box(SHEET.plain, 1, colors[name], index / PLAIN.length, 1 / PLAIN.length));
    return canvas;
}

/* ---------- Graphics ---------- */

// Opens a 3D canvas on a real graphics card. Without one it would crawl, so this throws and the flat drawings show instead.
let refused = null;
export function openGraphics() {
    if (refused) throw refused;
    const canvas = document.createElement('canvas'), context = canvas.getContext('webgl2', { failIfMajorPerformanceCaveat: true });
    const info = context?.getExtension('WEBGL_debug_renderer_info');
    const card = context ? `${context.getParameter(context.RENDERER)} ${info ? context.getParameter(info.UNMASKED_RENDERER_WEBGL) : ''}` : 'none';
    if (!context || /swiftshader|llvmpipe|softpipe|software|basic render/i.test(card)) {
        context?.getExtension('WEBGL_lose_context')?.loseContext();
        throw refused = new Error(`graphics card: ${card}`);
    }
    const renderer = new THREE.WebGLRenderer({ canvas, context });
    renderer.outputColorSpace = THREE.LinearSRGBColorSpace;     // no conversion, like the game
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFShadowMap;
    return renderer;
}

/* ---------- Building it ---------- */

function geometry(triangles) {
    const positions = [], uvs = [];
    for (const { points, uv } of triangles) for (const index of [0, 1, 2]) { positions.push(...points[index]); uvs.push(...uv(points[index])); }
    const result = new THREE.BufferGeometry();
    result.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    result.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    result.computeVertexNormals();
    return result;
}

const fan = points => points.slice(2).map((_, index) => [points[0], points[index + 1], points[index + 2]]);
const mirror = points => points.map(([x, y, z]) => [-x, y, z]).reverse();
const plain = name => () => [SHEET.plain + 0.06, 1 - (PLAIN.indexOf(name) + 0.5) / PLAIN.length];

function boxTriangles([x, y, z, width, height, depth], uv) {
    const [a, b, c] = [width / 2, height / 2, depth / 2];
    const corner = (i, j, k) => [x + i * a, y + j * b, z + k * c];
    const faces = [
        [[1, -1, 1], [1, -1, -1], [1, 1, -1], [1, 1, 1]], [[-1, -1, -1], [-1, -1, 1], [-1, 1, 1], [-1, 1, -1]],
        [[-1, 1, 1], [1, 1, 1], [1, 1, -1], [-1, 1, -1]], [[-1, -1, -1], [1, -1, -1], [1, -1, 1], [-1, -1, 1]],
        [[-1, -1, 1], [1, -1, 1], [1, 1, 1], [-1, 1, 1]], [[1, -1, -1], [-1, -1, -1], [-1, 1, -1], [1, 1, -1]],
    ];
    return faces.flatMap(face => fan(face.map(signs => corner(...signs)))).map(points => ({ points, uv }));
}

// Side faces read from the side strips of the paint sheet, everything else from the top view.
function paintedTriangles(points) {
    const [a, b, c] = points.map(point => new THREE.Vector3(...point));
    const normal = b.clone().sub(a).cross(c.clone().sub(a)).normalize();
    const onNose = Math.min(a.z, b.z, c.z) > 0.6 && Math.max(Math.abs(a.x), Math.abs(b.x), Math.abs(c.x)) < 0.4;
    if (Math.abs(normal.x) < 0.8 || onNose) return { points, uv: ([x, , z]) => [topU(x), 1 - along(z)] };
    const strip = normal.x > 0 ? SHEET.left : SHEET.right;
    return { points, uv: ([, y, z]) => [strip + Math.min(0.95, Math.max(0.05, y)) * 0.15, 1 - along(z)] };
}

let shapes = null;
function carShapes() {
    if (shapes) return shapes;
    const bothSides = list => list.flatMap(face => [...fan(face), ...fan(mirror(face))]);
    const wing = (strip, z) => ([x, , depth]) => [strip + 0.05 + Math.max(-0.03, Math.min(0.03, x * 0.05)), 0.5 + (depth - z)];
    // One wheel: a tire, and on each face a dark disc, a ring and five spokes.
    const circle = (radius, x, count = 14) => Array.from({ length: count }, (_, index) => [x, radius * Math.cos(index * 2 * Math.PI / count), radius * Math.sin(index * 2 * Math.PI / count)]);
    const hoop = (outer, inner, name) => outer.flatMap((point, index) => fan([point, outer[(index + 1) % outer.length], inner[(index + 1) % inner.length], inner[index]]).map(points => ({ points, uv: plain(name) })));
    const wheel = hoop(circle(1, -0.5), circle(1, 0.5), 'rubber');
    for (const side of [1, -1]) {
        const face = [hoop(circle(0.7, side * 0.5), circle(1, side * 0.5), 'rubber'), hoop(circle(0.56, side * 0.52), circle(0.72, side * 0.52), 'rims'), fan(circle(0.7, side * 0.49)).map(points => ({ points, uv: plain('inside') }))].flat();
        for (let index = 0; index < 5; index++) {
            const turn = index * Math.PI * 2 / 5, [cos, sin] = [Math.cos(turn), Math.sin(turn)];
            const spoke = [[-0.09, 0], [0.09, 0], [0.06, 0.62], [-0.06, 0.62]].map(([y, z]) => [side * 0.54, y * cos - z * sin, y * sin + z * cos]);
            face.push(...fan(spoke).map(points => ({ points, uv: plain('rims') })));
        }
        wheel.push(...face);
    }
    return shapes = {
        body: geometry([
            ...bothSides(PAINTED).map(paintedTriangles),
            ...FRONT_WING.flatMap(part => boxTriangles(part, wing(SHEET.front, 1.68))),
            ...REAR_WING.flatMap(part => boxTriangles(part, wing(SHEET.rear, -1.72))),
            ...bothSides(BLACK).map(points => ({ points, uv: plain('glass') })),
            ...FRAME.flatMap(part => boxTriangles(part, plain('frame'))),
        ]),
        wheel: geometry(wheel),
    };
}

// Builds one car. `sheet` is the paint sheet's size in pixels.
export function makeCar(paint, sheet = 128) {
    const { body, wheel } = carShapes();
    const car = new THREE.Group(), texture = new THREE.CanvasTexture(paintSheet(paint, sheet));
    texture.anisotropy = 4;
    const material = new THREE.MeshStandardMaterial({ map: texture, roughness: 0.4, flatShading: true, side: THREE.DoubleSide });
    const add = (shape, parent) => {
        const mesh = new THREE.Mesh(shape, material);
        mesh.castShadow = mesh.receiveShadow = true;
        parent.add(mesh);
        return mesh;
    };
    add(body, car);
    const wheels = WHEELS.map(([x, y, z, radius, width]) => {
        const steer = new THREE.Group(), spin = add(wheel, steer);
        steer.position.set(x, y, z);
        spin.scale.set(width, radius, radius);
        car.add(steer);
        return { steer, spin, radius, front: z > 0 };
    });
    // Turn the wheels for a distance driven and a steering angle.
    car.userData.roll = (distance, angle = 0) => {
        for (const wheel of wheels) { wheel.spin.rotation.x = distance / wheel.radius; if (wheel.front) wheel.steer.rotation.y = angle; }
    };
    car.userData.dispose = () => { texture.dispose(); material.dispose(); };
    return car;
}

// The game's sky and sun, shining from a point we choose. A higher sun is dimmed, so level ground always gets the game's amount of light.
export function addSunlight(scene, from, shadowSize) {
    const sun = new THREE.DirectionalLight('#ffffff', STRENGTH * SUN_HEIGHT * from.length() / from.y);
    sun.position.copy(from);
    sun.castShadow = true;
    sun.shadow.mapSize.setScalar(shadowSize);
    sun.shadow.intensity = 0.6;
    scene.add(new THREE.HemisphereLight(SKY, GROUND, STRENGTH), sun, sun.target);
    return sun;
}

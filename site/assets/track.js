// The tracks on the Rankings page. They're made of PolyTrack 0.6.3's own pieces, placed on the game's own grid, so they
// could be built in the game's editor too. Pieces keep the names they have in the game. road3d.js puts the cars on.
import * as THREE from './three.module.min.js?v=ASSET_VERSION';
import { mergeGeometries } from './BufferGeometryUtils.js?v=ASSET_VERSION';
import { getAssetLoader } from './car3d.js?v=ASSET_VERSION';

const TILE = 5;             // one step on the game's grid. Most pieces are four tiles long
const SURFACE = 0.21;       // height of the asphalt inside a piece
const STEP = 1.25;          // distance between the points that cars follow
const WHEELBASE = 2.9;      // from a car's front wheels to its back wheels
const UP = new THREE.Vector3(0, 1, 0);
const vector = (x, y, z) => new THREE.Vector3(x, y, z);

// Which file and model each piece comes from. The game makes some left-hand pieces by mirroring the right-hand one.
const PIECES = {
    Straight: ['road', 'Straight'],
    Checkpoint: ['road', 'Checkpoint'],
    Finish: ['road', 'Finish'],
    TurnSharp: ['road', 'TurnSharp'],
    TurnShort: ['road', 'TurnShort'],
    TurnSLeft: ['road', 'TurnS', 'mirrored'],
    SlopeUp: ['road', 'SlopeUp'],
    SlopeUpVertical: ['road', 'SlopeUpVertical'],
    SlopeUpVerticalLeftWide: ['road_wide', 'SlopeUpVerticalWide'],
    SlopeUpVerticalRightWide: ['road_wide', 'SlopeUpVerticalWide', 'mirrored'],
};

// The game's rotations: which way the piece's top faces (+Y, -Y, +X, -X, +Z, -Z), then quarter turns.
const H = Math.SQRT1_2;
const ROTATIONS = [
    [[0, 0, 0, 1], [0, H, 0, H], [0, 1, 0, 0], [0, H, 0, -H]],
    [[0, 0, 1, 0], [H, 0, H, 0], [1, 0, 0, 0], [H, 0, -H, 0]],
    [[0, 0, -H, H], [0.5, 0.5, -0.5, 0.5], [H, H, 0, 0], [0.5, 0.5, 0.5, -0.5]],
    [[0, 0, H, H], [0.5, -0.5, 0.5, 0.5], [H, -H, 0, 0], [0.5, -0.5, -0.5, -0.5]],
    [[H, 0, 0, H], [0.5, 0.5, 0.5, 0.5], [0, H, H, 0], [-0.5, 0.5, 0.5, -0.5]],
    [[-H, 0, 0, H], [-0.5, -0.5, 0.5, 0.5], [0, -H, H, 0], [0.5, -0.5, 0.5, -0.5]],
].map(axis => axis.map(turn => new THREE.Quaternion(...turn).normalize()));

// The line a car drives through each piece: where it is, which way it points and which way its roof faces.
// An unrotated piece is entered at z = 10, heading for -z.
const flat = (x, z, angle) => ({ at: vector(x, 0, z), forward: vector(Math.sin(angle), 0, -Math.cos(angle)), up: UP.clone() });
const climb = (y, z, angle) => ({ at: vector(0, y, z), forward: vector(0, Math.sin(angle), -Math.cos(angle)), up: vector(0, Math.cos(angle), Math.sin(angle)) });
const straight = { length: 20, line: s => flat(0, 10 - s, 0) };
const bend = radius => ({
    length: radius * Math.PI / 2,
    line: s => flat(radius - radius * Math.cos(s / radius), 10 - radius * Math.sin(s / radius), s / radius),
});
const S_TURN = 2 * Math.atan(20 / 60), S_RADIUS = 30 / Math.sin(S_TURN);     // 60 units long, 20 to the left
const quarterPipe = { length: 10 * Math.PI, line: s => climb(20 - 20 * Math.cos(s / 20), 10 - 20 * Math.sin(s / 20), s / 20) };
const SHAPES = {
    Straight: straight,
    Checkpoint: straight,
    Finish: straight,
    TurnSharp: bend(10),
    TurnShort: bend(30),
    TurnSLeft: {
        length: 2 * S_TURN * S_RADIUS,
        line(s) {
            const second = s > this.length / 2, angle = (second ? this.length - s : s) / S_RADIUS;
            const across = S_RADIUS - S_RADIUS * Math.cos(angle), along = S_RADIUS * Math.sin(angle);
            return second ? flat(across - 20, along - 50, -angle) : flat(-across, 10 - along, -angle);
        },
    },
    SlopeUp: { length: 20, line: s => climb(s * s / 80, 10 - s, Math.atan(s / 40)) },
    SlopeUpVertical: quarterPipe,
};

// The closest direction along the grid, for the joint between two pieces.
const squared = v => {
    const axis = ['x', 'y', 'z'].reduce((a, b) => Math.abs(v[b]) > Math.abs(v[a]) ? b : a);
    return vector(0, 0, 0).setComponent('xyz'.indexOf(axis), Math.sign(v[axis]));
};

// Lays pieces end to end. `line` collects the points that cars follow, with the distance driven to reach each one.
class Track {
    constructor(at, forward) {
        this.at = vector(...at);
        this.forward = vector(...forward);
        this.up = UP.clone();
        this.pieces = [];
        this.line = [];
        this.length = 0;
    }

    // Adds a piece, or several. With 'reverse' it's driven from its far end, which turns a climb into a drop and a right into a left.
    add(name, count = 1, direction = '') {
        const shape = SHAPES[name], reverse = direction === 'reverse';
        const point = s => {
            const spot = shape.line(reverse ? shape.length - s : s);
            if (reverse) spot.forward.negate();
            return spot;
        };
        for (; count > 0; count--) {
            const start = point(0), end = point(shape.length);
            const from = squared(start.forward), top = squared(start.up);
            const [axis, turns] = this.fit(from, top);
            const turn = ROTATIONS[axis][turns];
            const origin = this.at.clone().sub(start.at.applyQuaternion(turn));
            const tile = origin.clone().divideScalar(TILE).round();
            if (tile.clone().multiplyScalar(TILE).distanceTo(origin) > 0.01) throw new Error(`${name} doesn't fit the grid`);
            this.pieces.push([name, tile.x, tile.y, tile.z, turns, axis]);
            const steps = Math.ceil(shape.length / STEP);
            for (let i = this.line.length ? 1 : 0; i <= steps; i++) {
                const spot = point(shape.length * i / steps);
                spot.at.applyQuaternion(turn).add(origin);
                spot.forward.applyQuaternion(turn);
                spot.up.applyQuaternion(turn);
                spot.at.addScaledVector(spot.up, SURFACE);
                this.line.push({ ...spot, distance: this.length + shape.length * i / steps });
            }
            if (name === 'Finish') this.finish = this.length + shape.length / 2;
            this.length += shape.length;
            this.at = end.at.applyQuaternion(turn).add(origin).round();
            this.forward = squared(end.forward.applyQuaternion(turn));
            this.up = squared(end.up.applyQuaternion(turn));
        }
        return this;
    }

    // The rotation that carries on from the last piece.
    fit(from, top) {
        for (const [axis, turns] of ROTATIONS.entries()) {
            const found = turns.findIndex(turn => from.clone().applyQuaternion(turn).dot(this.forward) > 0.9 && top.clone().applyQuaternion(turn).dot(this.up) > 0.9);
            if (found >= 0) return [axis, found];
        }
        throw new Error('No rotation fits here');
    }

    // Leaves a gap and lands at the same height, falling as steeply as the ramp climbed.
    jump(gap) {
        const from = this.line.at(-1), side = vector(0, 0, 0).crossVectors(this.forward, UP);
        const climbing = from.forward.y / Math.hypot(from.forward.x, from.forward.z);
        for (let i = 1, steps = Math.ceil(gap / STEP); i <= steps; i++) {
            const along = gap * i / steps, last = this.line.at(-1);
            const at = from.at.clone().addScaledVector(this.forward, along);
            at.y += climbing * along * (1 - along / gap);
            const forward = this.forward.clone().setY(climbing * (1 - 2 * along / gap)).normalize();
            this.line.push({ at, forward, up: vector(0, 0, 0).crossVectors(side, forward), distance: last.distance + at.distanceTo(last.at), air: along < gap });
        }
        this.length = this.line.at(-1).distance;
        this.at.addScaledVector(this.forward, gap);
        return this;
    }

    // Where a car is after driving this far, how much its front wheels turn there, and if it's in the air.
    spotAt(distance) {
        let low = 0, high = this.line.length - 1;
        while (high - low > 1) {
            const middle = (low + high) >> 1;
            if (this.line[middle].distance <= distance) low = middle; else high = middle;
        }
        const a = this.line[low], b = this.line[high], length = b.distance - a.distance;
        const t = THREE.MathUtils.clamp((distance - a.distance) / length, 0, 1);
        const mix = key => a[key].clone().lerp(b[key], t);
        const forward = mix('forward').normalize();
        const up = mix('up').addScaledVector(forward, -forward.dot(mix('up'))).normalize();
        const bend = vector(0, 0, 0).crossVectors(a.forward, b.forward).dot(up) / length;
        return { at: mix('at'), forward, up, turn: Math.atan(bend * WHEELBASE), air: a.air || b.air };
    }

    // A loop two lanes wide at the top. Cars come in on one lane, cross over while they're upside down, and leave on the next.
    wideLoop() {
        const entry = this.at.clone(), toNextLane = vector(0, 0, 0).crossVectors(this.forward, UP).multiplyScalar(20);
        const start = this.length, firstPoint = this.line.length, quarter = quarterPipe.length;
        this.add('SlopeUpVertical', 4);
        const beside = ([, x, y, z, ...rotation], name) => [name, ...vector(x, y, z).addScaledVector(toNextLane, 1 / TILE).toArray(), ...rotation];
        const [up, over, down, out] = this.pieces.splice(-4);
        this.pieces.push(up, beside(out, 'SlopeUpVertical'));
        for (const top of [over, down]) this.pieces.push(['SlopeUpVerticalLeftWide', ...top.slice(1)], beside(top, 'SlopeUpVerticalRightWide'));
        for (const spot of this.line.slice(firstPoint)) {
            spot.at.addScaledVector(toNextLane, THREE.MathUtils.smoothstep(spot.distance, start + quarter, start + 3 * quarter));
        }
        this.at = entry.add(toNextLane);
        return this;
    }
}

// Wide screens: in from the right, up a wall and back down, over a jump, round the loop above it, and home along the front.
// An upside-down S-turn at the top moves the loop over, so the way out doesn't run into the way in.
export const wideTrack = () => new Track([390, 0, 30], [-1, 0, 0])
    .add('Straight', 14).add('TurnShort')
    .add('SlopeUpVertical').add('TurnSharp', 2, 'reverse').add('SlopeUpVertical', 1, 'reverse')
    .add('TurnShort').add('SlopeUp').jump(30).add('SlopeUp', 1, 'reverse')
    .add('SlopeUpVertical', 2).add('TurnSLeft').add('SlopeUpVertical', 2)
    .add('Straight').add('Checkpoint').add('Straight').add('Finish');

// Phones: a jump along the front, back through two corners, and a loop around the finish.
export const tallTrack = () => new Track([235, 0, 0], [-1, 0, 0])
    .add('Straight', 10).add('SlopeUp').jump(15).add('SlopeUp', 1, 'reverse')
    .add('TurnSharp').add('Straight', 2).add('TurnSharp').add('Straight')
    .wideLoop().add('Finish').add('Straight');

// Every face gets one flat color, all in a single material. It's how the game prepares its pieces.
function bake(scene, model, mirrored) {
    const node = scene.getObjectByName(model);
    if (!node) throw new Error(`Missing "${model}" in the track models`);
    node.updateMatrix();
    const shapes = (node.children.length ? node.children : [node]).map(({ geometry, material }) => {
        const count = geometry.attributes.position.count, { r, g, b } = material.color;
        const shape = new THREE.BufferGeometry();
        shape.setAttribute('position', geometry.attributes.position.clone());
        shape.setAttribute('color', new THREE.BufferAttribute(new Float32Array(count * 3).map((_, i) => [r, g, b][i % 3]), 3));
        shape.setIndex(geometry.index.clone());
        return shape.applyMatrix4(node.matrix);
    });
    const shape = mergeGeometries(shapes).toNonIndexed();
    if (mirrored) {
        shape.scale(-1, 1, 1);
        // Mirroring turns every triangle inside out, so swap two corners to turn it back.
        for (const { array } of Object.values(shape.attributes)) {
            for (let i = 0; i < array.length; i += 9) {
                for (let k = 0; k < 3; k++) [array[i + 3 + k], array[i + 6 + k]] = [array[i + 6 + k], array[i + 3 + k]];
            }
        }
    }
    shape.computeVertexNormals();
    return shape;
}

let models = null;
export function loadTrackModels() {
    return models ??= Promise.all(['road', 'road_wide'].map(async file => [file, (await getAssetLoader().loadAsync(`./assets/models/${file}.glb?v=ASSET_VERSION`)).scene]))
        .then(Object.fromEntries)
        .catch(error => { models = null; throw error; });
}

// Turns a list of pieces into something three.js can draw, using the models from loadTrackModels().
export function buildTrack(pieces, scenes) {
    const group = new THREE.Group();
    const material = new THREE.MeshLambertMaterial({ vertexColors: true });
    const place = new THREE.Matrix4(), size = vector(1, 1, 1);
    for (const name of new Set(pieces.map(([piece]) => piece))) {
        const spots = pieces.filter(([piece]) => piece === name);
        const [file, model, mirrored] = PIECES[name];
        const mesh = new THREE.InstancedMesh(bake(scenes[file], model, mirrored), material, spots.length);
        spots.forEach(([, x, y, z, turns, axis], i) => mesh.setMatrixAt(i, place.compose(vector(x, y, z).multiplyScalar(TILE), ROTATIONS[axis][turns], size)));
        mesh.name = name;
        mesh.castShadow = mesh.receiveShadow = true;
        group.add(mesh);
    }
    return group;
}

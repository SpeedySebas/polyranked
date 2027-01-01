// The 3D track at the top of the Rankings page, with the top players' cars on it. track.js lays the track itself.
// road-flat.js draws the same rows as a flat road when a browser can't run 3D.
import * as THREE from './three.module.min.js?v=ASSET_VERSION';
import { loadCarAssets, makeCar, addSunlight, openGraphics, CAR_LENGTH, CAR_WIDTH, CAR_GROUND_OFFSET } from './car3d.js?v=ASSET_VERSION';
import { loadTrackModels, buildTrack, wideTrack, tallTrack } from './track.js?v=ASSET_VERSION';

// PolyTrack's default sun and the color of its summer ground. Lit by that sun, the ground is exactly --grass in site.css.
const SUN = new THREE.Vector3(0.559, 0.78, 0.829).multiplyScalar(200);
const GROUND = '#355638';

// Where the camera stands for each track. Angles are in degrees and sizes in the game's units.
// The stage always shows at least 'across' by 'down' around 'center', and the number of cars grows with the track's size on screen.
const VIEWS = {
    wide: { lay: wideTrack, yaw: -14, tilt: 31, distance: 187, center: [4, -1, 1], across: 173, down: 100, reach: 130, cars: 3.6 },
    tall: { lay: tallTrack, yaw: -9, tilt: 30, distance: 168, center: [-5, 30, -1], across: 62, down: 67, reach: 75, cars: 1.65 },
};
const wideScreen = matchMedia('(min-width: 1000px)');      // site.css changes the stage at the same width

const ROOF = 1;                 // height of a car
const KERB = 6.1;               // from the middle of the road to the kerb
const KERB_TOP = 1;             // just above the wall along it
const STEEPEST = -0.1;          // cars may stand on a wall, but not past it
// Try full car spacing for plates first. On crowded bends, let them share the gap between cars.
// Each pair sets how much of the spacing is even (the rest follows ratings), then how much room a plate takes.
const SPACING = [[0.8, 1], [0.8, 0.1], [0.6, 0.1], [1, 1], [0.7, 0.5], [0.9, 0.5]];
const RUN_UP = 170;             // how far back the cars start when they drive in
const DRIVE_TIME = 2600;
const radians = degrees => degrees * Math.PI / 180;

// How much two boxes overlap, or come closer than 'room'. Boxes are [left, top, right, bottom].
const overlap = (a, b, room = 0) => Math.max(0, Math.min(a[2], b[2]) - Math.max(a[0], b[0]) + room) * Math.max(0, Math.min(a[3], b[3]) - Math.max(a[1], b[1]) + room);

// Reads a value off a list of points, filling in between them. The points run from low to high in 'from'.
function between(points, from, to, value) {
    const next = points.findIndex(point => point[from] >= value);
    if (next <= 0) return points[next < 0 ? points.length - 1 : 0][to];
    const a = points[next - 1], b = points[next];
    return b[from] === a[from] ? b[to] : a[to] + (b[to] - a[to]) * (value - a[from]) / (b[from] - a[from]);
}

// The spots where a name can go. It can sit higher or slide sideways, but its pole always drops straight onto its own car.
// Covering another car costs a lot, so names on a crowded road spread out and the rest stay low and centered.
function nameSpots({ x, y, car, width, height }, cars, text, edge) {
    const spots = [], margin = wideScreen.matches ? 12 : 4;    // room for the camera to lean
    for (let level = 0; level < 10; level++) {
        for (const shift of [0, -0.2, 0.2, -0.42, 0.42]) {
            const bottom = car[1] - 7 - 9 * level, left = x + (shift - 0.5) * width;
            const box = [left, bottom - height, left + width, bottom], pole = [x - 2, bottom, x + 2, y];
            let cost = 7 * level + 14 * Math.abs(shift);
            if (left < margin || box[2] > edge - margin || box[1] < 4) cost += 1000;
            for (const other of cars) {
                if (other === car) continue;
                const over = overlap(box, other, 3);
                if (over) cost += 120 + over;
                if (overlap(pole, other)) cost += 80;
            }
            for (const thing of text) if (overlap(box, thing, 2)) cost += 80;
            spots.push({ box, pole, cost });
        }
    }
    return spots;
}

const IN_THE_WAY = 78;          // a spot that costs more than this covers or crosses something

// Picks one of its spots for every name and plate, so that none of them covers another or gets crossed by a pole.
// 'stuck' counts the ones that are still in the way of something.
function arrange(labels) {
    const crossed = (pole, box) => pole && overlap(pole, box, 4) ? 150 : 0;
    const clash = (a, b) => {
        const over = overlap(a.box, b.box, 4);
        return (over && 100 + over) + crossed(a.pole, b.box) + crossed(b.pole, a.box);
    };
    // Labels that can't reach each other don't need comparing.
    const reach = labels.map(({ spots }) => spots.flatMap(({ box, pole }) => pole ? [box, pole] : [box])
        .reduce((a, b) => [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[2], b[2]), Math.max(a[3], b[3])]));
    const near = labels.map(() => []);
    labels.forEach((a, i) => labels.slice(0, i).forEach((b, j) => {
        if (!overlap(reach[i], reach[j], 4)) return;
        const table = a.spots.map(p => b.spots.map(q => clash(p, q)));
        near[i].push([j, (p, q) => table[p][q]]);
        near[j].push([i, (p, q) => table[q][p]]);
    }));

    let seed = 1;
    const random = below => Math.floor((seed = seed * 16807 % 2147483647) / 2147483647 * below);
    const clashes = (pick, i, p) => near[i].reduce((sum, [j, cost]) => sum + cost(p, pick[j]), 0);
    let best = labels.map(() => 0), lowest = Infinity, stuck = [];
    for (let round = 0; round < (stuck.length ? 24 : 6); round++) {
        // Shake up a few neighbors, then let every label take its cheapest spot until nothing moves. Labels that are still in
        // the way of something get shaken first.
        const pick = best.slice(), from = stuck.length ? stuck[random(stuck.length)] - random(5) : random(labels.length);
        if (round) for (let i = Math.max(0, from); i < Math.min(labels.length, from + 5); i++) pick[i] = random(labels[i].spots.length);
        for (let pass = 0, moved = true; moved && pass < 20; pass++) {
            moved = false;
            labels.forEach((label, i) => {
                let low = label.spots[pick[i]].cost + clashes(pick, i, pick[i]) - 0.01;
                label.spots.forEach((spot, p) => {
                    const cost = spot.cost >= low ? Infinity : spot.cost + clashes(pick, i, p);
                    if (cost < low) { low = cost; pick[i] = p; moved = true; }
                });
            });
        }
        const costs = labels.map((label, i) => [label.spots[pick[i]].cost, clashes(pick, i, pick[i])]);
        const total = costs.reduce((sum, [own, shared]) => sum + own + shared / 2, 0);
        if (total < lowest) {
            lowest = total;
            best = pick;
            stuck = labels.map((_, i) => i).filter(i => costs[i][1] || costs[i][0] > IN_THE_WAY);
        }
    }
    return { spots: labels.map((label, i) => label.spots[best[i]]), stuck: stuck.length };
}

export async function createRoad({ stage, list, still, keepClear }) {
    const renderer = openGraphics();
    const font = name => document.fonts.load(`700 13px ${name}`).catch(() => {});
    const [, models] = await Promise.all([loadCarAssets(), loadTrackModels(), font('Overpass'), font('Tektur')]);
    renderer.shadowMap.autoUpdate = false;
    const canvas = renderer.domElement;
    canvas.className = 'road-canvas';
    const plates = document.createElement('div');
    plates.className = 'road-marks';
    for (const layer of [canvas, plates]) layer.setAttribute('aria-hidden', 'true');
    stage.prepend(canvas, plates);

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(30, 1, 20, 1500);
    const sun = addSunlight(scene, SUN, wideScreen.matches ? 4096 : 2048);
    sun.shadow.normalBias = 0.11;
    const ground = new THREE.Mesh(new THREE.PlaneGeometry(4000, 4000).rotateX(-Math.PI / 2), new THREE.MeshLambertMaterial({ color: GROUND }));
    ground.receiveShadow = true;
    scene.add(ground);

    const views = {};
    const cars = new Map();
    const look = { yaw: 0, tilt: 0, wantYaw: 0, wantTilt: 0 };
    let view = null, parked = [], pinned = [], lineup = '', drive = null, frameWanted = 0;

    /* ---------- The track and the camera ---------- */

    function aim() {
        const yaw = radians(view.yaw) + look.yaw, tilt = radians(view.tilt) + look.tilt, center = new THREE.Vector3(...view.center);
        camera.position.set(Math.sin(yaw) * Math.cos(tilt), Math.sin(tilt), Math.cos(yaw) * Math.cos(tilt)).multiplyScalar(view.distance).add(center);
        camera.lookAt(center);
        camera.updateMatrixWorld();
    }

    function fitStage() {
        const width = stage.clientWidth, height = stage.clientHeight;
        const unit = Math.min(width / view.across, height / view.down);     // pixels for one of the game's units
        renderer.setPixelRatio(Math.min(2, devicePixelRatio));
        renderer.setSize(width, height, false);
        camera.aspect = width / height;
        camera.fov = Math.atan(height / unit / 2 / view.distance) * 360 / Math.PI;
        camera.updateProjectionMatrix();
        return Math.max(1, Math.round(unit * view.cars));
    }

    function openView(name) {
        const first = !views[name];
        if (first) {
            const track = VIEWS[name].lay();
            views[name] = { ...VIEWS[name], track, model: buildTrack(track.pieces, models) };
            scene.add(views[name].model);
        }
        view = views[name];
        for (const other of Object.values(views)) other.model.visible = other === view;
        sun.target.position.set(...view.center);
        sun.position.copy(sun.target.position).add(SUN);
        Object.assign(sun.shadow.camera, { left: -view.reach, right: view.reach, top: view.reach, bottom: -view.reach, near: 1, far: 500 });
        sun.shadow.camera.updateProjectionMatrix();
        if (first) view.clear = findClearRoad();
    }

    const ray = new THREE.Raycaster(), toward = new THREE.Vector3();
    function canSee(point) {
        toward.subVectors(point, camera.position);
        ray.far = toward.length() - 0.2;
        ray.set(camera.position, toward.normalize());
        return !ray.intersectObjects(view.standing, false).length;
    }

    // Which points along the track the camera can see, so that no car parks behind the loop or upside down inside it.
    function findClearRoad() {
        Object.assign(look, { yaw: 0, tilt: 0 });
        aim();
        scene.updateMatrixWorld();
        // Flat road and thin arches can't hide a car.
        view.standing = view.model.children.filter(({ name }) => !['Straight', 'TurnShort', 'Checkpoint', 'Finish'].includes(name));
        const { line } = view.track, across = new THREE.Vector3();
        const seen = line.filter((_, i) => i % 3 === 0).map(({ at, forward, up }) => {
            across.crossVectors(forward, up).multiplyScalar(CAR_WIDTH / 2);
            const middle = at.clone().addScaledVector(up, ROOF / 2);
            return canSee(middle.clone().add(across)) && canSee(middle.sub(across));
        });
        return line.map((_, i) => [-2, -1, 0, 1, 2].every(near => seen[Math.round(i / 3) + near] ?? true));
    }

    const spare = new THREE.Vector3();
    function project(point) {
        spare.copy(point).project(camera);
        return { x: (spare.x + 1) / 2 * stage.clientWidth, y: (1 - spare.y) / 2 * stage.clientHeight };
    }

    /* ---------- Cars ---------- */

    // The road that's in view, and how much space on screen there is up to each point of it. Going by that and not by length of
    // road keeps cars far from the camera from bunching up. Names are wide and low, so height counts for more.
    function roadInView() {
        const width = stage.clientWidth, height = stage.clientHeight, lead = view.track.finish + CAR_LENGTH;
        const spots = [];
        let room = 0, last = null;
        view.track.line.forEach((point, i) => {
            const { x, y } = project(point.at);
            const open = view.clear[i] && point.up.y > STEEPEST && point.distance <= lead && x > 24 && x < width - 24 && y > 40 && y < height - 12;
            if (open && last) room += Math.hypot(x - last.x, 1.5 * (y - last.y));
            if (open) spots.push({ point, room, distance: point.distance });
            last = open ? { x, y } : null;
        });
        return spots;
    }

    // Give each plate a stretch of road of its own. If it would hang over a jump, move it to the nearest
    // visible kerb and space the cars on either side of it. A small screen can end with a plate after the last car.
    function park(road, order, even, plateSpace) {
        const room = road.at(-1).room, lead = order[0].rating, spread = Math.max(1, lead - order.at(-1).rating);
        const last = order.length - 1, gap = Math.min(50, room / Math.max(1, last) / 2);
        let length = 0;
        const centers = order.map(({ car }) => {
            const size = car === undefined ? plateSpace : 1;
            length += size;
            return length - size / 2 - 0.5;      // measured from the center of the leader
        });
        const shares = order.map(({ rating }, i) => even * centers[i] / (centers[last] || 1) + (1 - even) * (lead - rating) / spread);
        const stops = [{ share: 0, room }];
        order.forEach(({ car }, i) => {
            if (car !== undefined) return;
            const wanted = room * (1 - shares[i]), front = stops.at(-1).room - gap, back = (last - i) * gap;
            const nearest = (a, b) => Math.abs(a.room - wanted) - Math.abs(b.room - wanted);
            const choices = road.filter(spot => spot.room <= front && spot.room >= back).sort(nearest);
            const stop = choices.find(spot => platesAt(spot).length) ?? choices[0] ?? road[0];
            stops.push({ share: shares[i], room: stop.room });
        });
        if (order[last].car !== undefined) stops.push({ share: 1, room: 0 });
        return shares.map(share => between(stops, 'share', 'room', share));
    }

    const side = new THREE.Vector3(), facing = new THREE.Matrix4();
    function pose({ car }, distance) {
        const { at, forward, up, turn } = view.track.spotAt(distance);
        side.crossVectors(up, forward).normalize();
        car.quaternion.setFromRotationMatrix(facing.makeBasis(side, up, forward));
        car.position.copy(at).addScaledVector(up, CAR_GROUND_OFFSET);
        car.userData.roll(distance, turn);
    }

    // What the page needs to know about a parked car: the middle of its roof, and the box around it on screen.
    function outline(distance) {
        const { at, forward, up } = view.track.spotAt(distance), box = [Infinity, Infinity, -Infinity, -Infinity], corner = new THREE.Vector3();
        side.crossVectors(up, forward).normalize();
        for (const x of [-0.5, 0.5]) for (const y of [0, ROOF]) for (const z of [-0.5, 0.5]) {
            const on = project(corner.copy(at).addScaledVector(side, x * CAR_WIDTH).addScaledVector(up, y).addScaledVector(forward, z * CAR_LENGTH));
            box[0] = Math.min(box[0], on.x);
            box[1] = Math.min(box[1], on.y);
            box[2] = Math.max(box[2], on.x);
            box[3] = Math.max(box[3], on.y);
        }
        return { roof: at.clone().addScaledVector(up, ROOF), box };
    }

    function updateCars(rows) {
        const keep = new Set(rows.map(row => row.key));
        for (const [key, entry] of cars) {
            if (keep.has(key)) continue;
            scene.remove(entry.car);
            entry.car.userData.dispose();
            entry.item.remove();
            cars.delete(key);
        }
        return rows.map((row, index) => {
            let entry = cars.get(row.key);
            if (!entry) {
                const item = document.createElement('li');
                item.innerHTML = '<a class="car"><span class="car-pole"></span><span class="car-tag"></span></a>';
                const link = item.firstChild, [pole, tag] = link.children;
                cars.set(row.key, entry = { item, link, pole, tag });
            }
            const paint = JSON.stringify(row.paint);
            if (entry.paint !== paint) {
                if (entry.car) {
                    scene.remove(entry.car);
                    entry.car.userData.dispose();
                }
                entry.car = makeCar(row.paint);
                entry.paint = paint;
                scene.add(entry.car);
            }
            entry.link.href = row.href;
            entry.link.dataset.rank = String(row.player);
            entry.link.dataset.modeRank = String(row.rank);
            entry.link.setAttribute('aria-label', row.spoken);
            entry.link.classList.toggle('first', !index);
            entry.tag.innerHTML = row.tag;
            if (list.children[index] !== entry.item) list.insertBefore(entry.item, list.children[index] || null);
            return entry;
        });
    }

    /* ---------- Names and ratings ---------- */

    // Where a plate can go at a point along the track: on a kerb or just outside it, on screen, with no other road passing in front.
    const beside = ({ at, forward, up }, across) => at.clone().addScaledVector(side.crossVectors(up, forward).normalize(), across).addScaledVector(up, KERB_TOP);
    const plate = at => {
        const { x, y } = project(at);
        return { at, box: [x - 23, y - 9, x + 23, y + 9] };
    };
    function platesAt(spot) {
        const { point } = spot;
        if (point.air) return [];
        point.kerbs ??= [KERB, -KERB].flatMap(kerb => {
            const places = [1, 1.5, 2].map(times => beside(point, kerb * times)), seen = places.map(canSee);
            return places.slice(0, 2).flatMap((at, i) => seen[i] && seen[i + 1] ? [{ at, cost: 6 * i }] : []);
        });
        const margin = wideScreen.matches ? 12 : 5;
        return spot.plates ??= point.kerbs.map(({ at, cost }) => ({ ...plate(at), cost }))
            .filter(({ box }) => box[0] > margin && box[1] > margin && box[2] < stage.clientWidth - margin && box[3] < stage.clientHeight - margin);
    }

    // Neighbouring plates split the gap between them so they can't trade places on the same bend.
    function plateSpots(road, rooms, i, avoid) {
        const target = rooms[i], front = (target + rooms[i - 1]) / 2, back = (target + (rooms[i + 1] ?? 0)) / 2;
        const spots = [];
        for (const spot of road) {
            if (spot.room < back || spot.room > front) continue;
            const y = project(spot.point.at).y;
            for (const place of platesAt(spot)) {
                let cost = place.cost + Math.min(40, 0.4 * Math.abs(spot.room - target));
                if (place.box[1] + 9 < y) cost += 10;
                for (const thing of avoid) if (overlap(place.box, thing, 2)) cost += 200;
                spots.push({ ...place, cost });
            }
        }
        // A very narrow gap can fall entirely over the jump. Use the closest visible kerb in that case.
        if (spots.length) return spots;
        const nearest = road.slice().sort((a, b) => Math.abs(a.room - target) - Math.abs(b.room - target))
            .find(spot => platesAt(spot).length);
        return nearest ? platesAt(nearest) : [{ ...plate(road[0].point.at), cost: 200 }];
    }

    // Works out where the cars, names and plates go, and only then moves anything.
    function layOut(rows, marks) {
        const corner = stage.getBoundingClientRect(), width = stage.clientWidth, road = roadInView();
        const text = keepClear().map(box => [box.left - corner.left, box.top - corner.top, box.right - corner.left, box.bottom - corner.top]);
        const sizes = parked.map(({ tag }) => ({ width: tag.offsetWidth, height: tag.offsetHeight }));
        const order = [
            ...rows.map((row, car) => ({ car, rating: Math.round(row.rating) })),
            ...marks.map(rating => ({ rating })),
        ].sort((a, b) => b.rating - a.rating);
        let best = null;
        for (const [even, plateSpace] of SPACING) {
            const rooms = park(road, order, even, plateSpace), homes = [];
            order.forEach(({ car }, i) => {
                if (car !== undefined) homes[car] = between(road, 'room', 'distance', rooms[i]);
            });
            const cars = homes.map(outline), boxes = cars.map(({ box }) => box);
            const labels = order.map(({ rating, car }, i) => {
                if (car === undefined) return { value: rating, spots: plateSpots(road, rooms, i, [...boxes, ...text]) };
                const { roof, box } = cars[car];
                return { car, at: roof, spots: nameSpots({ ...project(roof), ...sizes[car], car: box }, boxes, text, width) };
            });
            const { spots, stuck } = arrange(labels);
            if (!best || stuck < best.stuck) best = { homes, labels, spots, stuck };
            if (!stuck) break;
        }

        parked.forEach((entry, i) => { entry.home = best.homes[i]; });
        plates.replaceChildren();
        pinned = best.labels.map((label, i) => {
            const spot = best.spots[i];
            if (label.value !== undefined) {
                const element = document.createElement('span');
                element.className = 'road-mark';
                element.textContent = label.value.toLocaleString('en-US');
                plates.append(element);
                return { element, at: spot.at };
            }
            const { link, tag, pole } = parked[label.car], [left, top, , bottom] = spot.box, { x, y } = project(label.at);
            tag.style.transform = `translate(${(left - x).toFixed(1)}px, ${(top - y).toFixed(1)}px)`;
            pole.style.top = `${(bottom - y).toFixed(1)}px`;
            pole.style.height = `${Math.max(0, y - bottom).toFixed(1)}px`;
            return { element: link, at: label.at };
        });
        pinLabels();
    }

    // Keeps every name over its car and every plate on its kerb while the view leans.
    function pinLabels() {
        for (const { element, at } of pinned) {
            const { x, y } = project(at);
            element.style.left = `${x.toFixed(1)}px`;
            element.style.top = `${y.toFixed(1)}px`;
        }
    }

    /* ---------- Drawing ---------- */

    function draw(now) {
        frameWanted = 0;
        let busy = false;
        if (drive) {
            // A slow frame doesn't skip ahead, so the first one can take its time.
            drive.time += Math.min(100, now - (drive.last ?? now));
            drive.last = now;
            const left = Math.max(0, 1 - drive.time / DRIVE_TIME);
            for (const entry of parked) pose(entry, entry.home - RUN_UP * left ** 3);
            renderer.shadowMap.needsUpdate = true;
            if (left < 0.2) stage.classList.remove('driving');      // the cars only crawl from here, so the names can go up
            if (left) busy = true; else drive = null;
        }
        const settle = (key, target) => {
            look[key] += (look[target] - look[key]) * 0.14;
            return Math.abs(look[target] - look[key]) > 0.0004;
        };
        if (settle('yaw', 'wantYaw') | settle('tilt', 'wantTilt')) busy = true;
        aim();
        pinLabels();
        renderer.render(scene, camera);
        if (busy) wake();
    }
    const wake = () => { frameWanted ||= requestAnimationFrame(draw); };

    // The view leans a little toward the mouse.
    const follow = event => {
        if (!view || !wideScreen.matches || event.pointerType !== 'mouse' || still.matches) return;
        const box = stage.getBoundingClientRect();
        if (event.clientY < box.top || event.clientY > box.bottom) return;
        look.wantYaw = ((event.clientX - box.left) / box.width - 0.5) * -0.04;
        look.wantTilt = ((event.clientY - box.top) / box.height - 0.5) * 0.02;
        wake();
    };
    stage.parentElement.addEventListener('pointermove', follow, { passive: true });

    return {
        show(next, animate, marks) {
            if (!next.length || !stage.clientWidth) return;
            openView(wideScreen.matches ? 'wide' : 'tall');
            const room = fitStage();
            Object.assign(look, { yaw: 0, tilt: 0 });
            aim();

            const rows = next.slice(0, room);
            parked = updateCars(rows);
            layOut(rows, marks);

            // Cars only drive in when there's something new to see, not on every data refresh.
            const order = rows.map(row => row.key).join();
            drive = animate && order !== lineup ? { time: 0 } : null;
            lineup = order;
            stage.classList.toggle('driving', Boolean(drive));
            for (const entry of parked) pose(entry, drive ? entry.home - RUN_UP : entry.home);
            renderer.shadowMap.needsUpdate = true;
            wake();
        },
        remove() {
            cancelAnimationFrame(frameWanted);
            stage.parentElement.removeEventListener('pointermove', follow);
            for (const entry of cars.values()) entry.car.userData.dispose();
            cars.clear();
            renderer.dispose();
            canvas.remove();
            plates.remove();
            list.replaceChildren();
            stage.classList.remove('driving');
        },
        lost: new Promise(resolve => canvas.addEventListener('webglcontextlost', () => resolve())),
    };
}

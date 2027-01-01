// The flat road: the same top players on a straight 2D road, drawn with SVG.
// It shows when a browser can't do 3D. To use it for everyone, set ROAD to 'road-flat' in site.js.
const LANE = 27;
const CAR = 44;
const LANE_ORDER = { 2: [0, 1], 3: [1, 0, 2], 4: [1, 3, 0, 2], 5: [2, 0, 4, 1, 3], 6: [2, 5, 1, 4, 0, 3], 7: [3, 1, 5, 0, 4, 2, 6], 8: [3, 6, 1, 4, 7, 0, 5, 2], 9: [4, 1, 7, 3, 6, 0, 8, 2, 5] };

export async function createRoad({ stage, list, packLanes, carArt }) {
    stage.insertAdjacentHTML('afterbegin', '<svg class="road-art"></svg>');
    stage.classList.add('flat');
    await document.fonts.load('700 15px Overpass');

    function show(everyone, animate, marks) {
        const upright = stage.clientWidth < 700;
        const rows = everyone.slice(0, upright ? 10 : 30);
        if (!rows.length || !stage.clientWidth) return;

        // Distances run back from the finish, where the leader's nose is. One scale for everyone, so the gaps are real.
        const length = upright ? 540 : stage.clientWidth;
        const beyond = upright ? 34 : 64;
        const behind = upright ? 40 : 70;
        const lead = Math.max(rows[0].rating, marks[0] ?? -Infinity);
        const end = Math.min(rows.at(-1).rating, marks.at(-1) ?? Infinity);
        const scale = (length - beyond - behind - CAR) / Math.max(1, lead - end);
        const distances = rows.map(row => (lead - row.rating) * scale);
        const { count, lanes } = packLanes(distances, CAR, 5);
        const order = LANE_ORDER[count] || lanes.map((_, index) => index);
        const edge = 6, kerb = 4, paintStrip = upright ? 54 : 30;
        const across = edge * 2 + kerb * 2 + count * LANE + paintStrip + 6;
        const laneTop = lane => edge + kerb + 4 + (upright ? paintStrip : 0) + lane * LANE;

        stage.classList.toggle('upright', upright);
        stage.classList.toggle('still', !animate);
        stage.style.height = `${upright ? length : across}px`;
        stage.style.setProperty('--name-room', `${stage.clientWidth - across - 54}px`);

        // Fixed parts: asphalt, kerbs, checkpoint lines and the finish.
        const width = upright ? across : length, height = upright ? length : across;
        const rect = (along, side, long, wide, fill) => upright
            ? `<rect x="${side}" y="${along}" width="${wide}" height="${long}" fill="${fill}"/>`
            : `<rect x="${length - along - long}" y="${side}" width="${long}" height="${wide}" fill="${fill}"/>`;
        const stripe = (side, color, dash = '') => upright
            ? `<path d="M${side} 0V${length}" stroke="${color}" stroke-width="${kerb}" ${dash}/>`
            : `<path d="M0 ${side}H${length}" stroke="${color}" stroke-width="${kerb}" ${dash}/>`;
        let art = rect(0, 0, length, across, 'var(--asphalt)') + rect(0, 0, length, edge, 'var(--edge)') + rect(0, across - edge, length, edge, 'var(--edge)');
        for (const side of [edge + kerb / 2, across - edge - kerb / 2]) art += stripe(side, '#fff') + stripe(side, 'var(--kerb)', 'stroke-dasharray="12 12"');
        const inner = across - 2 * (edge + kerb);
        for (const mark of marks) {
            const along = beyond + (lead - mark) * scale, text = mark.toLocaleString('en-US');
            art += rect(along, edge + kerb, 4, inner, 'var(--checkpoint)');
            const side = along - beyond < 76 ? `x="${length - along - 12}" text-anchor="end"` : `x="${length - along + 8}"`;
            art += upright ? `<text x="${edge + kerb + 6}" y="${along + 22}">${text}</text>` : `<text ${side} y="${across - edge - kerb - 10}">${text}</text>`;
        }
        const square = 9;
        for (let side = 0; side * square < inner; side++) for (let step = 0; step < 2; step++) {
            art += rect(beyond - 4 - (step + 1) * square, edge + kerb + side * square, square, Math.min(square, inner - side * square), (side + step) % 2 ? '#fff' : 'var(--edge)');
        }

        // Cars. Existing ones drive to their new spot; new ones come in from the back of the road.
        const old = new Map([...list.children].map(item => [item.dataset.key, item]));
        let labelEnd = -Infinity;
        rows.forEach((row, index) => {
            const lane = laneTop(order[lanes[index]]);
            const side = lane + (LANE - Math.round(CAR * 30 / 56)) / 2;
            const along = beyond + distances[index];
            let item = old.get(row.key);
            old.delete(row.key);
            if (!item) {
                item = document.createElement('li');
                item.dataset.key = row.key;
                item.innerHTML = '<a class="car"></a>';
                item.firstChild.style.transform = upright ? `translate(${side + CAR * 30 / 56}px, ${length + 60}px)` : `translate(${-CAR - 40}px, ${side}px)`;
            }
            if (list.children[index] !== item) list.insertBefore(item, list.children[index] || null);
            const link = item.firstChild;
            link.href = row.href;
            link.dataset.rank = row.player;
            link.setAttribute('aria-label', row.spoken);
            link.innerHTML = carArt(row.paint, CAR) + `<span class="car-name">${row.tag}</span>`;
            const label = link.lastChild;
            if (upright) {
                // Names sit beside the road, spaced so they can be read and tapped, each tied to its car by a line.
                link.firstChild.style.cssText += ';transform-origin:0 0;transform:rotate(-90deg) translate(-44px, -24px)';
                const top = Math.max(along + CAR / 2 - 13, labelEnd);
                labelEnd = top + 28;
                label.style.left = `${across + 20 - (side + CAR * 30 / 56)}px`;
                label.style.top = `${top - along}px`;
                art += `<path d="M${across + 1} ${along + CAR / 2}L${across + 15} ${top + 13}" stroke="#fff" fill="none"/>`;
            }
            link.dataset.at = upright ? `translate(${side + CAR * 30 / 56}px, ${along}px)` : `translate(${length - along - CAR}px, ${side}px)`;
        });
        for (const item of old.values()) item.remove();
        stage.querySelector('.road-art').outerHTML = `<svg class="road-art" width="${upright ? across + 16 : width}" height="${height}" aria-hidden="true">${art}</svg>`;

        if (!upright) {
            // A name is printed behind its car when nothing in that lane is in the way.
            [...list.children].forEach((item, index) => {
                const label = item.firstChild.lastChild;
                const next = lanes.indexOf(lanes[index], index + 1);
                const room = (next < 0 ? length - beyond - 8 : distances[next]) - distances[index] - CAR;
                label.classList.toggle('tight', label.offsetWidth > room);
            });
        }
        void list.offsetWidth;
        for (const item of list.children) item.firstChild.style.transform = item.firstChild.dataset.at;
    }

    return {
        show,
        lost: new Promise(() => {}),
        remove() {
            stage.querySelector('.road-art').remove();
            list.replaceChildren();
            stage.classList.remove('flat', 'upright', 'still');
            stage.style.height = '';
        },
    };
}

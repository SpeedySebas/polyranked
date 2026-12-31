// Page code for PolyRanked. The data constants live in the page shell and live-updates.js fills them.
'use strict';

const { RULES, paint, packLanes, ordinal } = PolyRules;
const $ = selector => document.querySelector(selector);
const whole = number => Math.round(number).toLocaleString('en-US');
const plural = (count, one, many = one + 's') => `${count.toLocaleString('en-US')} ${count === 1 ? one : many}`;
const escapeHtml = text => String(text ?? '').replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#039;' }[char]));
const nameHtml = player => `<bdi>${escapeHtml(player.u)}</bdi>`;
const stillMotion = matchMedia('(prefers-reduced-motion: reduce)');

// Where each number sits in a player's stats, for all tracks, Fullspeed or Technical.
const RATING = 0, BEST6 = 1, BEST15 = 2, RANK = 3, TRACKS = 4, TOTAL = 5, RECORDS = 6, TOP5 = 7;
const statsFor = (player, mode) => mode === 'Fullspeed' ? player.dp.f : mode === 'Technical' ? player.dp.t
    : [player.g, player.p, player.v, player.r, player.tt, TRACK_WEIGHTS_DATA.length, player.wt, player.t5];

const view = { mode: 'ALL', search: '', type: 'ALL', recordsOnly: false, sort: { by: 'rank', up: true }, page: 1, rows: 50 };
let boards = {};
let shown = [];
let page = 'rankings';

/* ---------- Data ---------- */

// Everyone ranked in one mode, with their place on Best 6 and Best 15. Equal scores share a place.
function boardFor(mode) {
    if (boards[mode]) return boards[mode];
    const rows = PLAYERS.map(player => ({ player, stats: statsFor(player, mode) })).filter(row => row.stats[RANK] > 0);
    for (const [stat, key] of [[BEST6, 'place6'], [BEST15, 'place15']]) {
        let place = 0, last = null;
        rows.slice().sort((a, b) => b.stats[stat] - a.stats[stat]).forEach((row, index) => {
            if (row.stats[stat] !== last) { place = index + 1; last = row.stats[stat]; }
            row[key] = place;
        });
    }
    return boards[mode] = rows.sort((a, b) => a.stats[RANK] - b.stats[RANK]);
}

const carArt = (player, width) => {
    const colors = paint(player.k);
    return `<svg class="car-art" width="${width}" height="${Math.round(width * 30 / 56)}" viewBox="0 0 56 30" aria-hidden="true" style="--body:${colors.body};--stripe:${colors.stripe};--frame:${colors.frame};--rims:${colors.rims}"><use href="#car"/></svg>`;
};

// Players with five or more tracks have an ID and a link that lasts. Everyone else opens by row.
const playerLink = player => player.i ? `#player/${player.i}` : '#player';

/* ---------- The road ---------- */

const LANE = 27;
const CAR = 44;
const LANE_ORDER = { 2: [0, 1], 3: [1, 0, 2], 4: [1, 3, 0, 2], 5: [2, 0, 4, 1, 3], 6: [2, 5, 1, 4, 0, 3], 7: [3, 1, 5, 0, 4, 2, 6], 8: [3, 6, 1, 4, 7, 0, 5, 2], 9: [4, 1, 7, 3, 6, 0, 8, 2, 5] };

function renderRoad(animate = true) {
    const road = $('#road'), list = $('#cars');
    const board = boardFor(view.mode);
    const upright = road.clientWidth < 700;
    const rows = board.slice(0, upright ? 10 : 30);
    if (!rows.length || !road.clientWidth) return;

    // Distances run back from the finish, where the leader's nose is. One scale for everyone, so the gaps are real.
    const length = upright ? 540 : road.clientWidth;
    const beyond = upright ? 34 : 64;
    const behind = upright ? 40 : 70;
    const lead = rows[0].stats[RATING];
    const scale = (length - beyond - behind - CAR) / Math.max(1, lead - rows.at(-1).stats[RATING]);
    const distances = rows.map(row => (lead - row.stats[RATING]) * scale);
    const { count, lanes } = packLanes(distances, CAR, 5);
    const order = LANE_ORDER[count] || lanes.map((_, index) => index);
    const edge = 6, kerb = 4, paintStrip = upright ? 54 : 30;
    const across = edge * 2 + kerb * 2 + count * LANE + paintStrip + 6;
    const laneTop = lane => edge + kerb + 4 + (upright ? paintStrip : 0) + lane * LANE;

    road.classList.toggle('upright', upright);
    road.classList.toggle('still', !animate);
    road.style.height = `${upright ? length : across}px`;
    road.style.setProperty('--name-room', `${road.clientWidth - across - 54}px`);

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
    for (let mark = Math.ceil(rows.at(-1).stats[RATING] / 500) * 500; mark < lead - 20; mark += 500) {
        const along = beyond + (lead - mark) * scale;
        art += rect(along, edge + kerb, 4, inner, 'var(--checkpoint)');
        const side = along - beyond < 76 ? 'x="' + (length - along - 12) + '" text-anchor="end"' : 'x="' + (length - along + 8) + '"';
        art += upright ? `<text x="${edge + kerb + 6}" y="${along + 22}">${whole(mark)}</text>`
            : `<text ${side} y="${across - edge - kerb - 10}">${whole(mark)}</text>`;
    }
    const square = 9;
    for (let side = 0; side * square < inner; side++) for (let step = 0; step < 2; step++) {
        art += rect(beyond - 4 - (step + 1) * square, edge + kerb + side * square, square, Math.min(square, inner - side * square), (side + step) % 2 ? '#fff' : 'var(--edge)');
    }

    // Cars. Existing ones drive to their new spot; new ones come in from the back of the road.
    const old = new Map([...list.children].map(item => [item.dataset.key, item]));
    let labelEnd = -Infinity;
    rows.forEach((row, index) => {
        const { player } = row;
        const key = player.i || player.u;
        const lane = laneTop(order[lanes[index]]);
        const across0 = lane + (LANE - Math.round(CAR * 30 / 56)) / 2;
        const along = beyond + distances[index];
        const at = upright ? `translate(${across0 + CAR * 30 / 56}px, ${along}px)` : `translate(${length - along - CAR}px, ${across0}px)`;
        let item = old.get(key);
        old.delete(key);
        if (!item) {
            item = document.createElement('li');
            item.dataset.key = key;
            item.innerHTML = '<a class="car"></a>';
            item.firstChild.style.transform = upright ? `translate(${across0 + CAR * 30 / 56}px, ${length + 60}px)` : `translate(${-CAR - 40}px, ${across0}px)`;
        }
        if (list.children[index] !== item) list.insertBefore(item, list.children[index] || null);
        const link = item.firstChild;
        link.href = playerLink(player);
        link.dataset.rank = player.r;
        link.setAttribute('aria-label', `${player.u}, ${ordinal(row.stats[RANK])}, rating ${whole(row.stats[RATING])}`);
        link.innerHTML = carArt(player, CAR) + `<span class="car-name"><b>${row.stats[RANK]}</b> ${nameHtml(player)}</span>`;
        const label = link.lastChild;
        if (upright) {
            // Names sit beside the road, spaced so they can be read and tapped, each tied to its car by a line.
            link.firstChild.style.cssText += ';transform-origin:0 0;transform:rotate(-90deg) translate(-44px, -24px)';
            const top = Math.max(along + CAR / 2 - 13, labelEnd);
            labelEnd = top + 28;
            label.style.left = `${across + 20 - (across0 + CAR * 30 / 56)}px`;
            label.style.top = `${top - along}px`;
            art += `<path d="M${across + 1} ${along + CAR / 2}L${across + 15} ${top + 13}" stroke="#fff" fill="none"/>`;
        }
        link.dataset.at = at;
    });
    for (const item of old.values()) item.remove();
    $('#road-art').outerHTML = `<svg class="road-art" id="road-art" width="${upright ? across + 16 : width}" height="${height}" aria-hidden="true">${art}</svg>`;

    if (!upright) {
        // A name is printed behind its car when nothing in that lane is in the way.
        const cars = [...list.children].map(item => item.firstChild);
        cars.forEach((link, index) => {
            const label = link.lastChild;
            const next = lanes.indexOf(lanes[index], index + 1);
            const room = (next < 0 ? length - beyond - 8 : distances[next]) - distances[index] - CAR;
            label.classList.toggle('tight', label.offsetWidth > room);
        });
    }
    void list.offsetWidth;
    for (const item of list.children) item.firstChild.style.transform = item.firstChild.dataset.at;
    $('#road-rest').textContent = `${plural(board.length - rows.length, 'more player')} back that way`;
}

function renderHeadline() {
    const [first, second] = boardFor(view.mode);
    if (!first) return;
    const gap = second ? Math.round(first.stats[RATING]) - Math.round(second.stats[RATING]) : 0;
    const where = view.mode === 'ALL' ? '' : ` at ${view.mode}`;
    $('#headline').innerHTML = `<span>${nameHtml(first.player)} is #1${where}.</span>`
        + (second ? `<span>${nameHtml(second.player)} is ${gap ? `${plural(gap, 'point')} back` : 'level on points'}.</span>` : '');
}

/* ---------- The table ---------- */

const SORTS = {
    rank: row => row.stats[RANK],
    name: row => row.player.u.toLowerCase(),
    rating: row => row.stats[RATING],
    best6: row => row.stats[BEST6],
    best15: row => row.stats[BEST15],
    records: row => row.stats[RECORDS],
    top5: row => row.stats[TOP5],
    tracks: row => row.stats[TRACKS],
};

function applyFiltersAndSort(resetPage = true) {
    const search = view.search.toLowerCase();
    const value = SORTS[view.sort.by];
    const way = view.sort.up ? 1 : -1;
    shown = boardFor(view.mode)
        .filter(row => (!search || row.player.u.toLowerCase().includes(search))
            && (view.type === 'ALL' || row.player.c === view.type)
            && (!view.recordsOnly || row.stats[RECORDS] > 0));
    if (!(view.sort.by === 'rank' && view.sort.up)) {
        shown = shown.map(row => [value(row), row])
            .sort(([a, rowA], [b, rowB]) => a < b ? -way : a > b ? way : rowA.stats[RANK] - rowB.stats[RANK])
            .map(([, row]) => row);
    }
    const pages = Math.max(1, Math.ceil(shown.length / view.rows));
    view.page = resetPage ? 1 : Math.min(view.page, pages);
    renderTable();
}

function renderTable() {
    const start = (view.page - 1) * view.rows;
    const rows = shown.slice(start, start + view.rows);
    const lead = Math.round(boardFor(view.mode)[0]?.stats[RATING] ?? 0);
    const count = number => number ? number.toLocaleString('en-US') : '<span class="zero">0</span>';
    const focused = document.activeElement?.closest('#board-rows a[href*="/"]')?.getAttribute('href');
    $('#board-rows').innerHTML = rows.map(({ player, stats, place6, place15 }) => {
        const behind = lead - Math.round(stats[RATING]);
        return `<tr>
            <td>${stats[RANK].toLocaleString('en-US')}</td>
            <td class="left player"><a href="${playerLink(player)}" data-rank="${player.r}">${player.k ? carArt(player, 30) : '<svg width="30" height="16" aria-hidden="true"></svg>'}${nameHtml(player)}</a></td>
            <td class="rating">${whole(stats[RATING])}</td>
            <td class="wide">${behind ? whole(behind) : ''}</td>
            <td class="wide">${stats[BEST6].toFixed(1)}<small>${place6.toLocaleString('en-US')}</small></td>
            <td class="wide">${stats[BEST15].toFixed(1)}<small>${place15.toLocaleString('en-US')}</small></td>
            <td>${count(stats[RECORDS])}</td>
            <td class="narrow">${count(stats[TOP5])}</td>
            <td class="narrow">${stats[TRACKS]}</td>
        </tr>`;
    }).join('') || '<tr><td class="none" colspan="9">Nobody matches that. Check the spelling, or clear a filter.</td></tr>';

    if (focused) $(`#board-rows a[href="${focused}"]`)?.focus();

    for (const button of document.querySelectorAll('#board thead button')) {
        const active = button.dataset.sort === view.sort.by;
        const header = button.closest('th');
        if (active) header.setAttribute('aria-sort', view.sort.up ? 'ascending' : 'descending'); else header.removeAttribute('aria-sort');
    }
    $('#sort-menu').value = `${view.sort.by}-${view.sort.up ? 'up' : 'down'}`;
    renderPagination(start, rows.length);
}

function renderPagination(start, count) {
    const pages = Math.ceil(shown.length / view.rows);
    $('#page-info').textContent = count ? `${(start + 1).toLocaleString('en-US')} to ${(start + count).toLocaleString('en-US')} of ${plural(shown.length, 'player')}` : '0 players';
    const nav = $('#page-nav');
    nav.hidden = pages <= 1;
    if (pages <= 1) return;
    const first = Math.max(1, Math.min(view.page - 2, pages - 4));
    const numbers = Array.from({ length: Math.min(5, pages) }, (_, index) => first + index);
    nav.innerHTML = `<button data-page="${view.page - 1}" ${view.page === 1 ? 'disabled' : ''}>Previous</button>`
        + numbers.map(number => `<button data-page="${number}" ${number === view.page ? 'aria-current="page"' : ''}>${number.toLocaleString('en-US')}</button>`).join('')
        + `<button data-page="${view.page + 1}" ${view.page === pages ? 'disabled' : ''}>Next</button>`
        + `<label class="narrow">Go to page <input type="number" id="page-jump" min="1" max="${pages}" value="${view.page}"></label>`;
}

function goToPage(number) {
    const pages = Math.max(1, Math.ceil(shown.length / view.rows));
    view.page = Math.min(pages, Math.max(1, Number(number) || 1));
    renderTable();
    $('#table').scrollIntoView({ block: 'start' });
}

function handleSort(by, up = by === view.sort.by ? !view.sort.up : by === 'rank' || by === 'name') {
    view.sort = { by, up };
    applyFiltersAndSort();
}

function renderTypeCounts() {
    const rows = boardFor(view.mode), types = { ALL: rows.length };
    for (const { player } of rows) types[player.c] = (types[player.c] || 0) + 1;
    for (const option of $('#type-filter').options) option.textContent = `${option.dataset.name} (${(types[option.value] || 0).toLocaleString('en-US')})`;
}

function setMode(mode) {
    view.mode = mode;
    for (const button of document.querySelectorAll('#modes button')) button.setAttribute('aria-pressed', String(button.dataset.mode === mode));
    renderHeadline();
    renderRoad();
    renderTypeCounts();
    applyFiltersAndSort();
}

/* ---------- Player sheet ---------- */

let opened = null;          // the player on the sheet
let cameFromPage = false;   // true when the sheet was opened from a link here, so Back has somewhere to go

function mapHtml(track, box) {
    const [x, y, width, height, environment] = TRACK_MAPS[track] || [0, 0, 0, 0, 'Summer'];
    if (!width) return `<span class="slot-map ${environment}"></span>`;
    const fit = Math.min(box / width, box / height);
    const scale = fit >= 1 ? Math.floor(fit) : fit;
    const style = [`width:${width * scale}px`, `height:${height * scale}px`, `background-position:${-x * scale}px ${-y * scale}px`,
        `background-size:${TRACK_MAPS_SIZE[0] * scale}px ${TRACK_MAPS_SIZE[1] * scale}px`, scale < 1 ? 'image-rendering:auto' : ''].join(';');
    return `<span class="slot-map ${environment}"><span class="map" style="${style}"></span></span>`;
}

function slotsHtml(player, from, to, box) {
    let html = '';
    for (let slot = from; slot < to; slot++) {
        const run = player.trk[slot];
        html += run ? `<li class="slot">${mapHtml(run.t, box)}<p><span class="where">${ordinal(run.r)}</span> ${escapeHtml(run.t)}</p><p>${run.s.toFixed(1)} points</p></li>`
            : '<li class="slot"><span class="slot-map empty"></span><p>Empty</p><p>0 points</p></li>';
    }
    return html;
}

function summaryFor(player) {
    const total = TRACK_WEIGHTS_DATA.length;
    const time = `top ${whole(RULES.listLength)} time`;
    const best = player.trk.reduce((top, run) => run.r < top.r ? run : top, player.trk[0]);
    if (player.tt === 1) return `One ${time} so far: ${ordinal(best.r)} on ${best.t}.`;
    const reach = `a ${time} on ${player.tt === total ? `all ${total}` : `${player.tt} of the ${total}`} tracks`;
    const start = player.wt ? plural(player.wt, 'world record') : `Best position is ${ordinal(best.r)}, on ${best.t}`;
    return `${start}, and ${reach}.`;
}

function renderPlayer(player) {
    const small = innerWidth < 900;
    const row = boardFor('ALL').find(item => item.player === player);
    const place = number => `<small>${number.toLocaleString('en-US')}</small>`;
    const modeRow = mode => {
        const stats = statsFor(player, mode);
        if (!stats[RANK]) return `<tr><td>${mode}</td><td colspan="6">No tracks yet</td></tr>`;
        return `<tr><td>${mode}</td><td class="lead">${whole(stats[RATING])}${place(stats[RANK])}</td><td class="narrow">${stats[BEST6].toFixed(1)}</td><td class="narrow">${stats[BEST15].toFixed(1)}</td><td>${stats[RECORDS]}</td><td>${stats[TOP5]}</td><td>${stats[TRACKS]} of ${stats[TOTAL]}</td></tr>`;
    };
    const official = TRACK_WEIGHTS_DATA.filter(track => track.m).length;
    const share = Math.round(player.db);
    $('#player-content').innerHTML = `
        <div class="player-top">
            ${carArt(player, 176)}
            <div><h2 id="player-name" tabindex="-1" autofocus>${nameHtml(player)}</h2><p>${ordinal(player.r)} of ${PLAYERS.length.toLocaleString('en-US')}</p></div>
            <button class="plain-button player-close" id="player-close"><span>Close</span></button>
        </div>
        <div class="player-body">
            <p class="summary">${escapeHtml(summaryFor(player))}</p>
            <table class="facts">
                <thead><tr><th></th><th>Rating</th><th class="narrow">Best 6</th><th class="narrow">Best 15</th><th>WRs</th><th>Top 5s</th><th>Tracks</th></tr></thead>
                <tbody>
                    <tr><td>All tracks</td><td class="lead">${whole(player.g)}${place(player.r)}</td><td class="narrow">${player.p.toFixed(1)}${place(row.place6)}</td><td class="narrow">${player.v.toFixed(1)}${place(row.place15)}</td><td>${player.wt}</td><td>${player.t5}</td><td>${player.tt} of ${TRACK_WEIGHTS_DATA.length}</td></tr>
                    ${modeRow('Fullspeed')}${modeRow('Technical')}
                </tbody>
            </table>
            <section>
                <h3>Best 6 averages ${player.p.toFixed(1)}</h3>
                <ol class="slots six">${slotsHtml(player, 0, 6, small ? 92 : 124)}</ol>
            </section>
            <section>
                <h3>Nine more make a Best 15 of ${player.v.toFixed(1)}</h3>
                <ol class="slots nine">${slotsHtml(player, 6, 15, small ? 52 : 76)}</ol>
            </section>
            <table class="facts">
                <thead><tr><th></th><th>WRs</th><th>Tracks</th><th>Share of points</th></tr></thead>
                <tbody>
                    <tr><td>Official</td><td>${player.wm}</td><td>${player.tm} of ${official}</td><td>${share}%</td></tr>
                    <tr><td>Community</td><td>${player.wc}</td><td>${player.tc} of ${TRACK_WEIGHTS_DATA.length - official}</td><td>${100 - share}%</td></tr>
                </tbody>
            </table>
            <div class="player-actions">
                ${player.t10 ? `<p>Top 3 on ${plural(player.t3, 'track')}, top 5 on ${player.t5}, top 10 on ${player.t10}.</p>` : ''}
                ${player.i ? '<button class="plain-button" id="player-copy"><span>Copy link</span></button>' : ''}
            </div>
        </div>`;
}

function openPlayerSheet(player) {
    opened = player;
    renderPlayer(player);
    const sheet = $('#player-sheet');
    if (!sheet.open) sheet.showModal();
    sheet.scrollTop = 0;
    document.title = `${player.u} on PolyRanked`;
}

function closePlayerSheet() {
    if (!opened) return;
    opened = null;
    $('#player-sheet').close();
    document.title = 'PolyRanked: fan-made PolyTrack rankings';
}

// Close button, Escape and clicks outside all go through the address bar, so Back always agrees with the page.
function leavePlayer() {
    if (cameFromPage) history.back();
    else { history.replaceState(null, '', '#rankings'); route(); }
}

// IDs survive a live update. Players without one are matched by name and the tracks they're on.
function findAgain(player) {
    if (player.i) return PLAYERS.find(other => other.i === player.i);
    const tracks = new Set(player.trk.map(run => run.t));
    const overlap = other => other.trk.filter(run => tracks.has(run.t)).length / Math.max(tracks.size, other.trk.length);
    const distance = other => Math.abs(other.g - player.g);
    return PLAYERS.filter(other => other.u === player.u && overlap(other) > 0)
        .sort((a, b) => overlap(b) - overlap(a) || distance(a) - distance(b))[0];
}

/* ---------- Pages ---------- */

const PAGES = { rankings: 'rankings', tracks: 'tracks', 'wr-vs-field': 'tracks', 'track-difficulty': 'tracks', 'how-it-works': 'how', methodology: 'how' };
let requested = null;       // player clicked, for those without an ID

function showPage(name) {
    const changed = name !== page;
    page = name;
    document.body.dataset.page = name;
    for (const section of document.querySelectorAll('[data-section]')) section.hidden = section.dataset.section !== name;
    for (const link of document.querySelectorAll('.nav a')) {
        if (link.dataset.page === name) link.setAttribute('aria-current', 'page'); else link.removeAttribute('aria-current');
    }
    if (changed && name === 'rankings' && PLAYERS.length) renderRoad(false);
}

function route() {
    const [name, id] = location.hash.slice(1).split('/');
    if (name !== 'player') {
        closePlayerSheet();
        showPage(PAGES[name] || 'rankings');
        return;
    }
    showPage(page);
    if (!PLAYERS.length) return;
    const player = id ? PLAYERS.find(other => other.i === id) : requested;
    $('#lost-player').hidden = Boolean(player);
    if (player) openPlayerSheet(player); else closePlayerSheet();
}

/* ---------- Live data ---------- */

// live-updates.js calls this with each new snapshot. Filters, page number and an open player all stay put.
function applyRankingSnapshot(snapshot) {
    const first = !PLAYERS.length;
    const data = snapshot.datasets;
    const replaceArray = (target, source) => { target.length = 0; for (const value of source) target.push(value); };
    const replaceObject = (target, source) => { for (const key of Object.keys(target)) delete target[key]; Object.assign(target, source); };
    replaceArray(PLAYERS, data.PLAYERS);
    replaceArray(TRACK_WEIGHTS_DATA, data.TRACK_WEIGHTS_DATA);
    replaceObject(TRACK_DOMAINS, data.TRACK_DOMAINS);
    replaceObject(TRACK_SUBGENRES, data.TRACK_SUBGENRES);
    replaceObject(TRACK_STYLES, data.TRACK_STYLES);
    replaceObject(WORLD_RECORD_FIELD_DATA, data.WORLD_RECORD_FIELD_DATA || { main_tracks: [], community_tracks: [], main_tracks_tas: [], community_tracks_tas: [] });
    boards = {};

    $('#footer-last-updated').textContent = new Date(snapshot.generated_at).toISOString().slice(0, 16).replace('T', ' ') + ' UTC';

    document.body.removeAttribute('data-live-loading');
    $('#loading-state').hidden = true;
    renderHeadline();
    renderRoad(!stillMotion.matches);
    renderTypeCounts();
    applyFiltersAndSort(false);
    if (requested) requested = findAgain(requested) || null;
    if (opened) {
        const same = findAgain(opened);
        if (same) { opened = same; renderPlayer(same); } else leavePlayer();
    }
    if (first) route();
}

/* ---------- Clicks and keys ---------- */

$('#type-filter').title = `Mostly means ${RULES.mostlyShare * 100}% or more of their points`;
$('#modes').addEventListener('click', event => {
    const button = event.target.closest('button');
    if (button) setMode(button.dataset.mode);
});
$('#search').addEventListener('input', event => { view.search = event.target.value.trim(); applyFiltersAndSort(); });
$('#type-filter').addEventListener('change', event => { view.type = event.target.value; applyFiltersAndSort(); });
$('#records-only').addEventListener('change', event => { view.recordsOnly = event.target.checked; applyFiltersAndSort(); });
$('#row-count').addEventListener('change', event => { view.rows = Number(event.target.value); applyFiltersAndSort(); });
$('#sort-menu').addEventListener('change', event => { const [by, way] = event.target.value.split('-'); handleSort(by, way === 'up'); });
$('#board thead').addEventListener('click', event => {
    const button = event.target.closest('button');
    if (button) handleSort(button.dataset.sort);
});
$('#page-nav').addEventListener('click', event => {
    const button = event.target.closest('button');
    if (button) goToPage(button.dataset.page);
});
$('#page-nav').addEventListener('change', event => { if (event.target.id === 'page-jump') goToPage(event.target.value); });

document.addEventListener('click', event => {
    const link = event.target.closest('a[data-rank]');
    if (!link || event.ctrlKey || event.metaKey || event.shiftKey) return;
    requested = PLAYERS.find(player => player.r === Number(link.dataset.rank)) || null;
    cameFromPage = true;
});
$('#player-sheet').addEventListener('cancel', event => { event.preventDefault(); leavePlayer(); });
$('#player-sheet').addEventListener('click', event => {
    if (event.target === event.currentTarget || event.target.closest('#player-close')) return leavePlayer();
    const copy = event.target.closest('#player-copy');
    if (copy) navigator.clipboard.writeText(location.href).then(() => { copy.firstChild.textContent = 'Copied'; }, () => { copy.firstChild.textContent = 'Copy the address bar'; });
});

window.addEventListener('hashchange', route);
let roadWidth = 0;
new ResizeObserver(([entry]) => {
    const width = Math.round(entry.contentRect.width);
    if (width === roadWidth || !PLAYERS.length || page !== 'rankings') return;
    roadWidth = width;
    renderRoad(false);
}).observe($('#road'));
document.fonts?.ready.then(() => { if (PLAYERS.length && page === 'rankings') renderRoad(false); });
route();

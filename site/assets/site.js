// Page code for PolyRanked. The data constants live in the page shell and live-updates.js fills them.
'use strict';

const { RULES, paint, carStyle, inDaylight, ratingMarks, packLanes, pointsFor, slotShare, ordinal } = PolyRules;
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

// Redraws part of the page and puts the keyboard focus back on the link or button that had it.
function redraw(box, draw) {
    const at = box.contains(document.activeElement) ? document.activeElement : null;
    const same = at?.id ? `#${at.id}` : at?.hash?.includes('/') ? `a[href="${at.getAttribute('href')}"]` : '';
    draw();
    if (same && !box.contains(document.activeElement)) box.querySelector(same)?.focus({ preventScroll: true });
}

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

const carArt = (colors, width) => `<svg class="car-art" width="${width}" height="${Math.round(width * 30 / 56)}" viewBox="0 0 56 30" aria-hidden="true" style="${['body', 'stripe', 'frame', 'rims'].map(part => `--${part}:${inDaylight(colors[part])}`).join(';')}"><use href="#car"/></svg>`;

// Players with five or more tracks have an ID and a link that lasts. Everyone else opens by row.
const playerLink = player => player.i ? `#player/${player.i}` : '#player';

/* ---------- The road ---------- */

// 'road3d' is the 3D track. Change this to 'road-flat' to bring back the flat road.
const ROAD = 'road3d';
let road = null;

async function openRoad(kind) {
    const { createRoad } = await import(`./${kind}.js?v=ASSET_VERSION`);
    road = await createRoad({
        stage: $('#road'), list: $('#cars'), packLanes, carArt, still: stillMotion,
        keepClear: () => Array.from(document.querySelectorAll('.logo, .nav, #headline, #modes button'), part => part.getBoundingClientRect()),
    });
    // The picture can disappear, for example when a phone runs out of graphics memory.
    road.lost.then(() => { road.remove(); road = null; useFlatRoad(); });
    if (PLAYERS.length && page === 'rankings') renderRoad();
}
const useFlatRoad = () => openRoad('road-flat');

function renderRoad(animate = true) {
    const board = boardFor(view.mode), stage = $('#road');
    if (!road || !board.length || !stage.clientWidth) return;
    redraw($('#cars'), () => {
        const seen = new Set();
        const items = [];
        for (const { player, stats } of board) {
            if (items.length >= 30) break;
            const rank = stats[RANK];
            const displayName = String(player.u ?? '').trim();
            if (!Number.isFinite(rank) || rank < 1 || !Number.isFinite(stats[RATING]) || !displayName) continue;
            const key = player.i ? String(player.i) : `row-${player.r}`;
            if (seen.has(key)) continue;
            seen.add(key);
            items.push({
                key,
                player: player.r,
                rank,
                name: displayName,
                rating: stats[RATING],
                paint: carStyle(player.k),
                href: playerLink(player),
                tag: `<b>${rank}</b> <bdi>${escapeHtml(displayName)}</bdi>`,
                spoken: `${displayName}, ${ordinal(rank)}, rating ${whole(stats[RATING])}`,
            });
        }
        road.show(items, animate && !stillMotion.matches, ratingMarks(items));
    });
    const shown = $('#cars').children.length;
    $('#road-rest').textContent = `${plural(board.length - shown, 'more player')}`;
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

// The bar behind each row compares players on whatever the table is sorted by.
const MEASURES = { best6: BEST6, best15: BEST15, records: RECORDS, top5: TOP5, tracks: TRACKS };

const cell = (name, html) => `<td role="cell" class="${name}">${html}</td>`;
const driverHtml = player => `<span class="tile" data-paint="${escapeHtml(player.k)}"></span><a href="${playerLink(player)}" data-rank="${player.r}">${nameHtml(player)}</a>`;

function renderTable() {
    const start = (view.page - 1) * view.rows, rows = shown.slice(start, start + view.rows);
    const board = boardFor(view.mode), { by, up } = view.sort;
    const lead = Math.round(board[0]?.stats[RATING] ?? 0);
    const measure = MEASURES[by] ?? RATING;
    const longest = board.reduce((most, row) => Math.max(most, row.stats[measure]), 1);
    // The first three rows are bigger, as long as the list is a ranking and nothing is filtered out.
    const podium = !start && shown.length === board.length && by !== 'name' && up === (by === 'rank');
    const count = number => number ? number.toLocaleString('en-US') : '<span class="zero">0</span>';
    $('#board').dataset.by = measure === RATING ? 'rating' : by;
    $('#board').classList.toggle('long', rows.some(row => row.stats[RANK] >= 1000));
    const rowHtml = ({ player, stats, place6, place15 }, index) => {
        const behind = lead - Math.round(stats[RATING]), big = podium && index < 3;
        return `<tr role="row" class="${big ? index ? 'big' : 'big first' : ''}" style="--share:${Math.max(0, stats[measure] / longest).toFixed(4)}">`
            + cell(stats[RANK] < 1000 ? 'rank' : 'rank long', `<span class="bar"></span>${stats[RANK].toLocaleString('en-US')}`)
            + cell('player', driverHtml(player))
            + cell('rating', whole(stats[RATING]))
            + cell('behind', behind ? whole(behind) : '')
            + cell('best6', `${stats[BEST6].toFixed(1)}<small>${place6.toLocaleString('en-US')}</small>`)
            + cell('best15', `${stats[BEST15].toFixed(1)}<small>${place15.toLocaleString('en-US')}</small>`)
            + cell('records', count(stats[RECORDS]))
            + cell('top5', count(stats[TOP5]))
            + cell('tracks', stats[TRACKS])
            + '</tr>';
    };
    redraw($('#board-rows'), () => { $('#board-rows').innerHTML = rows.map(rowHtml).join('') || '<tr role="row"><td role="cell" class="none">No matching players.</td></tr>'; });
    paintTiles($('#board-rows'));

    for (const button of document.querySelectorAll('#board thead button')) {
        const header = button.closest('th');
        if (button.dataset.sort === by) header.setAttribute('aria-sort', up ? 'ascending' : 'descending'); else header.removeAttribute('aria-sort');
    }
    // Headers can reverse the order. Keep that choice visible when the window gets narrower.
    const menu = $('#sort-menu');
    menu.querySelector('[data-reversed]')?.remove();
    const choice = `${by}-${up ? 'up' : 'down'}`;
    menu.value = choice;
    if (!menu.value) {
        const label = menu.querySelector(`[value^="${by}-"]`).textContent;
        const option = new Option(`${label} (reversed)`, choice, false, true);
        option.dataset.reversed = '';
        menu.add(option);
    }
    renderPagination(start, rows.length);
}

// Each row gets a picture of its player's car. Older snapshots have no paint, so use a grey car.
let pictures = null;
const picturesReady = import('./car-pictures.js?v=ASSET_VERSION').then(module => { pictures = module; }, () => { pictures = {}; }).then(() => paintTiles(document));
function paintTiles(place) {
    if (!pictures) return;
    // Measure every tile before changing any, so the browser only lays the table out once.
    const sharp = Math.min(2, devicePixelRatio), tiles = [...place.querySelectorAll('.tile:empty')].map(tile => [tile, tile.clientWidth * sharp]);
    const jobs = [];
    for (const [tile, width] of tiles) {
        if (!width) continue;     // on a hidden page
        if (!tile.dataset.paint) {
            tile.innerHTML = carArt(paint(), 64);
            continue;
        }
        const canvas = document.createElement('canvas');
        Object.assign(canvas, { width: Math.round(width), height: Math.round(width * 0.64) });
        tile.append(canvas);
        jobs.push({ canvas, paint: carStyle(tile.dataset.paint) });
    }
    try { pictures.takePictures(jobs); }
    catch { for (const { canvas, paint } of jobs) canvas.outerHTML = carArt(paint, 64); }
}

function renderPagination(start, count) {
    const pages = Math.ceil(shown.length / view.rows);
    $('#page-info').textContent = count ? `${(start + 1).toLocaleString('en-US')} to ${(start + count).toLocaleString('en-US')} of ${plural(shown.length, 'player')}` : '0 players';
    const nav = $('#page-nav');
    nav.hidden = $('#page-jump-label').hidden = pages <= 1;
    if (pages <= 1) return;
    const first = Math.max(1, Math.min(view.page - 2, pages - 4));
    const numbers = Array.from({ length: Math.min(5, pages) }, (_, index) => first + index);
    nav.innerHTML = `<button data-page="${view.page - 1}" ${view.page === 1 ? 'disabled' : ''}><span>Previous</span></button>`
        + numbers.map(number => `<button data-page="${number}" ${number === view.page ? 'aria-current="page"' : ''}><span>${number.toLocaleString('en-US')}</span></button>`).join('')
        + `<button data-page="${view.page + 1}" ${view.page === pages ? 'disabled' : ''}><span>Next</span></button>`;
    Object.assign($('#page-jump'), { max: pages, value: view.page });
}

function goToPage(number) {
    const pages = Math.max(1, Math.ceil(shown.length / view.rows));
    view.page = Math.max(1, Math.min(pages, Math.trunc(Number(number)) || 1));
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

function mapHtml(track, box) {
    const [x, y, width, height, environment] = TRACK_MAPS[track] || [0, 0, 0, 0, 'Summer'];
    if (!width) return `<span class="slot-map ${environment}"></span>`;
    const fit = Math.min(box / width, box / height);
    const scale = fit >= 1 ? Math.floor(fit * devicePixelRatio) / devicePixelRatio : fit;     // whole screen pixels stay crisp
    const style = [`width:${width * scale}px`, `height:${height * scale}px`, `background-position:${-x * scale}px ${-y * scale}px`,
        `background-size:${TRACK_MAPS_SIZE[0] * scale}px ${TRACK_MAPS_SIZE[1] * scale}px`, scale < 1 ? 'image-rendering:auto' : ''].join(';');
    return `<span class="slot-map ${environment}"><span class="map" style="${style}"></span></span>`;
}

function slotsHtml(player, from, to, box) {
    let html = '';
    for (let slot = from; slot < to; slot++) {
        const run = player.trk[slot];
        html += run ? `<li class="slot"><a href="${trackLink(run.t)}">${mapHtml(run.t, box)}<p><span class="where">${ordinal(run.r)}</span> ${escapeHtml(run.t)}</p><p>${run.s.toFixed(1)} points</p></a></li>`
            : '<li class="slot"><span class="slot-map empty"></span><p>Empty</p><p>0 points</p></li>';
    }
    return html;
}

const CLOSE_ICON = '<svg width="20" height="20" viewBox="0 0 20 20" aria-hidden="true"><path d="M4 4l12 12M16 4L4 16" stroke="currentColor" stroke-width="2.5"/></svg>';

function summaryFor(player) {
    const total = TRACK_WEIGHTS_DATA.length;
    const best = player.trk.reduce((top, run) => run.r < top.r ? run : top, player.trk[0]);
    if (player.tt === 1) return `1 top ${whole(RULES.listLength)} time: ${ordinal(best.r)} on ${best.t}.`;
    const start = player.wt ? plural(player.wt, 'WR') : `Best: ${ordinal(best.r)} on ${best.t}`;
    const reach = `${player.tt} of ${total} tracks in top ${whole(RULES.listLength)}`;
    return `${start}, ${reach}.`;
}

function renderPlayer(player) {
    const small = innerWidth < 900;
    const row = boardFor('ALL').find(item => item.player === player);
    const place = number => `<small>${number.toLocaleString('en-US')}</small>`;
    const modeRow = mode => {
        const stats = statsFor(player, mode);
        if (!stats[RANK]) return `<tr><td>${mode}</td><td colspan="6">Unranked</td></tr>`;
        return `<tr><td>${mode}</td><td class="lead">${whole(stats[RATING])}${place(stats[RANK])}</td><td class="narrow">${stats[BEST6].toFixed(1)}</td><td class="narrow">${stats[BEST15].toFixed(1)}</td><td>${stats[RECORDS]}</td><td>${stats[TOP5]}</td><td>${stats[TRACKS]} of ${stats[TOTAL]}</td></tr>`;
    };
    const official = TRACK_WEIGHTS_DATA.filter(track => track.m).length;
    const share = Math.round(player.db);
    $('#sheet-content').innerHTML = `
        <div class="sheet-top">
            <canvas class="player-car" aria-hidden="true"></canvas>
            <div class="sheet-title"><h2 id="sheet-name" tabindex="-1" autofocus>${nameHtml(player)}</h2><p>${ordinal(player.r)} of ${PLAYERS.length.toLocaleString('en-US')}</p></div>
            <button class="sheet-close" id="sheet-close" type="button" aria-label="Close">${CLOSE_ICON}</button>
        </div>
        <div class="sheet-body">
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
                <h3>Next 9 (Best 15: ${player.v.toFixed(1)})</h3>
                <ol class="slots nine">${slotsHtml(player, 6, 15, small ? 56 : 76)}</ol>
            </section>
            <table class="facts">
                <thead><tr><th></th><th>WRs</th><th>Tracks</th><th>Share of points</th></tr></thead>
                <tbody>
                    <tr><td>Official</td><td>${player.wm}</td><td>${player.tm} of ${official}</td><td>${share}%</td></tr>
                    <tr><td>Community</td><td>${player.wc}</td><td>${player.tc} of ${TRACK_WEIGHTS_DATA.length - official}</td><td>${100 - share}%</td></tr>
                </tbody>
            </table>
            <div class="sheet-actions">
                ${player.t10 ? `<p>Top 3: ${player.t3} · Top 5: ${player.t5} · Top 10: ${player.t10}</p>` : ''}
                ${player.i ? '<button class="plain-button" id="sheet-copy" type="button"><span>Copy link</span></button>' : ''}
            </div>
        </div>`;
}

// Puts their car on the sheet once the sheet has a size. Drag it to turn it.
function parkOnSheet(player, spin) {
    picturesReady.then(() => {
        const canvas = $('#sheet-content .player-car');
        if (!canvas || opened !== player) return;
        const colors = carStyle(player.k), sharp = Math.min(2, devicePixelRatio);
        Object.assign(canvas, { width: Math.round(canvas.clientWidth * sharp), height: Math.round(canvas.clientHeight * sharp) });
        try { pictures.turntable(canvas, colors, spin && !stillMotion.matches); }
        catch { canvas.outerHTML = carArt(colors, 240); }
    });
}

/* ---------- Opening and closing sheets ---------- */

let opened = null;          // the player or track on the sheet
let depth = 0;              // sheets opened from links since the page itself, so Close can skip back over all of them
let viaLink = false;        // a link to a sheet was just clicked
let leaving = false;        // Close was just pressed
const clicked = [];         // the player clicked at each depth, for those without an ID

function openSheet(item) {
    const sheet = $('#sheet'), isPlayer = 'trk' in item;
    opened = item;
    if (isPlayer) renderPlayer(item); else renderTrack(item);
    if (!sheet.open) sheet.showModal(); else $('#sheet-name').focus();
    sheet.scrollTop = 0;
    if (isPlayer) parkOnSheet(item, true); else paintTiles($('#sheet-content'));
    document.title = `${isPlayer ? item.u : item.name} on PolyRanked`;
}

function closeSheet() {
    if (!opened) return;
    opened = null;
    $('#sheet').close();
    document.title = 'PolyRanked: fan-made PolyTrack rankings';
}

// Close button, Escape and clicks outside all go through the address bar, so Back always agrees with the page.
function leaveSheet() {
    if (depth) { leaving = true; history.go(-depth); }
    else { history.replaceState(null, '', page === 'how' ? '#how-it-works' : `#${page}`); route(); }
}

const findAgain = player => PolyRules.matchPlayer(player, PLAYERS);

/* ---------- Pages ---------- */

const PAGES = { rankings: 'rankings', tracks: 'tracks', 'wr-vs-field': 'tracks', 'track-difficulty': 'tracks', 'how-it-works': 'how', methodology: 'how' };

function showPage(name) {
    const changed = name !== page;
    page = name;
    document.body.dataset.page = name;
    for (const section of document.querySelectorAll('[data-section]')) section.hidden = section.dataset.section !== name;
    for (const link of document.querySelectorAll('.nav a')) {
        if (link.dataset.page === name) link.setAttribute('aria-current', 'page'); else link.removeAttribute('aria-current');
    }
    if (changed && name === 'rankings' && PLAYERS.length) { renderRoad(false); paintTiles($('#board-rows')); }
    if (changed) { renderTracks(); renderHow(); }
}

function route() {
    const [name, id] = location.hash.slice(1).split('/');
    if (viaLink) history.replaceState({ depth: (opened ? depth : 0) + 1 }, '');
    viaLink = false;
    depth = history.state?.depth || 0;
    $('#lost').hidden = true;
    const isSheet = name === 'player' || name === 'track', closing = leaving;
    leaving = false;
    if (closing && isSheet) return leaveSheet();     // the visit started on a sheet, from a shared link
    if (!isSheet) {
        closeSheet();
        showPage(PAGES[name] || 'rankings');
        return;
    }
    showPage(depth ? page : name === 'track' ? 'tracks' : 'rankings');
    if (!PLAYERS.length) return;
    const item = name === 'track' ? allTracks().find(track => trackLink(track.name) === `#track/${id}`) : id ? PLAYERS.find(player => player.i === id) : clicked[depth];
    if (item) return openSheet(item);
    closeSheet();
    if (name === 'player' && !id) return leaveSheet();     // reloaded on a player without an ID, so there's no telling who it was
    $('#lost').textContent = name === 'track' ? 'Track not found.' : 'Player not ranked.';
    $('#lost').hidden = false;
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
    trackRows = null;

    $('#footer-last-updated').textContent = new Date(snapshot.generated_at).toISOString().slice(0, 16).replace('T', ' ') + ' UTC';

    document.body.removeAttribute('data-live-loading');
    $('#loading-state').hidden = true;
    renderHeadline();
    renderRoad(!stillMotion.matches);
    renderTypeCounts();
    applyFiltersAndSort(false);
    fillNumbers();
    renderTracks();
    renderHow();
    clicked.forEach((player, index) => { clicked[index] = player && findAgain(player); });
    if (opened) {
        const isPlayer = 'trk' in opened, same = isPlayer ? findAgain(opened) : allTracks().find(track => track.name === opened.name);
        if (!same) leaveSheet();
        else {
            opened = same;
            redraw($('#sheet'), () => { if (isPlayer) { renderPlayer(same); parkOnSheet(same, false); } else renderTrack(same); });
            document.title = `${isPlayer ? same.u : same.name} on PolyRanked`;
        }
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
$('#page-jump').addEventListener('change', event => goToPage(event.target.value));

document.addEventListener('click', event => {
    const link = event.target.closest('a[href^="#player"], a[href^="#track/"]');
    if (!link || link.hash === location.hash || event.ctrlKey || event.metaKey || event.shiftKey) return;
    viaLink = true;
    if (link.dataset.rank) clicked[(opened ? depth : 0) + 1] = PLAYERS.find(player => player.r === Number(link.dataset.rank));
});
$('#sheet').addEventListener('cancel', event => { event.preventDefault(); leaveSheet(); });
$('#sheet').addEventListener('close', () => { if (opened && !$('#sheet').open) leaveSheet(); });     // browsers may close it on their own
$('#sheet').addEventListener('click', event => {
    if (event.target === event.currentTarget || event.target.closest('#sheet-close')) return leaveSheet();
    const copy = event.target.closest('#sheet-copy');
    if (copy) navigator.clipboard.writeText(location.href).then(() => { copy.firstChild.textContent = 'Copied'; }, () => { copy.firstChild.textContent = 'Copy the address bar'; });
});

window.addEventListener('hashchange', route);
// The flat road sets its own height, so only the 3D one has to follow a change in height.
let roadSize = null;
new ResizeObserver(([{ target, contentRect }]) => {
    const size = { width: Math.round(contentRect.width), height: Math.round(contentRect.height) };
    if (!size.width) return;
    const changed = roadSize && (size.width !== roadSize.width || size.height !== roadSize.height && !target.classList.contains('flat'));
    roadSize = size;
    if (changed && PLAYERS.length && page === 'rankings') renderRoad(false);
}).observe($('#road'));
addEventListener('DOMContentLoaded', route);
openRoad(ROAD).catch(error => { console.warn('No 3D here, using the flat road:', error.message); return useFlatRoad(); });

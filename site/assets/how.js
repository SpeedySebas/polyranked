// The How it works page. Its words are in template.html. This file fills in the numbers and runs the three toys.
'use strict';

const one = number => number.toFixed(1);
const PLACES = [1, 2, 3, 5, 10, 20, 50, 100, 200, 500, 1000, 3000, 10000, 40000];

// A staircase of values above a road, with a car you can drag along it. Each step to the right is a lower place.
// Places are spread by ratio: 1st to 10th takes as much road as 10th to 100th.
function ramp(root, { name, move }) {
    const input = root.querySelector('input'), lane = root.querySelector('.lane'), car = root.querySelector('.lane-car');
    let count = 1, values = () => 0, top = 1, drawCar = null, ready = false;
    const across = place => Math.log(place) / Math.log(count + 1);

    function show() {
        const place = Number(input.value), left = across(place), wide = across(place + 1) - left;
        car.style.setProperty('--at', `${((left + wide / 2) * 100).toFixed(2)}%`);
        const here = root.querySelector('.here'), high = values(place) / top * 196;
        for (const [key, value] of Object.entries({ x: left * 1000, width: Math.max(5, wide * 1000), y: 200 - high, height: high })) here.setAttribute(key, value.toFixed(1));
        input.setAttribute('aria-valuetext', move(place));
        drawCar?.(left * 26);
    }
    const drag = event => {
        const box = lane.getBoundingClientRect(), share = Math.min(1, Math.max(0, (event.clientX - box.left) / box.width));
        input.value = Math.min(count, Math.max(1, Math.floor(Math.exp(share * Math.log(count + 1)))));
        show();
    };
    root.addEventListener('pointerdown', event => {
        if (!event.target.closest('.lane, .steps')) return;
        event.preventDefault();
        input.focus({ preventScroll: true });
        root.setPointerCapture(event.pointerId);
        drag(event);
    });
    root.addEventListener('pointermove', event => { if (root.hasPointerCapture(event.pointerId)) drag(event); });
    input.addEventListener('input', show);
    input.setAttribute('aria-label', name);

    return {
        // firstPlace is where the car starts. After that it stays where the visitor left it.
        set(size, valueAt, firstPlace) {
            [count, values, top] = [size, valueAt, valueAt(1)];
            input.max = count;
            if (!ready) input.value = firstPlace;
            ready = true;
            // Draw every step on its own until they're too thin to see, then jump ahead a little at a time.
            let path = 'M0 200';
            for (let at = 1; at <= count;) {
                const next = Math.min(count + 1, Math.max(at + 1, Math.floor(at * (count + 1) ** 0.002)));
                path += `V${(200 - values(at) / top * 196).toFixed(1)}H${(across(next) * 1000).toFixed(1)}`;
                at = next;
            }
            root.querySelector('.stairs').setAttribute('d', `${path}V200Z`);
            root.querySelector('.lane-marks').innerHTML = PLACES.filter(at => at <= count).map(at => {
                const left = (across(at) + across(at + 1)) * 50;
                return `<span class="${[1, 3, 10, 100, 1000, 10000].includes(at) ? '' : 'minor'}" style="${left > 95 ? 'right:6px' : `left:${left.toFixed(2)}%;transform:translateX(-50%)`}">${ordinal(at)}</span>`;
            }).join('');
            show();
        },
        paint(colors) {
            const canvas = car.querySelector('canvas'), sharp = Math.min(2, devicePixelRatio);
            if (!canvas) return;        // it already has a flat car
            Object.assign(canvas, { width: Math.round(canvas.clientWidth * sharp), height: Math.round(canvas.clientHeight * sharp) });
            try { drawCar = pictures.driver(canvas, colors); show(); }
            catch { canvas.outerHTML = `<span class="flip">${carArt(colors, 84)}</span>`; }
        },
    };
}

/* ---------- The three toys ---------- */

const pointsRamp = ramp($('#toy-points'), { name: 'Place on the track', move(place) {
    const track = TRACK_WEIGHTS_DATA.find(row => row.t === $('#toy-track').value), points = pointsFor(place, track.w);
    $('#points-line').innerHTML = `${ordinal(place)} on <bdi>${escapeHtml(track.t)}</bdi> is worth <b>${one(points)}</b> points.`;
    return `${ordinal(place)}, ${one(points)} points`;
} });
// Show extra decimals near the top so a high place never rounds up to 100%.
function percentText(share) {
    if (share >= 1) return '100%';
    let decimals = 1;
    while (Number((share * 100).toFixed(decimals)) >= 100 && decimals < 15) decimals++;
    return `${(share * 100).toFixed(decimals)}%`;
}

const ratingRamp = ramp($('#toy-ratings'), { name: 'Place in the rankings', move(place) {
    const { player } = boardFor('ALL')[place - 1], behind = PLAYERS.filter(other => Math.round(other.g) < Math.round(player.g)).length;
    const share = PLAYERS.length > 1 ? behind / (PLAYERS.length - 1) : 1;
    $('#ratings-line').innerHTML = `A rating of <b>${whole(player.g)}</b> is ${ordinal(place)} place. It beats ${percentText(share)} of other players.`;
    return `${ordinal(place)}, rating ${whole(player.g)}`;
} });

// Average and spread of the players everyone is measured against.
function yardstick(stat) {
    const values = PLAYERS.filter(player => player.tt >= RULES.minTracks).map(player => player[stat]);
    const mean = values.reduce((sum, value) => sum + value, 0) / values.length;
    return { mean, spread: Math.sqrt(values.reduce((sum, value) => sum + (value - mean) ** 2, 0) / values.length) };
}

// Every block is one track: as tall as its points and as wide as its share of the average.
function blocksHtml(player, slots, keep, average) {
    const tallest = player.trk[0].s;
    const blocks = Array.from({ length: slots }, (_, slot) => {
        const run = player.trk[slot], share = slotShare(slot, slots, keep) * 100;
        if (!run) return `<li class="gap" style="flex-grow:${share.toFixed(3)}" title="Empty slot, 0 points"></li>`;
        const environment = (TRACK_MAPS[run.t] || [])[4] || 'Summer';
        return `<li class="${environment}" style="flex-grow:${share.toFixed(3)};height:${(run.s / tallest * 100).toFixed(1)}%" title="${escapeHtml(`${ordinal(run.r)} on ${run.t}: ${one(run.s)} points, counts for ${share.toFixed(0)}%`)}"><b>${share > 5.5 ? one(run.s) : ''}</b><span>${share > 10 ? escapeHtml(run.t) : ''}</span></li>`;
    });
    return `<ol class="blocks">${blocks.join('')}</ol><p class="level" style="bottom:${(average / tallest * 100).toFixed(1)}%"><span>${one(average)}</span></p>`;
}

function renderRatingToy() {
    const words = $('#toy-player').value.trim().toLowerCase();
    const rows = boardFor('ALL'), row = rows.find(item => item.player.u.toLowerCase() === words) || rows.find(item => item.player.u.toLowerCase().includes(words));
    $('#rating-toy-body').hidden = !row;
    $('#rating-line').innerHTML = row ? `${nameHtml(row.player)} has a rating of <b>${whole(row.player.g)}</b>.` : 'Nobody has that name.';
    if (!row) return;
    const { player } = row, six = yardstick('p'), fifteen = yardstick('v');
    const above = (value, { mean, spread }) => (value - mean) / spread;
    const compare = (name, value, stick) => { const z = above(value, stick); return `${name} is ${one(value)}. The average is ${one(stick.mean)}, so that's <b>${Math.abs(z).toFixed(3)}</b> standard deviations ${z < 0 ? 'below' : 'above'} it.`; };
    $('#blocks-6').innerHTML = blocksHtml(player, RULES.best6Slots, RULES.best6Keep, player.p);
    $('#blocks-15').innerHTML = blocksHtml(player, RULES.best15Slots, RULES.best15Keep, player.v);
    $('#line-6').innerHTML = compare('Best 6', player.p, six);
    $('#line-15').innerHTML = compare('Best 15', player.v, fifteen);
    const part = (share, z) => `${share} × ${z < 0 ? `(\u2212${Math.abs(z).toFixed(3)})` : z.toFixed(3)}`;
    $('#line-sum').innerHTML = `${whole(RULES.average)} + ${RULES.spread} × (${part(RULES.best6Share, above(player.p, six))} + ${part(RULES.best15Share, above(player.v, fifteen))}) = <b>${whole(player.g)}</b>`;
}

/* ---------- Filling in the page ---------- */

// Every number in the page's text comes through here, from the live rankings or the scoring rules.
function fillNumbers() {
    const tracks = TRACK_WEIGHTS_DATA, official = tracks.filter(track => track.m).length;
    const busy = busiest(), quiet = tracks.reduce((low, track) => track.p < low.p ? track : low);
    const second = pointsFor(2, busy.w), record = pointsFor(1, quiet.w), percent = share => `${Math.round(share * 100)}%`;
    const numbers = {
        list: whole(RULES.listLength), tracks: tracks.length, official, community: tracks.length - official, players: whole(PLAYERS.length),
        field: allTracks()[0].times?.times.length, good: whole(PLAYERS.filter(player => player.g >= RULES.average).length),
        drop6: percent(1 - RULES.best6Keep), drop15: percent(1 - RULES.best15Keep), share6: percent(RULES.best6Share), share15: percent(RULES.best15Share),
        six: RULES.best6Slots, fifteen: RULES.best15Slots, keep6: RULES.best6Keep, keep15: RULES.best15Keep, part6: RULES.best6Share, part15: RULES.best15Share,
        minimum: RULES.minTracks, average: whole(RULES.average), spread: RULES.spread, bonus: RULES.recordBonus, fall: RULES.positionDrop,
        slope: RULES.weightSlope, normal: whole(RULES.normalTrackPlayers), low: RULES.weightMin, high: RULES.weightMax,
        fullspeed: tracks.filter(track => track.d === 'Fullspeed').length, technical: tracks.filter(track => track.d === 'Technical').length,
        verdict: second < record ? 'No.' : 'Yes, just.', busiest: busy.t, quietest: quiet.t, second: one(second), record: one(record),
    };
    for (const spot of document.querySelectorAll('[data-n]')) spot.textContent = numbers[spot.dataset.n];
}
const busiest = () => TRACK_WEIGHTS_DATA.reduce((top, track) => track.p > top.p ? track : top);

function renderHow() {
    if (page !== 'how' || !PLAYERS.length) return;
    const pick = $('#toy-track'), chosen = pick.value;
    pick.innerHTML = allTracks().slice().sort((a, b) => a.letters.localeCompare(b.letters)).map(track => `<option>${escapeHtml(track.name)}</option>`).join('');
    pick.value = TRACK_WEIGHTS_DATA.some(track => track.t === chosen) ? chosen : busiest().t;
    showPoints();
    const board = boardFor('ALL');
    ratingRamp.set(board.length, place => board[place - 1].player.g, board.findLastIndex(row => row.player.g >= RULES.average) + 1);
    renderRatingToy();

    // The author's own car, wherever it stands in the rankings today.
    const author = PLAYERS.find(player => player.u === 'SpeedySebas');
    $('#author-car').hidden = !author;
    if (author) picturesReady.then(() => {
        const canvas = $('#author-car'), sharp = Math.min(2, devicePixelRatio), colors = carStyle(author.k), key = `${author.k}${canvas.clientWidth}`;
        if (page !== 'how' || canvas.dataset.key === key) return;
        const spin = !canvas.dataset.key && !stillMotion.matches;
        canvas.dataset.key = key;
        Object.assign(canvas, { width: Math.round(canvas.clientWidth * sharp), height: Math.round(canvas.clientHeight * sharp) });
        try { pictures.turntable(canvas, colors, spin); } catch { canvas.hidden = true; }
        pointsRamp.paint(colors);
        ratingRamp.paint(colors);
    });
}
function showPoints() {
    const { w } = TRACK_WEIGHTS_DATA.find(row => row.t === $('#toy-track').value);
    pointsRamp.set(RULES.listLength, place => pointsFor(place, w), 3);
}

$('#toy-track').addEventListener('change', showPoints);
$('#toy-player').addEventListener('input', renderRatingToy);

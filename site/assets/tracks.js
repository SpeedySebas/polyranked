// The Tracks page: every track's map on one wall, and a sheet for each track. Shares globals with site.js.
'use strict';

const trackView = { search: '', group: 'ALL', type: 'ALL', sort: 'busy', tas: false };
let trackRows = null;

// Joins the track list with the top 30 times. applyRankingSnapshot clears it when new data lands.
function allTracks() {
    if (trackRows) return trackRows;
    const timesBy = ending => new Map(['main_tracks', 'community_tracks'].flatMap(key => WORLD_RECORD_FIELD_DATA[key + ending] || []).map(row => [row.track, row]));
    const human = timesBy(''), tas = timesBy('_tas');
    return trackRows = TRACK_WEIGHTS_DATA.map(({ t, m, d, y, p, w }) => ({
        name: t, official: m, style: d, type: y, players: p, weight: w, times: human.get(t), tas: tas.get(t)?.isTas ? tas.get(t) : null,
        letters: t.replace(/[^\p{L}\p{N}]+/gu, ' ').trim().toLowerCase(),
    }));
}

const trackLink = name => `#track/${encodeURIComponent(name)}`;
// How many standard deviations the record is ahead of the top 30's average.
const aheadOf = track => -((trackView.tas && track.tas || track.times)?.zScore ?? 0);

const TRACK_SORTS = {
    busy: { order: (a, b) => b.players - a.players, label: track => plural(track.players, 'player') },
    record: { order: (a, b) => aheadOf(b) - aheadOf(a), label: track => `${aheadOf(track).toFixed(2)} ahead${trackView.tas && track.tas ? ' (TAS)' : ''}` },
    name: { order: (a, b) => a.letters.localeCompare(b.letters), label: track => plural(track.players, 'player') },
};

function renderTracksHeadline() {
    const most = PLAYERS.reduce((best, player) => player.wt > best.wt || (player.wt === best.wt && player.r < best.r) ? player : best, PLAYERS[0]);
    $('#tracks-headline').innerHTML = `${nameHtml(most)} holds ${most.wt} of the ${TRACK_WEIGHTS_DATA.length} records.`;
}

function renderTrackFilters() {
    const tracks = allTracks(), count = test => tracks.filter(test).length;
    for (const option of $('#track-group').options) option.textContent = `${option.dataset.name} (${count(track => option.value === 'ALL' || track.official === (option.value === 'official'))})`;
    const types = [['ALL', 'Any type', tracks.length]];
    for (const style of ['Fullspeed', 'Technical']) {
        const inside = tracks.filter(track => track.style === style);
        types.push([style, style, inside.length]);
        for (const type of [...new Set(inside.map(track => track.type))].sort()) types.push([`${style}/${type}`, `\u2003${type}`, inside.filter(track => track.type === type).length]);
    }
    $('#track-type').innerHTML = types.map(([value, label, amount]) => `<option value="${value}">${label} (${amount})</option>`).join('');
    $('#track-type').value = trackView.type;
    $('#track-tas').closest('label').hidden = trackView.sort !== 'record' || !tracks.some(track => track.tas);
}

function renderTracks() {
    const wall = $('#wall');
    if (page !== 'tracks' || !PLAYERS.length) return;
    renderTracksHeadline();
    renderTrackFilters();
    const { search, group, type, sort } = trackView, [style, kind] = type.split('/'), words = search.toLowerCase();
    const tracks = allTracks().filter(track => (!words || track.name.toLowerCase().includes(words) || track.letters.includes(words))
        && (group === 'ALL' || track.official === (group === 'official')) && (type === 'ALL' || (track.style === style && (!kind || track.type === kind)))).sort(TRACK_SORTS[sort].order);
    for (const button of document.querySelectorAll('#track-sorts button')) button.setAttribute('aria-pressed', String(button.dataset.sort === sort));
    $('#track-note').hidden = sort !== 'record';

    // Maps are pixel art, so they only grow by whole steps. That needs the real width of a tile.
    const styles = getComputedStyle(wall), columns = styles.gridTemplateColumns.split(' ').map(parseFloat);
    const small = columns[0], large = columns[0] * 2 + parseFloat(styles.columnGap);
    redraw(wall, () => { wall.innerHTML = tracks.map((track, index) => {
        const big = index < columns.length / 2, room = (big ? large * 0.82 : small * 0.88);
        return `<li class="${big ? 'big' : ''}"><a href="${trackLink(track.name)}">${mapHtml(track.name, room)}<span class="plate"><b>${escapeHtml(track.name)}</b><span>${TRACK_SORTS[sort].label(track)}</span></span></a></li>`;
    }).join(''); });
    $('#wall-empty').hidden = tracks.length > 0;
}

/* ---------- Track sheet ---------- */

const clock = seconds => seconds < 60 ? seconds.toFixed(3) : `${Math.floor(seconds / 60)}:${(seconds % 60).toFixed(3).padStart(6, '0')}`;

// The players in the top places of one track, best first.
function topOf(name, places) {
    const found = [];
    for (const player of PLAYERS) {
        const run = player.trk.find(run => run.t === name);
        if (run && run.r <= places) found[run.r - 1] = { player, run };
    }
    return found.filter(Boolean);
}

// A strip of road with a mark for each of the top 30 times, fastest on the left.
function stripHtml(track, top) {
    const { times, topMean } = track.times, tas = track.tas?.tasTime;
    const from = Math.min(times[0], tas ?? Infinity), across = time => 1.5 + (time - from) / (times.at(-1) - from || 1) * 97;
    const label = (time, text, more = '') => { const at = across(time); return `<span class="${more}" style="${at > 50 ? `right:${(100 - at).toFixed(2)}%` : `left:${at.toFixed(2)}%`}">${text} ${clock(time)}</span>`; };
    const marks = times.map((time, index) => `<i class="${index ? '' : 'record'}" style="left:${across(time).toFixed(2)}%" title="${escapeHtml(`${ordinal(index + 1)}${top[index] ? `, ${top[index].player.u}` : ''}: ${clock(time)}`)}"></i>`).reverse().join('');
    return `<div class="strip-labels">${tas ? label(tas, 'TAS') : ''}${label(topMean, 'average')}</div>
        <div class="strip">${tas ? `<i class="tas" style="left:${across(tas).toFixed(2)}%" title="TAS: ${clock(tas)}"></i>` : ''}<i class="mean" style="left:${across(topMean).toFixed(2)}%"></i>${marks}</div>
        <div class="strip-labels">${label(times[0], 'record')}${label(times.at(-1), ordinal(times.length))}</div>`;
}

function renderTrack(track) {
    const top = topOf(track.name, 30), [first, second] = track.times?.times || [];
    const [, , , , environment, author] = TRACK_MAPS[track.name] || [0, 0, 0, 0, 'Summer', ''];
    const worth = position => pointsFor(position, track.weight);
    const kind = track.type === 'FS' ? 'Fullspeed' : `${track.style} (${track.type})`;
    const gap = first ? second - first : 0;
    const places = [1, 2, 3, 10, 100, 1000];
    $('#sheet-content').innerHTML = `
        <div class="sheet-top track-top ${environment}">
            <span class="track-map">${mapHtml(track.name, innerWidth < 640 ? 176 : 196)}</span>
            <div><h2 id="sheet-name" tabindex="-1" autofocus><bdi>${escapeHtml(track.name)}</bdi></h2><p>${track.official ? 'Official' : 'Community'} track${author ? ` by <bdi>${escapeHtml(author)}</bdi>` : ''}</p><p>${kind}, ${plural(track.players, 'player')}</p></div>
            <button class="plain-button sheet-close" id="sheet-close"><span>Close</span></button>
        </div>
        <div class="sheet-body">
            ${first ? `<p class="summary">${nameHtml(top[0].player)} holds the record at ${clock(first)}, ${gap ? `${gap.toFixed(3)} seconds ahead of second place` : 'level with second place'}.</p>
            <section><h3>The top ${track.times.times.length} times</h3>${stripHtml(track, top)}</section>` : ''}
            <section>
                <h3>Top 10</h3>
                <table class="board mini" role="table">
                    <thead role="rowgroup"><tr role="row"><th role="columnheader" class="rank">Place</th><th role="columnheader" class="player">Player</th><th role="columnheader" class="rating">Time</th><th role="columnheader" class="gap">Gap</th><th role="columnheader" class="worth">Points</th></tr></thead>
                    <tbody role="rowgroup">${top.slice(0, 10).map(({ player, run }) => {
                        const time = track.times?.times[run.r - 1];
                        return `<tr role="row" class="${run.r === 1 ? 'first' : ''}" style="--share:${(worth(run.r) / worth(1)).toFixed(4)}">${cell('rank', `<span class="bar"></span>${run.r}`)}${cell('player', driverHtml(player))}${cell('rating', time ? clock(time) : '')}${cell('gap', time && run.r > 1 ? `+${(time - first).toFixed(3)}` : '')}${cell('worth', worth(run.r).toFixed(1))}</tr>`;
                    }).join('')}</tbody>
                </table>
            </section>
            <section>
                <h3>What a place is worth here</h3>
                <table class="facts places"><thead><tr>${places.map(place => `<th>${ordinal(place)}</th>`).join('')}</tr></thead><tbody><tr>${places.map(place => `<td class="lead">${worth(place).toFixed(1)}</td>`).join('')}</tr></tbody></table>
            </section>
            <div class="sheet-actions"><button class="plain-button" id="sheet-copy"><span>Copy link</span></button></div>
        </div>`;
    paintTiles($('#sheet-content'));
}

/* ---------- Clicks and keys ---------- */

$('#track-search').addEventListener('input', event => { trackView.search = event.target.value.trim(); renderTracks(); });
$('#track-group').addEventListener('change', event => { trackView.group = event.target.value; renderTracks(); });
$('#track-type').addEventListener('change', event => { trackView.type = event.target.value; renderTracks(); });
$('#track-tas').addEventListener('change', event => { trackView.tas = event.target.checked; renderTracks(); });
$('#track-sorts').addEventListener('click', event => {
    const button = event.target.closest('button');
    if (button) { trackView.sort = button.dataset.sort; renderTracks(); }
});
let wallWidth = 0;
new ResizeObserver(([entry]) => {
    const width = Math.round(entry.contentRect.width);
    if (!width || width === wallWidth) return;
    wallWidth = width;
    renderTracks();
}).observe($('#wall'));

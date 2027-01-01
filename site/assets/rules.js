// The scoring rules and small calculations the page needs. No page code in here, so Node can test it.
const PolyRules = (function () {
    'use strict';

    // Same numbers as power_rankings/power_ranking_system.py. tests/test_site.py compares them.
    const RULES = {
        "listLength": 1000,
        "normalTrackPlayers": 100000,
        "weightSlope": 0.18,
        "weightMin": 0.65,
        "weightMax": 1.85,
        "positionDrop": 0.6,
        "recordBonus": 1.25,
        "best6Slots": 6,
        "best6Keep": 0.85,
        "best15Slots": 15,
        "best15Keep": 0.9,
        "average": 1000,
        "spread": 200,
        "best6Share": 0.7,
        "best15Share": 0.3,
        "minTracks": 5,
        "mostlyShare": 0.7
    };

    const trackWeight = players => Math.min(RULES.weightMax, Math.max(RULES.weightMin,
        1 + RULES.weightSlope * Math.log10(Math.max(1, players) / RULES.normalTrackPlayers)));

    const pointsFor = (position, weight) =>
        weight * 100 / (1 + RULES.positionDrop * Math.log(position)) * (position === 1 ? RULES.recordBonus : 1);

    // How much of the average one slot is worth. Slot 0 is the player's best track.
    const slotShare = (slot, slots, keep) => {
        let total = 0;
        for (let index = 0; index < slots; index++) total += keep ** index;
        return keep ** slot / total;
    };

    // Weighted average of the best scores. Empty slots count as zero.
    const bestOf = (scores, slots, keep) => scores.slice().sort((a, b) => b - a).slice(0, slots)
        .reduce((sum, score, slot) => sum + score * slotShare(slot, slots, keep), 0);
    const best6 = scores => bestOf(scores, RULES.best6Slots, RULES.best6Keep);
    const best15 = scores => bestOf(scores, RULES.best15Slots, RULES.best15Keep);

    // PolyTrack stores a car as 16 bytes: version, pattern, rims, exhaust, then four colors, blue byte first.
    const NO_PAINT = { body: '#555555', stripe: '#555555', frame: '#555555', rims: '#555555', pattern: 0 };
    const NO_STYLE = { ...NO_PAINT, wheel: 0, exhaust: 0 };
    const paint = carStyleRaw => {
        if (!/^[A-Za-z0-9_-]{22}$/.test(carStyleRaw || '')) return NO_PAINT;
        const bytes = Array.from(atob(carStyleRaw.replace(/-/g, '+').replace(/_/g, '/')), char => char.charCodeAt(0));
        if (bytes[0] !== 0) return NO_PAINT;
        const color = start => '#' + [bytes[start + 2], bytes[start + 1], bytes[start]].map(value => value.toString(16).padStart(2, '0')).join('');
        return { body: color(4), stripe: color(7), frame: color(10), rims: color(13), pattern: bytes[1] };
    };
    const carStyle = carStyleRaw => {
        if (!/^[A-Za-z0-9_-]{22}$/.test(carStyleRaw || '')) return NO_STYLE;
        const bytes = Array.from(atob(carStyleRaw.replace(/-/g, '+').replace(/_/g, '/')), char => char.charCodeAt(0));
        if (bytes[0] !== 0) return NO_STYLE;
        const base = paint(carStyleRaw);
        return {
            ...base,
            pattern: bytes[1] >= 0 && bytes[1] < 16 ? bytes[1] : 0,
            wheel: bytes[2] >= 0 && bytes[2] < 12 ? bytes[2] : 0,
            exhaust: bytes[3] >= 0 && bytes[3] < 8 ? bytes[3] : 0,
        };
    };

    // PolyTrack's daylight brightens paint: #ff8e00 looks yellow in the game. The flat car drawings use this. car3d.js has real lights.
    const DAYLIGHT = [1.27, 1.49, 1.75];
    const inDaylight = color => '#' + DAYLIGHT.map((light, index) => Math.min(255, Math.round(parseInt(color.slice(1 + index * 2, 3 + index * 2), 16) * light)).toString(16).padStart(2, '0')).join('');

    // Both roads use the whole lineup, even when only the first few cars fit on screen.
    // Round as the leaderboard does, including a mark if either end lands on it.
    function ratingMarks(rows) {
        if (!rows.length) return [];
        const step = 500, high = Math.round(rows[0].rating), low = Math.round(rows.at(-1).rating);
        const marks = [];
        for (let value = Math.floor(high / step) * step; value >= low; value -= step) marks.push(value);
        return marks;
    }

    // Distances are measured back from the finish and sorted. Every car takes the lane with the most open road.
    const packLanes = (distances, carLength, gap) => {
        for (let count = 1; ; count++) {
            const last = new Array(count).fill(-Infinity);
            const lanes = [];
            for (const distance of distances) {
                const lane = last.indexOf(Math.min(...last));
                if (distance - last[lane] < carLength + gap) break;
                last[lane] = distance;
                lanes.push(lane);
            }
            if (lanes.length === distances.length) return { count, lanes };
        }
    };

    // Most players don't have a share link. Two players called Anonymous can have the
    // same tracks and rounded rating, so compare paint and actual places as well.
    function matchPlayer(player, players) {
        if (player.i) return players.find(other => other.i === player.i);
        const tracks = new Map(player.trk.map(run => [run.t, run.r]));
        const matches = [];
        for (const other of players) {
            if (other.u !== player.u) continue;
            const shared = other.trk.filter(run => tracks.has(run.t));
            if (!shared.length) continue;
            matches.push({
                other, overlap: shared.length / Math.max(tracks.size, other.trk.length),
                samePaint: Boolean(player.k && player.k === other.k),
                places: shared.filter(run => tracks.get(run.t) === run.r).length,
                distance: Math.abs(other.g - player.g),
            });
        }
        const compare = (a, b) => b.overlap - a.overlap || b.samePaint - a.samePaint ||
            b.places - a.places || a.distance - b.distance;
        const [first, second] = matches.sort(compare);
        if (second && compare(first, second) === 0) return;  // don't guess between indistinguishable names
        return first?.other;
    }

    const ordinal = number => {
        const tens = number % 100;
        const ending = tens > 10 && tens < 14 ? 'th' : { 1: 'st', 2: 'nd', 3: 'rd' }[number % 10] || 'th';
        return number.toLocaleString('en-US') + ending;
    };

    return { RULES, NO_PAINT, NO_STYLE, DAYLIGHT, trackWeight, pointsFor, slotShare, best6, best15, paint, carStyle, inDaylight, ratingMarks, packLanes, matchPlayer, ordinal };
})();

if (typeof module !== 'undefined' && module.exports) module.exports = PolyRules;

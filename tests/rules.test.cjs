const test = require('node:test');
const assert = require('node:assert/strict');
const { RULES, NO_PAINT, trackWeight, pointsFor, slotShare, best6, best15, paint, inDaylight, ratingMarks, packLanes, ordinal } = require('../site/assets/rules.js');
const near = (actual, expected, tolerance = 0.005) => assert.ok(Math.abs(actual - expected) <= tolerance, `${actual} is not close to ${expected}`);

test('points on a track with 100,000 players', () => {
    assert.equal(trackWeight(100000), 1);
    for (const [position, points] of [[1, 125], [2, 70.63], [3, 60.27], [10, 41.99], [100, 26.57], [1000, 19.44]]) near(pointsFor(position, 1), points);
});
test('track weight grows with players and stays inside its limits', () => {
    near(trackWeight(10261522), 1.362, 0.0005);
    near(trackWeight(12977), 0.8404, 0.0005);
    assert.equal(trackWeight(1), RULES.weightMin);
    assert.equal(trackWeight(1e12), RULES.weightMax);
});
test('empty slots count as zero', () => {
    near(best6([100, 100, 100, 100, 100, 100]), 100);
    near(best6([100]), 100 / 4.1523);
    near(best15([100]), 100 / 7.9411);
    assert.equal(best6([]), 0);
    near(best6([10, 125, 60]), best6([125, 60, 10]));
});
test('slot shares add up to one and shrink by the same step', () => {
    near([0, 1, 2, 3, 4, 5].reduce((sum, slot) => sum + slotShare(slot, 6, 0.85), 0), 1, 1e-9);
    near(slotShare(1, 6, 0.85) / slotShare(0, 6, 0.85), 0.85, 1e-9);
});
test('car paint is read blue byte first, as the game stores it', () => {
    assert.deepEqual(paint('AAAAAEqOAP___xMTE2ZmZg'), { body: '#008e4a', stripe: '#ffffff', frame: '#131313', rims: '#666666', pattern: 0 });
    assert.deepEqual(paint('AAQAAAAAAI4AU44AUwAAAA'), { body: '#000000', stripe: '#53008e', frame: '#53008e', rims: '#000000', pattern: 4 });
});
test('daylight brightens paint the way the game does', () => {
    assert.equal(inDaylight('#ff8e00'), '#ffd400');     // orange paint, yellow car
    assert.equal(inDaylight('#4b4b4b'), '#5f7083');     // the game's road
    assert.equal(inDaylight('#000000'), '#000000');
});
test('missing or broken paint falls back to grey', () => {
    for (const style of [undefined, null, '', 'short', 'AQAAAEqOAP___xMTE2ZmZg', '"><img src=x onerror=1>']) assert.deepEqual(paint(style), NO_PAINT);
});
test('the road marks every 500 points across the lineup, including several in one gap', () => {
    const rows = ratings => ratings.map(rating => ({ rating }));
    assert.deepEqual(ratingMarks(rows([3923.6, 3502.1, 3172.6, 2384.9, 1995.5, 1623.9])), [3500, 3000, 2500, 2000]);
    assert.deepEqual(ratingMarks(rows([3007, 2940, 1499])), [3000, 2500, 2000, 1500]);
    assert.deepEqual(ratingMarks(rows([2420, 2080])), []);
    assert.deepEqual(ratingMarks([]), []);
});
test('rating marks include rounded endpoints once, even with ties', () => {
    const rows = ratings => ratings.map(rating => ({ rating }));
    assert.deepEqual(ratingMarks(rows([3499.5, 3000, 3000, 2500.4])), [3500, 3000, 2500]);
    assert.deepEqual(ratingMarks(rows([3499.4, 2500.5])), [3000]);
    assert.deepEqual(ratingMarks(rows([2000, 2000])), [2000]);
});
test('cars in one lane never overlap and no lane is wasted', () => {
    const distances = [0, 5, 12, 60, 61, 62, 63, 200, 260];
    const { count, lanes } = packLanes(distances, 40, 6);
    const mostCrowded = Math.max(...distances.map(start => distances.filter(other => other >= start && other < start + 46).length));
    assert.equal(count, mostCrowded);
    for (let lane = 0; lane < count; lane++) {
        const inLane = distances.filter((_, index) => lanes[index] === lane);
        for (let index = 1; index < inLane.length; index++) assert.ok(inLane[index] - inLane[index - 1] >= 46);
    }
    assert.deepEqual(packLanes([], 40, 6), { count: 1, lanes: [] });
});
test('ordinals', () => {
    assert.deepEqual([1, 2, 3, 4, 11, 12, 13, 21, 102, 111, 1000].map(ordinal), ['1st', '2nd', '3rd', '4th', '11th', '12th', '13th', '21st', '102nd', '111th', '1,000th']);
});

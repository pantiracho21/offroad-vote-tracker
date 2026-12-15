const assert = require("node:assert/strict");
const fixture = require("./fixtures/score-snapshot-2026-12-16.json");

assert.equal(fixture.purpose, "TEST_ONLY_NOT_LIVE_RESULTS");
assert.equal(fixture.candidates.length, 8);

for (const key of ["websitePercent", "linePercent"]) {
  const total = fixture.candidates.reduce((sum, item) => sum + item[key], 0);
  assert.ok(Math.abs(total - 100) <= 0.1, key + " total must be 100% (±0.1); got " + total);
}

const ranked = fixture.candidates
  .map(item => ({
    ...item,
    combinedPercent: item.websitePercent * fixture.weighting.website +
      item.linePercent * fixture.weighting.lineToday
  }))
  .sort((a, b) => b.combinedPercent - a.combinedPercent);

assert.match(ranked[0].name, /ออฟโรด/);
assert.equal(ranked[0].combinedPercent, 40.06);
assert.equal(ranked.length, 8);

const expectedOrder = [
  "ออฟโรด",
  "แบงค์",
  "ตี๋ - วันพิชิต",
  "เชฟ",
  "องศา",
  "อู๋อู๋",
  "ติวเตอร์",
  "ตี๋ - บุญยเกียรติ"
];
assert.deepEqual(
  ranked.map(item => expectedOrder.findIndex(name => item.name.includes(name))),
  [0, 1, 2, 3, 4, 5, 6, 7]
);

console.log("PASS: source percentages total 100% (within tolerance)");
console.log("PASS: 50:50 weighted scores and ranking");
console.log("PASS: Offroad ranks #1 at 40.06% in this test snapshot");
console.log("NOTE: fixture is screenshot-based test data, not live data");

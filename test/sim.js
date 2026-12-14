// 用 CPU 對 CPU 模擬大量對局，檢查每局都會結束、各種結果都會出現、各陀螺勝率不會太極端
const E = require('../engine.js');
const stats = {}, finishes = {}, durations = [];
let rounds = 0, bad = 0;
for (let a = 0; a < 4; a++) for (let b = 0; b < 4; b++) for (let s = 1; s <= 60; s++) {
  const m = E.createMatch(E.TOPS[a], E.TOPS[b], { seed: s * 7919 + a * 31 + b });
  let res;
  do {
    const r = E.createRound(m, [m.rand(), m.rand()]);
    let guard = 0;
    while (!r.over && guard++ < 60 * 200) {
      E.step(r, 1 / 60, [E.aiInput(r, 0, 1.5, m.rand), E.aiInput(r, 1, 1.5, m.rand)]);
      for (const p of r.tops) if (!isFinite(p.x) || !isFinite(p.spin)) bad++;
    }
    if (!r.over) bad++;
    rounds++; durations.push(r.t);
    finishes[r.finish] = (finishes[r.finish] || 0) + 1;
    res = E.endRound(m, r);
  } while (!res.matchOver);
  if (a !== b && res.champion >= 0) {
    const w = E.TOPS[res.champion === 0 ? a : b].name, l = E.TOPS[res.champion === 0 ? b : a].name;
    stats[w] = (stats[w] || 0) + 1; stats[l] = stats[l] || 0;
    stats[l + '_L'] = (stats[l + '_L'] || 0) + 1;
  }
}
durations.sort((x, y) => x - y);
console.log('rounds', rounds, 'bad', bad);
console.log('finishes', finishes);
console.log('duration p10/p50/p90', durations[rounds * 0.1 | 0].toFixed(1), durations[rounds / 2 | 0].toFixed(1), durations[rounds * 0.9 | 0].toFixed(1));
for (const t of E.TOPS) { const w = stats[t.name] || 0, l = stats[t.name + '_L'] || 0; console.log(t.name, t.type, 'win%', (100 * w / (w + l)).toFixed(0)); }
if (bad) process.exit(1);

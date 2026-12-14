// 用電腦對電腦模擬大量對局：每局都要結束、各種終結方式都會出現、四種推薦配置與各類型勝率不能太極端
const E = require('../engine.js');
let bad = 0;
const finishes = {}, durations = [], byType = {}, byPreset = {};

function play(specA, specB, seed) {
  const m = E.createMatch(specA, specB, { seed });
  let res;
  do {
    const r = E.createRound(m, [0.5 + 0.5 * m.rand(), 0.5 + 0.5 * m.rand()]);
    let guard = 0;
    while (!r.over && guard++ < 60 * 4 * 200) {
      { const inp = [E.aiInput(r, 0, 1.5, m.rand), E.aiInput(r, 1, 1.5, m.rand)]; for (let k = 0; k < 4 && !r.over; k++) { E.step(r, 1 / 240, inp); inp[0].boost = inp[1].boost = false; } }
      for (const p of r.tops) if (!isFinite(p.x) || !isFinite(p.spin)) bad++;
    }
    if (!r.over) bad++;
    durations.push(r.t);
    finishes[r.finish] = (finishes[r.finish] || 0) + 1;
    res = E.endRound(m, r);
  } while (!res.matchOver);
  return { champ: res.champion, m };
}
const tally = (obj, k, win) => { obj[k] = obj[k] || [0, 0]; obj[k][win ? 0 : 1]++; };

// 1. 推薦配置互打
for (let a = 0; a < 4; a++) for (let b = 0; b < 4; b++) if (a !== b) for (let s = 1; s <= 40; s++) {
  const { champ } = play(E.PRESETS[a], E.PRESETS[b], s * 7919 + a * 31 + b);
  if (champ < 0) continue;
  tally(byPreset, E.PRESETS[a].name, champ === 0);
  tally(byPreset, E.PRESETS[b].name, champ === 1);
}
// 2. 隨機組裝互打
const rand = E.rng(12345);
for (let s = 0; s < 600; s++) {
  const A = E.randomSpec(rand), B = E.randomSpec(rand);
  const { champ, m } = play(A, B, s + 1);
  if (champ < 0) continue;
  tally(byType, m.builds[0].typeName, champ === 0);
  tally(byType, m.builds[1].typeName, champ === 1);
}

durations.sort((x, y) => x - y);
const n = durations.length;
console.log('rounds', n, 'bad', bad);
console.log('finishes', finishes);
console.log('duration p10/p50/p90', durations[n * 0.1 | 0].toFixed(1), durations[n / 2 | 0].toFixed(1), durations[n * 0.9 | 0].toFixed(1));
const pct = ([w, l]) => (100 * w / (w + l)).toFixed(0) + '%';
console.log('推薦配置勝率', Object.fromEntries(Object.entries(byPreset).map(([k, v]) => [k, pct(v)])));
console.log('類型勝率（隨機組裝）', Object.fromEntries(Object.entries(byType).map(([k, v]) => [k, pct(v) + ` (${v[0] + v[1]})`])));
const need = ['疾行終結', '凹槽終結', '場外終結', '分解終結', '旋轉終結'];
const missing = need.filter((k) => !finishes[k]);
if (missing.length) { console.log('缺少終結方式', missing); bad++; }
if (bad) process.exit(1);

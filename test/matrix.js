// 推薦配置對戰矩陣與各自的輸法
const E = require('../engine.js');
const P = E.PRESETS, N = 60;
for (let a = 0; a < 4; a++) {
  const row = [];
  for (let b = 0; b < 4; b++) {
    if (a === b) { row.push('  -  '); continue; }
    let w = 0, l = 0; const how = {};
    for (let s = 1; s <= N; s++) {
      const m = E.createMatch(P[a], P[b], { seed: s * 131 + a * 7 + b });
      const r = E.createRound(m, [0.6 + 0.4 * m.rand(), 0.6 + 0.4 * m.rand()]);
      while (!r.over) { const inp = [E.aiInput(r, 0, 1.5, m.rand), E.aiInput(r, 1, 1.5, m.rand)]; for (let k = 0; k < 4 && !r.over; k++) { E.step(r, 1 / 240, inp); inp[0].boost = inp[1].boost = false; } }
      if (r.winner === 0) w++; else if (r.winner === 1) { l++; how[r.finish] = (how[r.finish] || 0) + 1; }
    }
    row.push(`${String(Math.round(100 * w / N)).padStart(3)}%`);
    if (process.argv[2]) console.log(P[a].name, 'vs', P[b].name, '輸法', how);
  }
  console.log(P[a].name.padEnd(6), row.join(' '), ' ', E.assemble(P[a]).typeName);
}

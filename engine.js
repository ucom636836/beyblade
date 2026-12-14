// 旋風陀螺對決：遊戲邏輯（不依賴 DOM，瀏覽器與 Node 共用）
(function (root) {
  'use strict';

  const ARENA_R = 300;          // 場地半徑
  const MAX_SPIN = 1000;
  const ROUND_TIME = 90;        // 秒，時間到比剩餘轉速
  const WALL_OUT_SPEED = 300;   // 撞牆速度超過就飛出場外

  const TOPS = [
    { id: 'blaze', name: '赤焰', type: '攻擊型', color: '#ff5a3c', accent: '#ffd23f', atk: 1.35, def: 0.80, sta: 0.85, mass: 1.00, blades: 3,
      desc: '高攻擊力，撞擊能把對手彈出場外，但轉速掉得快。' },
    { id: 'fort',  name: '磐石', type: '防禦型', color: '#3f7ae0', accent: '#cfe0ff', atk: 0.90, def: 1.25, sta: 0.95, mass: 1.25, blades: 6,
      desc: '又重又穩，很難被撞出場，適合守在中央等對手自滅。' },
    { id: 'gale',  name: '疾風', type: '耐久型', color: '#22b573', accent: '#e6fff2', atk: 0.80, def: 1.05, sta: 1.75, mass: 0.95, blades: 4,
      desc: '轉得最久，閃避攻擊、拖到對手停轉就贏。' },
    { id: 'nova',  name: '星輝', type: '平衡型', color: '#a259ff', accent: '#ffe1ff', atk: 1.04, def: 1.04, sta: 1.04, mass: 1.04, blades: 5,
      desc: '各項平均，沒有明顯弱點，新手首選。' },
  ];

  function rng(seed) {             // 可重現的亂數（測試用）
    let s = seed >>> 0 || 1;
    return function () { s ^= s << 13; s ^= s >>> 17; s ^= s << 5; return ((s >>> 0) % 100000) / 100000; };
  }

  function makeTop(def, side, power, rand) {
    const angle = side === 0 ? Math.PI : 0;
    const r = ARENA_R * 0.62;
    const x = Math.cos(angle) * r, y = Math.sin(angle) * r + (rand() - 0.5) * 60;
    const tangential = side === 0 ? -1 : 1;
    return {
      def, side,
      x, y,
      vx: 0, vy: tangential * (90 + 80 * power),
      spin: MAX_SPIN * (0.6 + 0.4 * power),
      angle: rand() * Math.PI * 2,
      radius: 24 + 6 * def.mass,
      boostUsed: false, boostT: 0,
      state: 'spin',               // spin | stopped | out
      outT: 0,
      hitFlash: 0,
    };
  }

  function createMatch(def0, def1, opts = {}) {
    return { defs: [def0, def1], wins: [0, 0], round: 0, target: opts.target || 2, rand: rng(opts.seed || Date.now()), log: [] };
  }

  function createRound(match, powers) {
    const rand = match.rand;
    match.round += 1;
    return {
      t: 0, over: false, winner: -1, finish: '',
      tops: [makeTop(match.defs[0], 0, powers[0], rand), makeTop(match.defs[1], 1, powers[1], rand)],
      events: [],
      rand,
    };
  }

  // input: { ax, ay (-1..1), boost: bool }
  function step(round, dt, inputs) {
    if (round.over) return;
    round.t += dt;
    round.events.length = 0;
    const [A, B] = round.tops;

    for (let i = 0; i < 2; i++) {
      const p = round.tops[i];
      if (p.state === 'out') { p.outT += dt; continue; }
      if (p.state === 'stopped') { p.vx *= 0.9; p.vy *= 0.9; continue; }
      const inp = inputs[i] || {};
      const spinRatio = p.spin / MAX_SPIN;
      const d = Math.hypot(p.x, p.y) || 1;

      // 碗狀場地：往中心的坡度力
      let ax = -p.x * 1.15, ay = -p.y * 1.15;
      // 陀螺沿著碗壁繞行的傾向
      ax += (-p.y / d) * 55 * spinRatio * (i === 0 ? -1 : 1);
      ay += (p.x / d) * 55 * spinRatio * (i === 0 ? -1 : 1);
      // 玩家操控（轉速越低越不靈活）
      let ix = inp.ax || 0, iy = inp.ay || 0;
      const il = Math.hypot(ix, iy);
      if (il > 1) { ix /= il; iy /= il; }
      ax += ix * 260 * (0.35 + 0.65 * spinRatio);
      ay += iy * 260 * (0.35 + 0.65 * spinRatio);
      // 必殺衝刺：每局一次
      if (inp.boost && !p.boostUsed && p.spin > 80) {
        p.boostUsed = true; p.boostT = 0.6;
        const o = round.tops[1 - i];
        let bx = ix, by = iy;
        if (Math.hypot(bx, by) < 0.2) { bx = o.x - p.x; by = o.y - p.y; }
        const bl = Math.hypot(bx, by) || 1;
        p.vx += (bx / bl) * 420; p.vy += (by / bl) * 420;
        p.spin -= 60;
        round.events.push({ type: 'boost', side: i, x: p.x, y: p.y });
      }
      if (p.boostT > 0) p.boostT -= dt;

      p.vx += ax * dt; p.vy += ay * dt;
      const fr = Math.pow(0.45, dt);           // 摩擦
      p.vx *= fr; p.vy *= fr;
      p.x += p.vx * dt; p.y += p.vy * dt;

      // 轉速衰減
      p.spin -= ((9 + p.spin * 0.009) / p.def.sta + il * 4) * dt;
      p.angle += (p.spin / MAX_SPIN) * 38 * dt;
      if (p.hitFlash > 0) p.hitFlash -= dt;
      if (p.spin <= 0) { p.spin = 0; p.state = 'stopped'; round.events.push({ type: 'stop', side: i }); }

      // 場地邊緣：撞太快就飛出去，否則反彈
      const dist = Math.hypot(p.x, p.y);
      if (dist + p.radius > ARENA_R) {
        const nx = p.x / dist, ny = p.y / dist;
        const vn = p.vx * nx + p.vy * ny;
        if (vn > WALL_OUT_SPEED / Math.sqrt(p.def.mass)) {
          p.state = 'out';
          round.events.push({ type: 'out', side: i, x: p.x, y: p.y });
        } else if (vn > 0) {
          p.vx -= 1.6 * vn * nx; p.vy -= 1.6 * vn * ny;
          const k = (ARENA_R - p.radius) / dist; p.x *= k; p.y *= k;
          p.spin -= vn * 0.05;
          if (vn > 60) round.events.push({ type: 'wall', side: i, x: p.x, y: p.y, power: vn });
        }
      }
    }

    // 碰撞
    if (A.state !== 'out' && B.state !== 'out') {
      const dx = B.x - A.x, dy = B.y - A.y;
      const dist = Math.hypot(dx, dy) || 0.001;
      const minD = A.radius + B.radius;
      if (dist < minD) {
        const nx = dx / dist, ny = dy / dist;
        const mA = A.def.mass, mB = B.def.mass;
        const overlap = minD - dist;
        A.x -= nx * overlap * mB / (mA + mB); A.y -= ny * overlap * mB / (mA + mB);
        B.x += nx * overlap * mA / (mA + mB); B.y += ny * overlap * mA / (mA + mB);
        const vn = (B.vx - A.vx) * nx + (B.vy - A.vy) * ny;
        if (vn < 0) {
          const atkA = A.def.atk * (A.boostT > 0 ? 1.7 : 1) * (A.state === 'spin' ? 1 : 0.2);
          const atkB = B.def.atk * (B.boostT > 0 ? 1.7 : 1) * (B.state === 'spin' ? 1 : 0.2);
          const j = -(1.85 * vn) / (1 / mA + 1 / mB);
          // 旋轉產生的額外彈開力
          const clash = 40 + 0.11 * (A.spin * atkA + B.spin * atkB) / 2;
          A.vx -= (j / mA + clash * atkB / mA) * nx; A.vy -= (j / mA + clash * atkB / mA) * ny;
          B.vx += (j / mB + clash * atkA / mB) * nx; B.vy += (j / mB + clash * atkA / mB) * ny;
          const impact = Math.abs(vn) * 0.14 + 7;
          A.spin -= impact * atkB / A.def.def;
          B.spin -= impact * atkA / B.def.def;
          A.hitFlash = B.hitFlash = 0.12;
          round.events.push({ type: 'hit', x: (A.x + B.x) / 2, y: (A.y + B.y) / 2, power: Math.abs(vn) + clash, nx, ny });
          for (const p of [A, B]) if (p.spin <= 0 && p.state === 'spin') { p.spin = 0; p.state = 'stopped'; round.events.push({ type: 'stop', side: p.side }); }
        }
      }
    }

    // 判定勝負
    const dead = round.tops.map(p => p.state !== 'spin');
    if (dead[0] || dead[1]) {
      round.over = true;
      if (dead[0] && dead[1]) { round.winner = -1; round.finish = '雙方同時倒下'; }
      else {
        const loser = dead[0] ? 0 : 1;
        round.winner = 1 - loser;
        round.finish = round.tops[loser].state === 'out' ? '場外終結' : '旋轉終結';
      }
    } else if (round.t >= ROUND_TIME) {
      round.over = true;
      const d = A.spin - B.spin;
      round.winner = Math.abs(d) < 5 ? -1 : (d > 0 ? 0 : 1);
      round.finish = round.winner < 0 ? '時間到・平手' : '時間到・轉速判定';
    }
  }

  function endRound(match, round) {
    if (round.winner >= 0) match.wins[round.winner] += 1;
    match.log.push({ winner: round.winner, finish: round.finish, t: round.t });
    const champ = match.wins.findIndex(w => w >= match.target);
    return { matchOver: champ >= 0 || match.round >= match.target * 2 + 1, champion: champ };
  }

  // 電腦玩家：依類型決定攻擊或閃避
  function aiInput(round, side, level, rand) {
    const me = round.tops[side], op = round.tops[1 - side];
    if (me.state !== 'spin') return {};
    const dx = op.x - me.x, dy = op.y - me.y;
    const dist = Math.hypot(dx, dy) || 1;
    const type = me.def.type;
    let ax = 0, ay = 0, boost = false;
    const aggressive = type === '攻擊型' || (type === '平衡型' && me.spin >= op.spin) || (type === '防禦型' && dist < 120);
    if (aggressive) {
      // 從對手外側撞，把對手往牆邊推
      const od = Math.hypot(op.x, op.y) || 1;
      const tx = op.x - (op.x / od) * 30, ty = op.y - (op.y / od) * 30;
      ax = tx - me.x; ay = ty - me.y;
      boost = dist < 150 && od > ARENA_R * 0.35 && rand() < 0.04 * level;
    } else {
      // 守在中央附近，對手靠近時往側邊閃
      ax = -me.x * 0.6; ay = -me.y * 0.6;
      if (dist < 140) { ax += -dy / dist * 80; ay += dx / dist * 80; }
      boost = dist < 70 && me.spin > op.spin && rand() < 0.02 * level;
    }
    const l = Math.hypot(ax, ay) || 1;
    const k = 0.45 + 0.25 * level;           // level 1..2
    const jitter = (1.2 - level * 0.4);
    return { ax: (ax / l) * k + (rand() - 0.5) * jitter, ay: (ay / l) * k + (rand() - 0.5) * jitter, boost };
  }

  const api = { ARENA_R, MAX_SPIN, ROUND_TIME, TOPS, createMatch, createRound, step, endRound, aiInput, rng };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.SpinEngine = api;
})(typeof window !== 'undefined' ? window : globalThis);

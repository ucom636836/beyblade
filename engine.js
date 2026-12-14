// 旋風陀螺對決：遊戲邏輯（不依賴 DOM，瀏覽器與 Node 共用）
// 陀螺由三層零件組成：上蓋（打擊面）＋ 固鎖（刃數決定爆裂耐性、高度決定重心）＋ 軸心（移動方式與持久力）
(function (root) {
  'use strict';

  const ARENA_R = 300;
  const MAX_SPIN = 1000;
  const ROUND_TIME = 90;
  const TARGET_POINTS = 4;
  const RAIL_IN = 0.80;            // 軌道區：半徑 80% 以外
  const WALL_OUT_SPEED = 290;      // 飛越場牆
  const POCKET_OUT_SPEED = 180;    // 掉進凹槽
  const POCKETS = [Math.PI / 2, Math.PI / 2 + 2.0944, Math.PI / 2 + 4.1888];  // 三個凹槽中心角
  const POCKET_HALF = 0.26;        // 凹槽半寬（弧度）
  const BURST_K = 1.0, BURST_MUL = 0.16;   // 分解門檻與機率

  const TYPES = { atk: '攻擊型', def: '防禦型', sta: '耐久型', bal: '平衡型' };
  const FINISH = {
    rail:  { name: '疾行終結', pts: 3, desc: '衝刺中把對手撞進場邊凹槽' },
    pocket:{ name: '凹槽終結', pts: 2, desc: '把對手撞進場邊凹槽' },
    over:  { name: '場外終結', pts: 2, desc: '把對手撞飛越過場牆' },
    burst: { name: '分解終結', pts: 2, desc: '把對手撞到零件分解' },
    spin:  { name: '旋轉終結', pts: 1, desc: '對手先停止旋轉' },
    time:  { name: '轉速判定', pts: 1, desc: '時間到，剩餘轉速較高' },
  };

  // ------------------------------------------------------------ 零件（名稱與數值皆為原創）
  const BLADES = [
    { id: 'fang',   name: '烈牙', type: 'atk', atk: 1.30, def: 0.84, sta: 0.92, g: 35, blades: 3, color: '#ff5a3c', accent: '#ffd23f', desc: '三枚大刃，正面撞擊力最強。' },
    { id: 'thunder',name: '雷角', type: 'atk', atk: 1.22, def: 0.90, sta: 0.90, g: 33, blades: 4, color: '#ffa41b', accent: '#fff3b0', desc: '四枚尖角，連續打擊、彈飛對手。' },
    { id: 'bastion',name: '鐵壁', type: 'def', atk: 0.88, def: 1.22, sta: 1.04, g: 37, blades: 8, color: '#3f7ae0', accent: '#cfe0ff', desc: '接近正圓的厚重外圈，化解各方向的撞擊。' },
    { id: 'tortoise',name:'玄龜', type: 'def', atk: 0.92, def: 1.24, sta: 1.04, g: 36, blades: 6, color: '#1fa39a', accent: '#c8fff8', desc: '六角護甲，撞到時把力道往旁邊卸掉。' },
    { id: 'cloud',  name: '流雲', type: 'sta', atk: 0.80, def: 0.94, sta: 1.26, g: 32, blades: 5, color: '#22b573', accent: '#e6fff2', desc: '重量集中在外圈，離心力大、轉得久。' },
    { id: 'moon',   name: '月輪', type: 'sta', atk: 0.86, def: 1.06, sta: 1.22, g: 34, blades: 2, color: '#7fb8ff', accent: '#eef6ff', desc: '雙弧圓刃，接觸面滑順、減少轉速損失。' },
    { id: 'nova',   name: '星輝', type: 'bal', atk: 1.05, def: 1.05, sta: 1.04, g: 34, blades: 5, color: '#a259ff', accent: '#ffe1ff', desc: '五芒星外形，攻守耐各項平均。' },
    { id: 'oni',    name: '赤鬼', type: 'bal', atk: 1.17, def: 1.05, sta: 1.02, g: 35, blades: 4, color: '#e04387', accent: '#ffd0e4', desc: '攻擊稍強的均衡型，能攻能守。' },
  ];
  // h：高度 1 低／2 中／3 高。低＝重心穩、打擊點低；高＝能從下方撈擊，但較不穩
  const RATCHETS = [
    { id: 'r3l', name: '三刃・低', teeth: 3, h: 1, atk: 0.10, def: -0.04, sta: 0.04, burst: 0.55, g: 6.5, desc: '三刃撞擊力高，低重心穩定。' },
    { id: 'r3h', name: '三刃・高', teeth: 3, h: 3, atk: 0.14, def: -0.06, sta: -0.04, burst: 0.52, g: 6.8, desc: '高位三刃，往上撈擊把對手撞飛。' },
    { id: 'r4m', name: '四刃・中', teeth: 4, h: 2, atk: 0.02, def: 0.06, sta: 0.02, burst: 0.70, g: 6.6, desc: '四刃平衡，最常見的中高度。' },
    { id: 'r5m', name: '五刃・中', teeth: 5, h: 2, atk: 0.00, def: 0.08, sta: 0.04, burst: 0.80, g: 6.9, desc: '五刃咬合緊，不容易被撞開。' },
    { id: 'r7l', name: '七刃・低', teeth: 7, h: 1, atk: -0.04, def: 0.06, sta: 0.06, burst: 0.88, g: 7.0, desc: '多刃低重心，持久型首選。' },
    { id: 'r9h', name: '九刃・高', teeth: 9, h: 3, atk: -0.06, def: 0.12, sta: 0.00, burst: 0.95, g: 7.4, desc: '九刃幾乎不會分解，但重心偏高。' },
  ];
  // mob：機動性 center：回中央的傾向 dash：軌道衝刺力 staMul：持久倍率 jitter：不規則跳動
  const BITS = [
    { id: 'flat',   name: '平頭',     type: 'atk', mob: 1.40, center: 0.80, dash: 1.00, staMul: 0.90, jitter: 0,   g: 2.2, shape: 'flat',  desc: '平坦軸端高速跑動，衝刺攻擊。' },
    { id: 'gear',   name: '齒輪平頭', type: 'atk', mob: 1.50, center: 0.72, dash: 1.50, staMul: 0.88, jitter: 0,   g: 2.4, shape: 'gear',  desc: '外圈有齒輪，咬住軌道時爆發加速。' },
    { id: 'wide',   name: '寬平頭',   type: 'atk', mob: 1.20, center: 0.90, dash: 0.80, staMul: 0.90, jitter: 0,   g: 2.6, shape: 'wide',  desc: '寬面平頭，速度與穩定兼顧。' },
    { id: 'spike',  name: '跳刺頭',   type: 'atk', mob: 1.30, center: 0.85, dash: 0.60, staMul: 0.86, jitter: 1.0, g: 2.1, shape: 'spike', desc: '斜切軸端到處跳動，軌跡難預測。' },
    { id: 'cone',   name: '錐頭',     type: 'bal', mob: 1.00, center: 1.00, dash: 0.50, staMul: 1.00, jitter: 0,   g: 2.0, shape: 'cone',  desc: '前段跑動攻擊，轉速下降後轉為穩定。' },
    { id: 'ball',   name: '球頭',     type: 'def', mob: 0.80, center: 1.20, dash: 0.20, staMul: 1.04, jitter: 0,   g: 2.3, shape: 'ball',  desc: '圓球軸端守住中央，被撞也能回正。' },
    { id: 'disc',   name: '圓盤頭',   type: 'sta', mob: 0.70, center: 1.25, dash: 0.15, staMul: 1.10, jitter: 0,   g: 2.5, shape: 'disc',  desc: '小圓盤減少晃動，兼顧持久與防守。' },
    { id: 'needle', name: '尖頭',     type: 'sta', mob: 0.60, center: 1.10, dash: 0.10, staMul: 1.08, jitter: 0,   g: 1.9, shape: 'needle',desc: '細尖軸端摩擦最小，持久力最高。' },
  ];

  const PRESETS = [
    { name: '速攻爆擊', blade: 'fang',    ratchet: 'r3l', bit: 'gear' },
    { name: '鐵壁堡壘', blade: 'bastion', ratchet: 'r5m', bit: 'ball' },
    { name: '持久流雲', blade: 'cloud',   ratchet: 'r7l', bit: 'needle' },
    { name: '均衡星輝', blade: 'nova',    ratchet: 'r4m', bit: 'cone' },
  ];

  const byId = (list, id) => list.find((p) => p.id === id) || list[0];

  // 組裝：把三個零件換算成對戰用的數值
  function assemble(spec) {
    const b = byId(BLADES, spec.blade), r = byId(RATCHETS, spec.ratchet), t = byId(BITS, spec.bit);
    const grams = b.g + r.g + t.g;
    const mass = grams / 44;
    const atk = b.atk + r.atk + (t.type === 'atk' ? 0.05 : 0);
    const def = b.def + r.def + (t.type === 'def' ? 0.08 : 0) + (r.h === 1 ? 0.03 : 0);
    const sta = (b.sta + r.sta) * t.staMul;
    const stability = (r.h === 1 ? 1.15 : r.h === 3 ? 0.88 : 1) * (t.jitter ? 0.85 : 1);
    const upper = r.h === 3 ? 1.15 : r.h === 1 ? 0.95 : 1;      // 高固鎖：撞擊時往上撈、更容易打飛
    const scores = { atk: atk * (0.6 + 0.4 * t.mob), def: def * (0.7 + 0.3 * t.center), sta: sta };
    const sorted = Object.entries(scores).sort((x, y) => y[1] - x[1]);
    const type = sorted[0][1] - sorted[1][1] < 0.07 ? 'bal' : sorted[0][0];
    return {
      spec: { blade: b.id, ratchet: r.id, bit: t.id },
      blade: b, ratchet: r, bit: t,
      name: `${b.name} ${r.name} ${t.name}`,
      type, typeName: TYPES[type],
      color: b.color, accent: b.accent, blades: b.blades, teeth: r.teeth,
      grams, mass, atk, def, sta, stability, upper,
      burstRes: r.burst + (def - 1) * 0.12,
      mob: t.mob, center: t.center, dash: t.dash, jitter: t.jitter,
    };
  }

  // 0～100 的顯示數值
  function displayStats(a) {
    const pct = (v, lo, hi) => Math.round(Math.max(0, Math.min(1, (v - lo) / (hi - lo))) * 100);
    return {
      攻擊: pct(a.atk * a.upper, 0.7, 1.55),
      防禦: pct(a.def, 0.75, 1.55),
      耐久: pct(a.sta, 0.6, 1.75),
      爆裂耐性: pct(a.burstRes, 0.4, 1.05),
      機動: pct(a.mob, 0.5, 1.55),
      衝刺: pct(a.dash, 0, 1.55),
      重量: pct(a.grams, 39, 49),
    };
  }

  function rng(seed) {
    let s = seed >>> 0 || 1;
    return function () { s ^= s << 13; s ^= s >>> 17; s ^= s << 5; return ((s >>> 0) % 100000) / 100000; };
  }

  function makeTop(a, side, power, rand) {
    const angle = side === 0 ? Math.PI : 0;
    const r = ARENA_R * 0.62;
    const tangential = side === 0 ? -1 : 1;
    return {
      a, side,
      x: Math.cos(angle) * r, y: Math.sin(angle) * r + (rand() - 0.5) * 60,
      vx: 0, vy: tangential * (90 + 80 * power) * a.mob,
      spin: MAX_SPIN * (0.6 + 0.4 * power),
      angle: rand() * Math.PI * 2,
      radius: 24 + 6 * a.mass,
      boostUsed: false, boostT: 0,
      dashT: 0, railFx: 0,
      state: 'spin',           // spin | stopped | out | burst
      outKind: '', outT: 0,
      hitFlash: 0, wear: 0, sinceHit: 9,
    };
  }

  function createMatch(spec0, spec1, opts = {}) {
    return { builds: [assemble(spec0), assemble(spec1)], points: [0, 0], round: 0, target: opts.target || TARGET_POINTS, rand: rng(opts.seed || Date.now()), log: [] };
  }

  function createRound(match, powers) {
    match.round += 1;
    return {
      t: 0, over: false, winner: -1, finish: '', finishKey: '', points: 0,
      tops: [makeTop(match.builds[0], 0, powers[0], match.rand), makeTop(match.builds[1], 1, powers[1], match.rand)],
      events: [], rand: match.rand,
    };
  }

  function inPocket(x, y) {
    let a = Math.atan2(y, x);
    for (const c of POCKETS) {
      let d = Math.abs(((a - c) % (2 * Math.PI) + 3 * Math.PI) % (2 * Math.PI) - Math.PI);
      if (d < POCKET_HALF) return true;
    }
    return false;
  }

  function step(round, dt, inputs) {
    if (round.over) return;
    round.t += dt;
    round.events.length = 0;
    const [A, B] = round.tops;
    const rand = round.rand;

    for (let i = 0; i < 2; i++) {
      const p = round.tops[i], a = p.a;
      if (p.state === 'out' || p.state === 'burst') { p.outT += dt; continue; }
      if (p.state === 'stopped') { p.vx *= 0.9; p.vy *= 0.9; continue; }
      const inp = inputs[i] || {};
      const spinRatio = p.spin / MAX_SPIN;
      const d = Math.hypot(p.x, p.y) || 1;
      const dir = i === 0 ? -1 : 1;
      const tx = (-p.y / d) * dir, ty = (p.x / d) * dir;   // 繞行方向的切線

      // 碗形坡度（軸心越容易回中央，拉力越大）
      let ax = -p.x * 1.15 * a.center, ay = -p.y * 1.15 * a.center;
      // 沿碗壁繞行（機動性高的軸心繞得越快）
      ax += tx * 55 * spinRatio * a.mob; ay += ty * 55 * spinRatio * a.mob;
      // 不規則跳動
      if (a.jitter) { ax += (rand() - 0.5) * 900 * a.jitter * spinRatio; ay += (rand() - 0.5) * 900 * a.jitter * spinRatio; }
      // 玩家操控
      let ix = inp.ax || 0, iy = inp.ay || 0;
      const il = Math.hypot(ix, iy);
      if (il > 1) { ix /= il; iy /= il; }
      const ctrl = 250 * Math.sqrt(a.mob) * (0.35 + 0.65 * spinRatio);
      ax += ix * ctrl; ay += iy * ctrl;

      // 軌道衝刺：在外圈順著繞行方向跑，軸心咬住軌道就加速
      const vt = p.vx * tx + p.vy * ty;
      if (d > ARENA_R * RAIL_IN && a.dash > 0.3 && vt > 70 && spinRatio > 0.15 && !inPocket(p.x, p.y)) {
        ax += tx * 520 * a.dash * (0.4 + 0.6 * spinRatio);
        ay += ty * 520 * a.dash * (0.4 + 0.6 * spinRatio);
        p.dashT = 0.35;
        p.spin -= 6 * a.dash * dt;
        p.railFx -= dt;
        if (p.railFx <= 0) { p.railFx = 0.05; round.events.push({ type: 'rail', side: i, x: p.x, y: p.y }); }
      }
      if (p.dashT > 0) p.dashT -= dt;

      // 必殺衝刺（每局一次）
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
      const fr = Math.pow(0.45, dt);
      p.vx *= fr; p.vy *= fr;
      p.x += p.vx * dt; p.y += p.vy * dt;

      p.spin -= ((9 + p.spin * 0.009) / a.sta + il * 4) * dt;
      p.angle += spinRatio * 38 * dt;
      if (p.hitFlash > 0) p.hitFlash -= dt;
      p.sinceHit += dt;
      if (p.spin <= 0) { p.spin = 0; p.state = 'stopped'; round.events.push({ type: 'stop', side: i }); }

      // 場邊：凹槽較容易掉進去；其他地方要撞很快才會飛出場牆
      const dist = Math.hypot(p.x, p.y);
      if (dist + p.radius > ARENA_R) {
        const nx = p.x / dist, ny = p.y / dist;
        const vn = p.vx * nx + p.vy * ny;
        // 凹槽只對剛被撞過的陀螺有效：自己沿軌道跑過凹槽不會掉進去
        const pocket = inPocket(p.x, p.y) && p.sinceHit < 0.6;
        const limit = (pocket ? POCKET_OUT_SPEED : WALL_OUT_SPEED) / Math.sqrt(a.mass);
        if (vn > limit) {
          p.state = 'out';
          const o = round.tops[1 - i];
          p.outKind = pocket ? ((o.dashT > 0 || o.boostT > 0) ? 'rail' : 'pocket') : 'over';
          round.events.push({ type: 'out', side: i, x: p.x, y: p.y, kind: p.outKind });
        } else if (vn > 0) {
          p.vx -= 1.6 * vn * nx; p.vy -= 1.6 * vn * ny;
          const k = (ARENA_R - p.radius) / dist; p.x *= k; p.y *= k;
          p.spin -= vn * 0.05;
          if (vn > 60) round.events.push({ type: 'wall', side: i, x: p.x, y: p.y, power: vn });
        }
      }
    }

    // 碰撞
    const live = (p) => p.state === 'spin' || p.state === 'stopped';
    if (live(A) && live(B)) {
      const dx = B.x - A.x, dy = B.y - A.y;
      const dist = Math.hypot(dx, dy) || 0.001;
      const minD = A.radius + B.radius;
      if (dist < minD) {
        const nx = dx / dist, ny = dy / dist;
        const mA = A.a.mass, mB = B.a.mass;
        const overlap = minD - dist;
        A.x -= nx * overlap * mB / (mA + mB); A.y -= ny * overlap * mB / (mA + mB);
        B.x += nx * overlap * mA / (mA + mB); B.y += ny * overlap * mA / (mA + mB);
        const vn = (B.vx - A.vx) * nx + (B.vy - A.vy) * ny;
        if (vn < 0) {
          const mult = (p) => (p.boostT > 0 ? 1.4 : p.dashT > 0 ? 1.2 : 1) * (p.state === 'spin' ? 1 : 0.2);
          const baseA = A.a.atk * A.a.upper, baseB = B.a.atk * B.a.upper;
          const atkA = baseA * mult(A), atkB = baseB * mult(B);
          const j = -(1.85 * vn) / (1 / mA + 1 / mB);
          const clash = 40 + 0.11 * (A.spin * atkA + B.spin * atkB) / 2;
          // 攻擊力越高，把對手彈開的力量越大（非線性），防禦力能抵銷一部分
          const kA = clash * Math.pow(baseB, 1.8) * mult(B) / Math.pow(A.a.def, 0.8) / mA;
          const kB = clash * Math.pow(baseA, 1.8) * mult(A) / Math.pow(B.a.def, 0.8) / mB;
          A.vx -= (j / mA + kA) * nx; A.vy -= (j / mA + kA) * ny;
          B.vx += (j / mB + kB) * nx; B.vy += (j / mB + kB) * ny;
          const impact = Math.abs(vn) * 0.14 + 7;
          A.spin -= impact * Math.pow(atkB, 1.6) / A.a.def;
          B.spin -= impact * Math.pow(atkA, 1.6) / B.a.def;
          A.hitFlash = B.hitFlash = 0.12;
          A.sinceHit = B.sinceHit = 0;
          round.events.push({ type: 'hit', x: (A.x + B.x) / 2, y: (A.y + B.y) / 2, power: Math.abs(vn) + clash, nx, ny });
          // 分解：撞擊越重、固鎖刃數越少、轉速越低，越容易分解
          const risk = (p, other) => {
            if (p.state !== 'spin') return 0;
            const stress = (Math.abs(vn) + clash) * other / 600;
            p.wear += stress * 0.02;
            return Math.max(0, stress - p.a.burstRes * BURST_K) * Math.max(0.08, 1.1 - p.spin / MAX_SPIN) * (1 + p.wear) * BURST_MUL;
          };
          const rA = risk(A, atkB), rB = risk(B, atkA);
          // 一次碰撞最多只有一方分解（風險較高的一方先判定）
          for (const [p, c] of rA >= rB ? [[A, rA], [B, rB]] : [[B, rB], [A, rA]]) {
            if (c > 0 && rand() < c) { p.state = 'burst'; p.outKind = 'burst'; round.events.push({ type: 'burst', side: p.side, x: p.x, y: p.y }); break; }
          }
          for (const p of [A, B]) if (p.state === 'spin' && p.spin <= 0) { p.spin = 0; p.state = 'stopped'; round.events.push({ type: 'stop', side: p.side }); }
        }
      }
    }

    // 勝負
    const dead = round.tops.map((p) => p.state !== 'spin');
    if (dead[0] || dead[1]) {
      round.over = true;
      if (dead[0] && dead[1]) {
        // 同時倒下：被撞出場或分解的一方輸；都一樣就平手
        const sev = (p) => (p.state === 'stopped' ? 0 : 1);
        const s0 = sev(round.tops[0]), s1 = sev(round.tops[1]);
        if (s0 === s1) { round.winner = -1; round.finish = '雙方同時倒下'; return; }
        settle(round, s0 > s1 ? 0 : 1);
      } else settle(round, dead[0] ? 0 : 1);
    } else if (round.t >= ROUND_TIME) {
      round.over = true;
      const d = A.spin - B.spin;
      if (Math.abs(d) < 5) { round.winner = -1; round.finish = '時間到・平手'; }
      else { round.winner = d > 0 ? 0 : 1; round.finishKey = 'time'; round.finish = FINISH.time.name; round.points = FINISH.time.pts; }
    }
  }

  function settle(round, loser) {
    const p = round.tops[loser];
    const key = p.state === 'stopped' ? 'spin' : p.outKind;
    round.winner = 1 - loser;
    round.finishKey = key;
    round.finish = FINISH[key].name;
    round.points = FINISH[key].pts;
  }

  function endRound(match, round) {
    if (round.winner >= 0) match.points[round.winner] += round.points;
    match.log.push({ winner: round.winner, finish: round.finish, points: round.points, t: round.t });
    const champ = match.points.findIndex((p) => p >= match.target);
    return { matchOver: champ >= 0 || match.round >= 12, champion: champ >= 0 ? champ : (match.points[0] === match.points[1] ? -1 : (match.points[0] > match.points[1] ? 0 : 1)) };
  }

  // 電腦玩家
  function aiInput(round, side, level, rand) {
    const me = round.tops[side], op = round.tops[1 - side];
    if (me.state !== 'spin') return {};
    const dx = op.x - me.x, dy = op.y - me.y;
    const dist = Math.hypot(dx, dy) || 1;
    const t = me.a.type;
    let ax = 0, ay = 0, boost = false;
    // 攻擊型一直進攻；平衡型轉速領先時進攻；防禦型轉速落後時改為主動撞擊
    const aggressive = t === 'atk' || (t === 'bal' && me.spin >= op.spin) || (t === 'def' && me.spin < op.spin * 0.92);
    if (aggressive) {
      const od = Math.hypot(op.x, op.y) || 1;
      const md = Math.hypot(me.x, me.y) || 1;
      if (me.a.dash > 0.7 && md < ARENA_R * 0.75 && dist > 160) {
        // 先跑到外圈軌道加速
        ax = me.x / md; ay = me.y / md;
      } else {
        const tx = op.x - (op.x / od) * 30, ty = op.y - (op.y / od) * 30;
        ax = tx - me.x; ay = ty - me.y;
      }
      boost = dist < 150 && od > ARENA_R * 0.35 && rand() < 0.04 * level;
    } else {
      ax = -me.x * 0.6; ay = -me.y * 0.6;
      if (dist < 140) { ax += -dy / dist * 80; ay += dx / dist * 80; }
      boost = dist < 70 && me.spin > op.spin && me.spin < 500 && rand() < 0.02 * level;
    }
    const l = Math.hypot(ax, ay) || 1;
    const k = 0.45 + 0.25 * level;
    const jitter = 1.2 - level * 0.4;
    return { ax: (ax / l) * k + (rand() - 0.5) * jitter, ay: (ay / l) * k + (rand() - 0.5) * jitter, boost };
  }

  function randomSpec(rand) {
    const pick = (l) => l[Math.floor(rand() * l.length)].id;
    return { blade: pick(BLADES), ratchet: pick(RATCHETS), bit: pick(BITS) };
  }

  const api = { ARENA_R, MAX_SPIN, ROUND_TIME, TARGET_POINTS, RAIL_IN, POCKETS, POCKET_HALF, TYPES, FINISH,
    BLADES, RATCHETS, BITS, PRESETS, assemble, displayStats, createMatch, createRound, step, endRound, aiInput, randomSpec, inPocket, rng };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.SpinEngine = api;
})(typeof window !== 'undefined' ? window : globalThis);

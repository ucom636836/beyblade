// 旋風陀螺對決：畫面、操作、音效、流程
(function () {
  'use strict';
  const E = window.SpinEngine;
  const $ = (s) => document.querySelector(s);
  const canvas = $('#game');
  const ctx = canvas.getContext('2d');

  // ------------------------------------------------------------ 狀態
  const G = {
    phase: 'menu',            // menu | select | launch | countdown | battle | roundEnd | result | paused
    mode: 'cpu',              // cpu | pvp
    level: 1.5,
    specs: [null, null], cpuSpec: null, selecting: 0, preview: null,
    match: null, round: null,
    launch: null,             // { meter: [t,t], locked: [p|null, p|null] }
    countdown: 0,
    banner: null,             // { text, sub, color, t }
    particles: [], rings: [],
    shake: 0,
    time: 0,
    pausedFrom: null,
    sound: true,
  };

  // ------------------------------------------------------------ 畫布尺寸
  let W = 0, H = 0, DPR = 1, S = 1, CX = 0, CY = 0;
  // ?touch：在桌機上強制顯示觸控介面（截圖檢查用）
  const isTouch = matchMedia('(pointer: coarse)').matches || navigator.maxTouchPoints > 1 || new URLSearchParams(location.search).has('touch');
  function resize() {
    DPR = Math.min(window.devicePixelRatio || 1, 2);
    W = window.innerWidth; H = window.innerHeight;
    canvas.width = W * DPR; canvas.height = H * DPR;
    const hud = 96;
    // 觸控時替搖桿和按鈕留位置：直放雙人上下各留一條，其他情況只留下方（左右角落本來就空著）
    const touchOn = isTouch && document.getElementById('touch').classList.contains('show');
    const portrait = H >= W;
    const pvp = G.mode === 'pvp';
    const ctl = Math.min(W, H) >= 600 ? 190 : 150;
    let top = hud, bottom = 0;
    if (touchOn && portrait) { bottom = ctl; if (pvp) top = hud + ctl - 20; }
    S = Math.min(W - 24, H - top - bottom - 24) / (E.ARENA_R * 2 + 40);
    CX = W / 2; CY = top + (H - top - bottom) / 2 - 4;
    const t = document.getElementById('touch');
    t.classList.toggle('portrait', portrait); t.classList.toggle('landscape', !portrait);
  }
  window.addEventListener('resize', resize);
  resize();

  // ------------------------------------------------------------ 音效（WebAudio 合成，不需要音檔）
  let AC = null;
  function audio() {
    if (!G.sound) return null;
    if (!AC) { try { AC = new (window.AudioContext || window.webkitAudioContext)(); } catch (e) { return null; } }
    if (AC.state === 'suspended') AC.resume();
    return AC;
  }
  function tone(freq, dur, type = 'sine', vol = 0.2, slide = 0) {
    const ac = audio(); if (!ac) return;
    const o = ac.createOscillator(), g = ac.createGain(), t = ac.currentTime;
    o.type = type; o.frequency.setValueAtTime(freq, t);
    if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(30, freq + slide), t + dur);
    g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    o.connect(g).connect(ac.destination); o.start(t); o.stop(t + dur);
  }
  function noise(dur, vol = 0.3, hp = 1200) {
    const ac = audio(); if (!ac) return;
    const len = Math.floor(ac.sampleRate * dur), buf = ac.createBuffer(1, len, ac.sampleRate), d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 2);
    const src = ac.createBufferSource(), f = ac.createBiquadFilter(), g = ac.createGain();
    src.buffer = buf; f.type = 'highpass'; f.frequency.value = hp; g.gain.value = vol;
    src.connect(f).connect(g).connect(ac.destination); src.start();
  }
  const sfx = {
    hit: (p) => { noise(0.12, Math.min(0.5, 0.12 + p / 1500), 900); tone(180 + Math.random() * 80, 0.08, 'square', 0.08); },
    wall: () => noise(0.06, 0.12, 2000),
    launch: () => { noise(0.35, 0.25, 400); tone(300, 0.35, 'sawtooth', 0.08, 500); },
    boost: () => { tone(220, 0.4, 'sawtooth', 0.15, 900); noise(0.25, 0.2, 600); },
    out: () => tone(700, 0.6, 'triangle', 0.18, -600),
    rail: () => tone(520, 0.18, 'sawtooth', 0.05, 380),
    burstSfx: () => { noise(0.4, 0.45, 300); tone(160, 0.4, 'square', 0.12, -100); },
    tick: () => tone(660, 0.09, 'square', 0.1),
    go: () => tone(990, 0.3, 'square', 0.12),
    win: () => [523, 659, 784, 1046].forEach((f, i) => setTimeout(() => tone(f, 0.25, 'triangle', 0.15), i * 110)),
  };

  // ------------------------------------------------------------ 畫面切換
  function show(id) {
    document.querySelectorAll('.screen').forEach((s) => s.classList.toggle('show', s.id === id));
  }
  function hideScreens() { document.querySelectorAll('.screen').forEach((s) => s.classList.remove('show')); }
  function setTouch(on) {
    $('#touch').classList.toggle('show', on && isTouch);
    $('#touch').classList.toggle('pvp', G.mode === 'pvp');
    resize();
  }
  const padBtns = [...document.querySelectorAll('.pad .touch-btn')];
  const setPadText = (t) => padBtns.forEach((b) => { b.textContent = t; b.disabled = false; });

  document.querySelectorAll('[data-mode]').forEach((b) => b.addEventListener('click', () => {
    audio();
    G.mode = b.dataset.mode;
    G.level = parseFloat($('#level').value);
    openSelect(0);
  }));
  document.querySelectorAll('[data-back]').forEach((b) => b.addEventListener('click', toMenu));
  $('#btnHelp').addEventListener('click', () => show('help'));
  $('#btnSound').addEventListener('click', (e) => { G.sound = !G.sound; e.target.textContent = '音效：' + (G.sound ? '開' : '關'); });
  $('#btnAgain').addEventListener('click', () => startMatch());
  $('#btnMenu').addEventListener('click', toMenu);
  $('#btnResume').addEventListener('click', resume);
  $('#btnQuit').addEventListener('click', toMenu);

  function toMenu() { G.phase = 'menu'; G.round = null; setTouch(false); show('title'); }

  // ------------------------------------------------------------ 組裝工坊
  const SAVE_KEY = 'spinclash.builds';
  function loadSaved() { try { return JSON.parse(localStorage.getItem(SAVE_KEY)) || []; } catch (e) { return []; } }
  const saved = loadSaved();
  G.specs = [saved[0] || { ...E.PRESETS[0] }, saved[1] || { ...E.PRESETS[3] }];
  delete G.specs[0].name; delete G.specs[1].name;
  const lists = { blade: ['#listBlade', E.BLADES], ratchet: ['#listRatchet', E.RATCHETS], bit: ['#listBit', E.BITS] };
  const typeTag = (t) => `<span class="tag-${t}">${E.TYPES[t] || ''}</span>`;
  for (const [slot, [sel, parts]] of Object.entries(lists)) {
    const el = $(sel);
    parts.forEach((pt) => {
      const b = document.createElement('button');
      b.className = 'part'; b.dataset.slot = slot; b.dataset.id = pt.id;
      const color = pt.color || (slot === 'ratchet' ? '#c9d3ea' : '#ffb020');
      b.style.setProperty('--c', color);
      const sub = slot === 'blade' ? `${typeTag(pt.type)}・${pt.g}g`
        : slot === 'ratchet' ? `${pt.teeth} 刃・${['', '低', '中', '高'][pt.h]}`
        : `${typeTag(pt.type)}・${pt.g}g`;
      b.innerHTML = `<div class="pn"><span class="dot"></span>${pt.name}</div><div class="pt">${sub}</div>`;
      b.addEventListener('click', () => { G.specs[G.selecting][slot] = pt.id; tone(500 + Math.random() * 200, 0.07, 'triangle', 0.1); refreshWorkshop(pt.desc); });
      b.addEventListener('mouseenter', () => { $('#partDesc').textContent = `${pt.name}：${pt.desc}`; });
      el.appendChild(b);
    });
  }
  E.PRESETS.forEach((ps) => {
    const b = document.createElement('button');
    b.className = 'btn ghost'; b.textContent = ps.name;
    b.addEventListener('click', () => { Object.assign(G.specs[G.selecting], { blade: ps.blade, ratchet: ps.ratchet, bit: ps.bit }); refreshWorkshop(`推薦配置「${ps.name}」`); });
    $('#presets').appendChild(b);
  });
  const rnd = document.createElement('button');
  rnd.className = 'btn ghost'; rnd.textContent = '隨機';
  rnd.addEventListener('click', () => { G.specs[G.selecting] = E.randomSpec(Math.random); refreshWorkshop('隨機組裝'); });
  $('#presets').prepend(Object.assign(document.createElement('span'), { textContent: '推薦：' }));
  $('#presets').appendChild(rnd);

  function refreshWorkshop(msg) {
    const spec = G.specs[G.selecting];
    const a = E.assemble(spec);
    document.querySelectorAll('.part').forEach((b) => b.classList.toggle('on', spec[b.dataset.slot] === b.dataset.id));
    $('#buildName').textContent = a.name;
    $('#buildName').style.color = a.color;
    $('#buildType').innerHTML = `${typeTag(a.type)}・${a.grams.toFixed(1)} g`;
    const st = E.displayStats(a);
    $('#stats').innerHTML = Object.entries(st).map(([k, v]) =>
      `<div class="stat">${k}<div class="bar" style="--c:${a.color}"><i style="width:${v}%"></i></div><b>${v}</b></div>`).join('');
    if (msg) $('#partDesc').textContent = msg;
    G.preview = a;
  }

  function openSelect(player) {
    G.phase = 'select'; G.selecting = player;
    $('#selectTitle').textContent = G.mode === 'cpu' ? '組裝工坊：組裝你的陀螺' : `組裝工坊：玩家 ${player + 1}`;
    refreshWorkshop(isTouch ? '點零件更換，同時會顯示零件說明。' : '點零件更換；滑鼠移到零件上可以看說明。');
    show('select');
    $('#btnBuild').focus();
  }
  $('#btnBuild').addEventListener('click', () => {
    tone(660, 0.15, 'triangle', 0.14);
    try { localStorage.setItem(SAVE_KEY, JSON.stringify(G.specs)); } catch (e) { /* 無痕模式等情況存不了，不影響遊戲 */ }
    if (G.mode === 'pvp' && G.selecting === 0) return openSelect(1);
    if (G.mode === 'cpu') {
      // 電腦：選一套和玩家不同的推薦配置，困難時偶爾隨機組裝
      const others = E.PRESETS.filter((p) => !(p.blade === G.specs[0].blade && p.bit === G.specs[0].bit));
      const ps = Math.random() < 0.25 ? E.randomSpec(Math.random) : others[Math.floor(Math.random() * others.length)];
      G.cpuSpec = { blade: ps.blade, ratchet: ps.ratchet, bit: ps.bit };
    }
    startMatch();
  });

  // 預覽：俯視與側視
  function drawSide(c, a, w, h) {
    c.clearRect(0, 0, w, h);
    const cx = w / 2, base = h - 14;
    const hh = [0, 14, 20, 26][a.ratchet.h];
    // 軸心
    c.fillStyle = '#ffb020';
    const tipTop = base - 30;
    c.beginPath();
    switch (a.bit.shape) {
      case 'needle': c.moveTo(cx - 12, tipTop); c.lineTo(cx + 12, tipTop); c.lineTo(cx, base); break;
      case 'cone': c.moveTo(cx - 16, tipTop); c.lineTo(cx + 16, tipTop); c.lineTo(cx + 5, base); c.lineTo(cx - 5, base); break;
      case 'ball': c.rect(cx - 14, tipTop, 28, 14); c.arc(cx, base - 12, 12, 0, Math.PI); break;
      case 'disc': c.rect(cx - 14, tipTop, 28, 18); c.rect(cx - 20, base - 12, 40, 6); c.rect(cx - 3, base - 6, 6, 6); break;
      case 'spike': c.moveTo(cx - 15, tipTop); c.lineTo(cx + 15, tipTop); c.lineTo(cx + 10, base); c.lineTo(cx - 2, base - 6); break;
      default: { const half = a.bit.shape === 'wide' ? 15 : 11; c.moveTo(cx - 16, tipTop); c.lineTo(cx + 16, tipTop); c.lineTo(cx + half, base); c.lineTo(cx - half, base); }
    }
    c.closePath(); c.fill();
    if (a.bit.shape === 'gear') { c.fillStyle = '#ffe08a'; for (let i = -3; i <= 3; i++) c.fillRect(cx + i * 4 - 1, base - 3, 2, 3); }
    // 固鎖
    const rTop = tipTop - hh;
    c.fillStyle = '#c9d3ea'; c.fillRect(cx - 34, rTop, 68, hh);
    c.fillStyle = '#7d879f';
    const n = a.ratchet.teeth;
    for (let i = 0; i < n; i++) c.fillRect(cx - 32 + (64 / n) * i + 1, rTop, Math.max(2, 64 / n - 3), 4);
    // 上蓋
    const bTop = rTop - 22;
    c.fillStyle = a.color;
    c.beginPath(); c.moveTo(cx - 86, rTop); c.lineTo(cx - 72, bTop); c.lineTo(cx + 72, bTop); c.lineTo(cx + 86, rTop); c.closePath(); c.fill();
    c.fillStyle = a.accent; c.fillRect(cx - 18, bTop - 6, 36, 6);
    // 標示
    c.fillStyle = '#9aa5c4'; c.font = '11px system-ui, "Microsoft JhengHei", sans-serif'; c.textAlign = 'left';
    c.fillText('上蓋', 4, bTop + 14); c.fillText('固鎖', 4, rTop + hh / 2 + 4); c.fillText('軸心', 4, base - 8);
  }

  // ------------------------------------------------------------ 對戰流程
  function startMatch() {
    const spec1 = G.mode === 'cpu' ? G.cpuSpec : G.specs[1];
    G.match = E.createMatch(G.specs[0], spec1, { seed: (Math.random() * 1e9) | 0 });
    startLaunch();
  }
  function startLaunch() {
    hideScreens();
    setTouch(true);
    G.phase = 'launch';
    G.round = null;
    G.particles = []; G.rings = [];
    G.launch = { t: [Math.random() * 3, Math.random() * 3], locked: [null, null], cpuAt: 0.8 + Math.random() * 1.6 };
    setPadText('發射');
  }
  function meterValue(t) { return 0.5 - 0.5 * Math.cos(t * 3.2); }   // 0..1 來回
  function lockLaunch(side) {
    const L = G.launch;
    if (!L || L.locked[side] !== null) return;
    L.locked[side] = meterValue(L.t[side]);
    tone(400 + L.locked[side] * 600, 0.12, 'square', 0.1);
    if (L.locked[0] !== null && L.locked[1] !== null) {
      G.phase = 'countdown'; G.countdown = 3.0; sfx.tick();
      G.round = E.createRound(G.match, L.locked);
    }
  }
  function startBattle() {
    G.phase = 'battle';
    sfx.launch(); sfx.go();
    setPadText('必殺');
    for (const p of G.round.tops) burst(p.x, p.y, p.a.color, 18, 220);
  }
  function finishRound() {
    const r = G.round;
    const res = E.endRound(G.match, r);
    const name = (s) => (G.mode === 'cpu' ? (s === 0 ? '你' : '電腦') : `P${s + 1}`);
    const color = r.winner >= 0 ? r.tops[r.winner].a.color : '#ffffff';
    G.banner = {
      text: r.winner < 0 ? '平手' : `${name(r.winner)} +${r.points} 分`,
      sub: r.finish + (r.finishKey ? `：${E.FINISH[r.finishKey].desc}` : ''), color, t: 2.6,
      after: () => {
        if (res.matchOver) {
          const champ = res.champion;
          setTouch(false);
          G.phase = 'result';
          $('#resultTitle').textContent = champ < 0 ? '平手！' : (G.mode === 'cpu' ? (champ === 0 ? '你贏了！' : '電腦獲勝') : `玩家 ${champ + 1} 獲勝！`);
          $('#resultTitle').style.color = champ >= 0 ? G.match.builds[champ].color : '';
          $('#resultSub').textContent = `比數 ${G.match.points[0]} : ${G.match.points[1]}　｜　` +
            G.match.log.map((l, i) => `第 ${i + 1} 局 ${l.winner < 0 ? '平手' : `${name(l.winner)} +${l.points}`}（${l.finish}）`).join('、');
          show('result');
          if (champ === 0 || G.mode === 'pvp') sfx.win();
        } else startLaunch();
      },
    };
    G.phase = 'roundEnd';
    if (r.winner >= 0 && (G.mode === 'pvp' || r.winner === 0)) sfx.win();
  }
  function pause() {
    if (!['launch', 'countdown', 'battle'].includes(G.phase)) return;
    G.pausedFrom = G.phase; G.phase = 'paused'; show('pause'); $('#btnResume').focus();
  }
  function resume() { if (G.phase !== 'paused') return; G.phase = G.pausedFrom; hideScreens(); }

  // ------------------------------------------------------------ 輸入
  const keys = new Set();
  const pressed = new Set();      // 這一格新按下的鍵
  window.addEventListener('keydown', (e) => {
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', ' '].includes(e.key) && G.phase !== 'menu' && G.phase !== 'select') e.preventDefault();
    if (G.phase === 'menu' || G.phase === 'select') return;
    if (!e.repeat) pressed.add(e.code);
    keys.add(e.code);
    if (e.code === 'Escape' || e.code === 'KeyP') { G.phase === 'paused' ? resume() : pause(); }
  });
  window.addEventListener('keyup', (e) => keys.delete(e.code));
  window.addEventListener('blur', () => { keys.clear(); pause(); });

  // 觸控：每位玩家一組搖桿＋按鈕，各自追蹤自己的手指，兩人可以同時操作
  const touch = [0, 1].map(() => ({ ax: 0, ay: 0, btn: false, id: null }));
  document.querySelectorAll('.pad').forEach((pad) => {
    const p = +pad.dataset.p, T = touch[p];
    const stick = pad.querySelector('.stick'), knob = stick.querySelector('.knob');
    const rotated = () => p === 1 && $('#touch').classList.contains('pvp') && $('#touch').classList.contains('portrait');
    function move(e) {
      const r = stick.getBoundingClientRect();
      let dx = e.clientX - (r.left + r.width / 2), dy = e.clientY - (r.top + r.height / 2);
      const max = r.width / 2, l = Math.hypot(dx, dy);
      if (l > max) { dx *= max / l; dy *= max / l; }
      // 輸入一律用螢幕方向：手指往哪推，陀螺就往畫面的哪個方向走（坐對面的人也一樣直覺）
      T.ax = dx / max; T.ay = dy / max;
      // 轉了 180° 的那組，旋鈕要反向位移才會停在手指底下
      const k = rotated() ? -1 : 1;
      knob.style.transform = `translate(${dx * k}px, ${dy * k}px)`;
    }
    stick.addEventListener('pointerdown', (e) => { e.preventDefault(); audio(); T.id = e.pointerId; stick.setPointerCapture(e.pointerId); move(e); });
    stick.addEventListener('pointermove', (e) => { if (e.pointerId === T.id) move(e); });
    const end = (e) => { if (e.pointerId !== T.id) return; T.id = null; T.ax = T.ay = 0; knob.style.transform = ''; };
    stick.addEventListener('pointerup', end); stick.addEventListener('pointercancel', end);
    pad.querySelector('.touch-btn').addEventListener('pointerdown', (e) => { e.preventDefault(); audio(); T.btn = true; });
  });
  $('#touchPause').addEventListener('click', () => pause());

  function readInput(side) {
    const k = (c) => keys.has(c);
    let ax = 0, ay = 0, act = false;
    const wasd = () => { ax += (k('KeyD') ? 1 : 0) - (k('KeyA') ? 1 : 0); ay += (k('KeyS') ? 1 : 0) - (k('KeyW') ? 1 : 0); };
    const arrows = () => { ax += (k('ArrowRight') ? 1 : 0) - (k('ArrowLeft') ? 1 : 0); ay += (k('ArrowDown') ? 1 : 0) - (k('ArrowUp') ? 1 : 0); };
    if (G.mode === 'cpu') {
      wasd(); arrows();
      act = pressed.has('Space') || pressed.has('Enter') || touch[0].btn;
      ax += touch[0].ax; ay += touch[0].ay;
    } else if (side === 0) {
      wasd(); act = pressed.has('KeyF') || pressed.has('Space') || touch[0].btn;
      ax += touch[0].ax; ay += touch[0].ay;
    } else {
      // P2：Enter 以外也可以用右 Shift、句點、斜線、數字鍵盤 0（有些鍵盤或平板外接鍵盤 Enter 不好按）
      arrows(); act = ['Enter', 'NumpadEnter', 'ShiftRight', 'Period', 'Slash', 'Numpad0'].some((c) => pressed.has(c)) || touch[1].btn;
      ax += touch[1].ax; ay += touch[1].ay;
    }
    return { ax: Math.max(-1, Math.min(1, ax)), ay: Math.max(-1, Math.min(1, ay)), act };
  }

  // ------------------------------------------------------------ 特效
  function burst(x, y, color, n, speed) {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2, v = speed * (0.3 + Math.random() * 0.7);
      G.particles.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life: 0.35 + Math.random() * 0.35, max: 0.7, color, size: 1.5 + Math.random() * 2.5 });
    }
  }
  function handleEvents(r) {
    for (const ev of r.events) {
      if (ev.type === 'hit') {
        const n = Math.min(40, 8 + ev.power / 18);
        burst(ev.x, ev.y, '#ffe08a', n, 160 + ev.power * 0.6);
        burst(ev.x, ev.y, '#ffffff', n / 3, 120);
        G.shake = Math.min(14, G.shake + ev.power / 60);
        sfx.hit(ev.power);
      } else if (ev.type === 'wall') {
        burst(ev.x, ev.y, '#9ad0ff', 6, 120); sfx.wall();
      } else if (ev.type === 'boost') {
        const p = r.tops[ev.side];
        G.rings.push({ x: ev.x, y: ev.y, r: 10, life: 0.5, color: p.a.color });
        burst(ev.x, ev.y, p.a.accent, 24, 260); sfx.boost(); G.shake += 6;
      } else if (ev.type === 'out') {
        burst(ev.x, ev.y, r.tops[ev.side].a.color, 40, 320); sfx.out(); G.shake += 12;
      } else if (ev.type === 'rail') {
        const p = r.tops[ev.side];
        G.particles.push({ x: ev.x, y: ev.y, vx: 0, vy: 0, life: 0.3, max: 0.3, color: p.a.accent, size: 3 });
        if (!p.railSfx || G.time - p.railSfx > 0.35) { p.railSfx = G.time; sfx.rail(); }
      } else if (ev.type === 'burst') {
        const p = r.tops[ev.side];
        p.pieces = [p.a.color, '#c9d3ea', '#ffb020'].map((color, k) => {
          const ang = Math.random() * Math.PI * 2;
          return { color, k, x: p.x, y: p.y, vx: Math.cos(ang) * (160 + k * 40), vy: Math.sin(ang) * (160 + k * 40), rot: 0 };
        });
        burst(ev.x, ev.y, '#ffffff', 30, 300); burst(ev.x, ev.y, p.a.color, 30, 260);
        sfx.burstSfx(); G.shake += 14;
      } else if (ev.type === 'stop') {
        const p = r.tops[ev.side]; burst(p.x, p.y, '#888', 12, 80);
      }
    }
  }

  // ------------------------------------------------------------ 主迴圈
  let last = performance.now();
  function frame(now) {
    const dt = Math.min(0.05, (now - last) / 1000); last = now;
    G.time += dt;
    update(dt);
    render(dt);
    pressed.clear(); touch[0].btn = touch[1].btn = false;
    requestAnimationFrame(frame);
  }

  function update(dt) {
    if (G.phase === 'paused') return;
    if (G.phase === 'launch') {
      const L = G.launch;
      for (let s = 0; s < 2; s++) if (L.locked[s] === null) L.t[s] += dt;
      if (G.demo) { if (L.locked[0] === null && L.t[0] > 0.3) lockLaunch(0); if (L.cpuAt > 0.3) L.cpuAt = 0.3; } else if (readInput(0).act) lockLaunch(0);
      if (G.mode === 'pvp' && !G.demo) { if (readInput(1).act) lockLaunch(1); }
      else if (L.locked[1] === null && L.t[1] > L.cpuAt) {
        const v = meterValue(L.t[1]);
        if (v > 0.55 + 0.17 * G.level || L.t[1] > L.cpuAt + 3) lockLaunch(1);
      }
    } else if (G.phase === 'countdown') {
      const before = Math.ceil(G.countdown);
      G.countdown -= dt;
      if (G.countdown <= 0) startBattle();
      else if (Math.ceil(G.countdown) !== before) sfx.tick();
    } else if (G.phase === 'battle') {
      const r = G.round;
      const i0 = G.demo ? null : readInput(0);
      const inputs = [G.demo ? E.aiInput(r, 0, 2, Math.random) : { ax: i0.ax, ay: i0.ay, boost: i0.act }];
      if (G.mode === 'pvp' && !G.demo) { const i1 = readInput(1); inputs.push({ ax: i1.ax, ay: i1.ay, boost: i1.act }); }
      else inputs.push(E.aiInput(r, 1, G.level, Math.random));
      // 固定時間步長，高速碰撞也不會穿透
      const sub = 4;
      for (let k = 0; k < sub && !r.over; k++) { E.step(r, dt / sub, inputs); handleEvents(r); inputs[0].boost = inputs[1].boost = false; }
      padBtns.forEach((b, i) => { b.disabled = r.tops[i].boostUsed; });
      if (r.over) finishRound();
    } else if (G.phase === 'roundEnd') {
      const r = G.round;
      for (const p of r.tops) if (p.state === 'out' || p.state === 'burst') p.outT += dt; else { p.angle += (p.spin / E.MAX_SPIN) * 38 * dt; }
      G.banner.t -= dt;
      if (G.banner.t <= 0) { const f = G.banner.after; G.banner = null; f(); }
    }
    if (G.round) for (const t of G.round.tops) if (t.pieces) for (const pc of t.pieces) { pc.x += pc.vx * dt; pc.y += pc.vy * dt; pc.vx *= 0.96; pc.vy *= 0.96; pc.rot += 8 * dt; }
    for (const p of G.particles) { p.x += p.vx * dt; p.y += p.vy * dt; p.vx *= 0.92; p.vy *= 0.92; p.life -= dt; }
    G.particles = G.particles.filter((p) => p.life > 0);
    for (const g of G.rings) { g.r += 500 * dt; g.life -= dt; }
    G.rings = G.rings.filter((g) => g.life > 0);
    G.shake *= Math.pow(0.02, dt);
  }

  // ------------------------------------------------------------ 繪圖
  function drawTop(c, def, x, y, scale, angle, spinRatio, opts = {}) {
    const R = (24 + 6 * def.mass) * scale;
    // 轉速低時晃動（歲差）
    const wob = Math.pow(1 - spinRatio, 3) * 7 * scale;
    const wx = x + Math.cos(angle * 0.31) * wob, wy = y + Math.sin(angle * 0.31) * wob;
    c.save();
    c.translate(wx, wy);
    if (opts.alpha !== undefined) c.globalAlpha = opts.alpha;
    // 陰影
    c.fillStyle = 'rgba(0,0,0,0.35)';
    c.beginPath(); c.ellipse(4 * scale, 6 * scale, R * 1.02, R * 0.9, 0, 0, Math.PI * 2); c.fill();
    // 轉動殘影光環
    if (spinRatio > 0.05) {
      const g = c.createRadialGradient(0, 0, R * 0.6, 0, 0, R * 1.35);
      g.addColorStop(0, hexA(def.color, 0)); g.addColorStop(0.7, hexA(def.color, 0.25 * spinRatio)); g.addColorStop(1, hexA(def.color, 0));
      c.fillStyle = g; c.beginPath(); c.arc(0, 0, R * 1.35, 0, Math.PI * 2); c.fill();
    }
    c.rotate(angle);
    // 底盤
    const base = c.createRadialGradient(-R * 0.3, -R * 0.3, R * 0.1, 0, 0, R);
    base.addColorStop(0, '#5a6378'); base.addColorStop(1, '#1d2230');
    c.fillStyle = base; c.beginPath(); c.arc(0, 0, R * 0.92, 0, Math.PI * 2); c.fill();
    // 刃
    const n = def.blades;
    c.fillStyle = def.color;
    for (let i = 0; i < n; i++) {
      c.save(); c.rotate((i / n) * Math.PI * 2);
      c.beginPath();
      c.moveTo(R * 0.25, -R * 0.18);
      c.quadraticCurveTo(R * 1.05, -R * 0.42, R * 1.0, R * 0.12);
      c.lineTo(R * 0.55, R * 0.28);
      c.closePath(); c.fill();
      c.restore();
    }
    // 內環
    c.strokeStyle = def.accent; c.lineWidth = Math.max(1.5, 3 * scale);
    c.beginPath(); c.arc(0, 0, R * 0.55, 0, Math.PI * 2); c.stroke();
    c.fillStyle = hexA(def.accent, 0.85);
    for (let i = 0; i < n; i++) { const a = (i / n) * Math.PI * 2 + 0.4; c.beginPath(); c.arc(Math.cos(a) * R * 0.55, Math.sin(a) * R * 0.55, R * 0.07, 0, Math.PI * 2); c.fill(); }
    // 軸心
    const hub = c.createRadialGradient(-R * 0.08, -R * 0.08, 1, 0, 0, R * 0.28);
    hub.addColorStop(0, '#ffffff'); hub.addColorStop(1, def.color);
    c.fillStyle = hub; c.beginPath(); c.arc(0, 0, R * 0.26, 0, Math.PI * 2); c.fill();
    if (opts.flash) { c.globalAlpha = 0.6; c.fillStyle = '#fff'; c.beginPath(); c.arc(0, 0, R, 0, Math.PI * 2); c.fill(); }
    c.restore();
  }
  function hexA(hex, a) {
    const n = parseInt(hex.slice(1), 16);
    return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`;
  }

  const MENU_TOPS = [E.assemble(E.PRESETS[0]), E.assemble(E.PRESETS[3])];
  function drawArena(c) {
    const R = E.ARENA_R * S;
    // 外框
    c.fillStyle = '#151c2e'; c.beginPath(); c.arc(CX, CY, R + 18 * S, 0, Math.PI * 2); c.fill();
    c.strokeStyle = '#ffb020'; c.lineWidth = 4 * S; c.beginPath(); c.arc(CX, CY, R + 14 * S, 0, Math.PI * 2); c.stroke();
    // 碗面
    const g = c.createRadialGradient(CX, CY, 0, CX, CY, R);
    g.addColorStop(0, '#2d3a5c'); g.addColorStop(0.7, '#1e2741'); g.addColorStop(1, '#0f1526');
    c.fillStyle = g; c.beginPath(); c.arc(CX, CY, R, 0, Math.PI * 2); c.fill();
    // 同心圓與放射線
    c.strokeStyle = 'rgba(160,190,255,0.10)'; c.lineWidth = 1.5;
    for (let k = 1; k <= 4; k++) { c.beginPath(); c.arc(CX, CY, R * k / 4.4, 0, Math.PI * 2); c.stroke(); }
    for (let k = 0; k < 12; k++) {
      const a = k / 12 * Math.PI * 2;
      c.beginPath(); c.moveTo(CX + Math.cos(a) * R * 0.15, CY + Math.sin(a) * R * 0.15); c.lineTo(CX + Math.cos(a) * R, CY + Math.sin(a) * R); c.stroke();
    }
    c.fillStyle = 'rgba(255,176,32,0.25)'; c.beginPath(); c.arc(CX, CY, 10 * S, 0, Math.PI * 2); c.fill();
    // 加速軌道（外圈）
    c.strokeStyle = 'rgba(255,176,32,0.09)'; c.lineWidth = (1 - E.RAIL_IN) * R;
    c.beginPath(); c.arc(CX, CY, R * (1 + E.RAIL_IN) / 2, 0, Math.PI * 2); c.stroke();
    c.strokeStyle = 'rgba(255,210,120,0.35)'; c.lineWidth = 1.5; c.setLineDash([6 * S, 10 * S]);
    c.beginPath(); c.arc(CX, CY, R * E.RAIL_IN, 0, Math.PI * 2); c.stroke(); c.setLineDash([]);
    // 凹槽（三處）
    for (const ang of E.POCKETS) {
      c.fillStyle = '#05070d';
      c.beginPath(); c.arc(CX, CY, R + 16 * S, ang - E.POCKET_HALF, ang + E.POCKET_HALF);
      c.arc(CX, CY, R * 0.93, ang + E.POCKET_HALF, ang - E.POCKET_HALF, true); c.closePath(); c.fill();
      c.strokeStyle = '#ff5a3c'; c.lineWidth = 2;
      c.beginPath(); c.arc(CX, CY, R * 0.93, ang - E.POCKET_HALF, ang + E.POCKET_HALF); c.stroke();
    }
  }

  function drawHUD(c) {
    const r = G.round, m = G.match;
    if (!m) return;
    const pad = 16, barW = Math.min(360, W / 2 - 90), y = 18;
    for (let s = 0; s < 2; s++) {
      const def = m.builds[s];
      const p = r ? r.tops[s] : null;
      const ratio = p ? p.spin / E.MAX_SPIN : (G.launch && G.launch.locked[s] !== null ? 0.6 + 0.4 * G.launch.locked[s] : 0);
      const x = s === 0 ? pad : W - pad - barW;
      const label = G.mode === 'cpu' ? (s === 0 ? '你' : '電腦') : `P${s + 1}`;
      c.textAlign = s === 0 ? 'left' : 'right';
      c.fillStyle = def.color; c.font = 'bold 18px system-ui, "Microsoft JhengHei", sans-serif';
      c.fillText(`${label}・${def.blade.name}`, s === 0 ? x : x + barW, y + 14);
      c.fillStyle = 'rgba(255,255,255,0.1)'; roundRect(c, x, y + 24, barW, 14, 7); c.fill();
      c.fillStyle = ratio < 0.2 ? '#ff4d4d' : def.color;
      const w = barW * Math.max(0, Math.min(1, ratio));
      roundRect(c, s === 0 ? x : x + barW - w, y + 24, w, 14, 7); c.fill();
      c.fillStyle = '#cfd6ea'; c.font = '12px system-ui, sans-serif';
      const rpm = p ? Math.round(p.spin * 8) : 0;
      const info = p ? `${rpm} RPM${p.dashT > 0 ? '　軌道衝刺！' : ''}${p.boostUsed ? '' : '　必殺可用'}` : def.name;
      c.fillText(info, s === 0 ? x : x + barW, y + 56);
      // 得分（先拿 m.target 分）
      for (let k = 0; k < m.target; k++) {
        const cx = s === 0 ? x + barW + 16 + k * 15 : x - 16 - k * 15;
        c.beginPath(); c.arc(cx, y + 31, 5.5, 0, Math.PI * 2);
        c.fillStyle = k < m.points[s] ? '#ffd23f' : 'rgba(255,255,255,0.15)'; c.fill();
      }
    }
    c.textAlign = 'center';
    c.fillStyle = '#eef2ff'; c.font = 'bold 22px system-ui, sans-serif';
    c.fillText(`第 ${m.round || 1} 局`, W / 2, y + 16);
    if (r) {
      const left = Math.max(0, E.ROUND_TIME - r.t);
      c.font = '15px system-ui, sans-serif'; c.fillStyle = left < 10 ? '#ff6a6a' : '#9aa5c4';
      c.fillText(`${Math.ceil(left)} 秒`, W / 2, y + 40);
    }
  }
  function roundRect(c, x, y, w, h, r) {
    r = Math.min(r, w / 2, h / 2);
    c.beginPath(); c.moveTo(x + r, y); c.arcTo(x + w, y, x + w, y + h, r); c.arcTo(x + w, y + h, x, y + h, r);
    c.arcTo(x, y + h, x, y, r); c.arcTo(x, y, x + w, y, r); c.closePath();
  }

  function drawLaunch(c) {
    const L = G.launch;
    for (let s = 0; s < 2; s++) {
      const def = G.match.builds[s];
      const side = s === 0 ? -1 : 1;
      const x = CX + side * E.ARENA_R * 0.62 * S, y = CY;
      const v = L.locked[s] !== null ? L.locked[s] : meterValue(L.t[s]);
      drawTop(c, def, x, y, S, G.time * 0.5 * side, 0.3, { alpha: 0.85 });
      // 蓄力條
      const bw = 26 * S + 10, bh = 150 * S + 40, bx = x - bw / 2, by = y - bh / 2 - 10;
      const mx = s === 0 ? bx - bw - 26 : bx + bw + 26;
      c.fillStyle = 'rgba(0,0,0,0.5)'; roundRect(c, mx, by, bw, bh, 8); c.fill();
      const grad = c.createLinearGradient(0, by + bh, 0, by);
      grad.addColorStop(0, '#3fa7ff'); grad.addColorStop(0.6, '#ffd23f'); grad.addColorStop(1, '#ff3c3c');
      c.fillStyle = grad; roundRect(c, mx + 4, by + 4 + (bh - 8) * (1 - v), bw - 8, (bh - 8) * v, 5); c.fill();
      c.strokeStyle = 'rgba(255,255,255,0.5)'; c.lineWidth = 2; c.beginPath(); c.moveTo(mx - 4, by + bh * 0.1); c.lineTo(mx + bw + 4, by + bh * 0.1); c.stroke();
      c.textAlign = 'center'; c.font = 'bold 15px system-ui, "Microsoft JhengHei", sans-serif';
      c.fillStyle = L.locked[s] !== null ? '#7dffb0' : '#ffffff';
      const keyHint = G.mode === 'cpu' ? (s === 0 ? (isTouch ? '點「發射」' : '按空白鍵') : '電腦準備中') : (isTouch ? '點「發射」' : (s === 0 ? '按 F' : '按 Enter／右 Shift'));
      c.fillText(L.locked[s] !== null ? `${Math.round(v * 100)}%！` : keyHint, mx + bw / 2, by + bh + 22);
    }
    c.textAlign = 'center'; c.fillStyle = '#ffd23f'; c.font = 'bold 30px system-ui, "Microsoft JhengHei", sans-serif';
    c.fillText('蓄力條最滿時發射！', CX, CY - E.ARENA_R * S * 0.55);
  }

  function render() {
    ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
    ctx.fillStyle = '#0b0f1a'; ctx.fillRect(0, 0, W, H);
    // 背景光暈
    const bg = ctx.createRadialGradient(W / 2, H * 0.55, 10, W / 2, H * 0.55, Math.max(W, H) * 0.7);
    bg.addColorStop(0, '#16203a'); bg.addColorStop(1, '#070a12');
    ctx.fillStyle = bg; ctx.fillRect(0, 0, W, H);

    const sx = (Math.random() - 0.5) * G.shake, sy = (Math.random() - 0.5) * G.shake;
    ctx.save(); ctx.translate(sx, sy);
    drawArena(ctx);

    if (G.phase === 'menu' || G.phase === 'select') {
      // 主選單背景：兩顆陀螺在場上繞
      const t = G.time;
      drawTop(ctx, MENU_TOPS[0], CX + Math.cos(t * 0.9) * 150 * S, CY + Math.sin(t * 0.9) * 150 * S, S, t * 20, 1);
      drawTop(ctx, MENU_TOPS[1], CX + Math.cos(t * 0.9 + Math.PI) * 150 * S, CY + Math.sin(t * 0.9 + Math.PI) * 150 * S, S, -t * 20, 1);
    } else if (G.phase === 'launch' || (G.phase === 'paused' && G.pausedFrom === 'launch')) {
      drawLaunch(ctx);
    } else if (G.round) {
      const r = G.round;
      for (const p of r.tops) {
        const x = CX + p.x * S, y = CY + p.y * S;
        if (p.state === 'out') {
          const k = Math.min(1, p.outT / 0.8);
          const dx = p.x / (Math.hypot(p.x, p.y) || 1), dy = p.y / (Math.hypot(p.x, p.y) || 1);
          // 掉進凹槽：往下沉並縮小；飛越場牆：往外飛並放大
          const sink = p.outKind === 'over' ? 1 + k * 0.6 : 1 - k * 0.5;
          const dist = p.outKind === 'over' ? 220 : 40;
          drawTop(ctx, p.a, x + dx * k * dist * S, y + dy * k * dist * S, S * sink, p.angle + p.outT * 20, 0.6, { alpha: 1 - k });
        } else if (p.state === 'burst') {
          const k = Math.min(1, p.outT / 1.2);
          ctx.globalAlpha = 1 - k * 0.7;
          for (const pc of p.pieces || []) {
            ctx.save(); ctx.translate(CX + pc.x * S, CY + pc.y * S); ctx.rotate(pc.rot);
            ctx.fillStyle = pc.color;
            const sz = (pc.k === 0 ? 30 : pc.k === 1 ? 18 : 9) * S;
            if (pc.k === 0) { for (let i = 0; i < p.a.blades; i++) { ctx.rotate(Math.PI * 2 / p.a.blades); ctx.fillRect(sz * 0.2, -sz * 0.15, sz * 0.8, sz * 0.3); } }
            else { ctx.beginPath(); ctx.arc(0, 0, sz, 0, Math.PI * 2); ctx.fill(); }
            ctx.restore();
          }
          ctx.globalAlpha = 1;
        } else {
          drawTop(ctx, p.a, x, y, S, p.angle, p.spin / E.MAX_SPIN, { flash: p.hitFlash > 0, alpha: p.state === 'stopped' ? 0.75 : 1 });
          if (p.boostT > 0) { ctx.strokeStyle = hexA(p.a.accent, 0.8); ctx.lineWidth = 3; ctx.beginPath(); ctx.arc(x, y, p.radius * S * 1.5, 0, Math.PI * 2); ctx.stroke(); }
          if (p.dashT > 0) { ctx.strokeStyle = hexA('#ffb020', 0.7); ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(x, y, p.radius * S * 1.25, 0, Math.PI * 2); ctx.stroke(); }
        }
      }
    }
    for (const g of G.rings) {
      ctx.strokeStyle = hexA(g.color, Math.max(0, g.life * 2)); ctx.lineWidth = 4;
      ctx.beginPath(); ctx.arc(CX + g.x * S, CY + g.y * S, g.r * S, 0, Math.PI * 2); ctx.stroke();
    }
    for (const p of G.particles) {
      ctx.globalAlpha = Math.max(0, p.life / p.max);
      ctx.fillStyle = p.color; ctx.beginPath(); ctx.arc(CX + p.x * S, CY + p.y * S, p.size, 0, Math.PI * 2); ctx.fill();
    }
    ctx.globalAlpha = 1;
    ctx.restore();

    if (!['menu', 'select'].includes(G.phase)) drawHUD(ctx);

    // 倒數與橫幅
    ctx.textAlign = 'center';
    if (G.phase === 'countdown' || (G.phase === 'paused' && G.pausedFrom === 'countdown')) {
      const n = Math.ceil(G.countdown);
      const k = G.countdown - Math.floor(G.countdown);
      ctx.font = `900 ${Math.round(90 + 60 * k)}px system-ui, sans-serif`;
      ctx.fillStyle = `rgba(255,210,63,${0.4 + 0.6 * k})`;
      ctx.fillText(n > 0 ? String(n) : '', CX, CY + 30);
      if (G.round) for (const p of G.round.tops) drawTop(ctx, p.a, CX + p.x * S, CY + p.y * S, S, G.time * 3, 0.5, { alpha: 0.6 });
    }
    if (G.phase === 'battle' && G.round.t < 0.7) {
      ctx.font = '900 96px system-ui, sans-serif'; ctx.fillStyle = `rgba(255,255,255,${1 - G.round.t / 0.7})`;
      ctx.fillText('GO!', CX, CY + 30);
    }
    if (G.banner) {
      const b = G.banner, a = Math.min(1, (2.6 - b.t) * 4, b.t * 3);
      ctx.fillStyle = `rgba(0,0,0,${0.55 * a})`; ctx.fillRect(0, CY - 70, W, 130);
      ctx.globalAlpha = a;
      ctx.font = '900 56px system-ui, "Microsoft JhengHei", sans-serif'; ctx.fillStyle = b.color;
      ctx.fillText(b.text, CX, CY + 4);
      ctx.font = `bold ${W < 600 ? 15 : 22}px system-ui, "Microsoft JhengHei", sans-serif`; ctx.fillStyle = '#eef2ff';
      ctx.fillText(b.sub, CX, CY + 42);
      ctx.globalAlpha = 1;
    }
  }

  // 組裝工坊的預覽
  let pvAngle = 0;
  function renderPreviews() {
    if (G.phase === 'select' && G.preview) {
      const top = $('#pvTop'), side = $('#pvSide');
      const c = top.getContext('2d');
      c.clearRect(0, 0, top.width, top.height);
      pvAngle += 0.2;
      drawTop(c, G.preview, top.width / 2, top.height / 2, 2.4, pvAngle, 1);
      drawSide(side.getContext('2d'), G.preview, side.width, side.height);
    }
    requestAnimationFrame(renderPreviews);
  }

  // 全螢幕（瀏覽器支援才顯示按鈕；iPad 用「加入主畫面」開啟就是全螢幕）
  const fsTarget = document.documentElement;
  if (fsTarget.requestFullscreen || fsTarget.webkitRequestFullscreen) {
    const bf = $('#btnFull'); bf.hidden = false;
    bf.addEventListener('click', () => {
      if (document.fullscreenElement || document.webkitFullscreenElement) (document.exitFullscreen || document.webkitExitFullscreen).call(document);
      else (fsTarget.requestFullscreen || fsTarget.webkitRequestFullscreen).call(fsTarget);
    });
  }
  // 離線快取：加入主畫面後沒有網路也能玩（file:// 開啟時不註冊）
  if ('serviceWorker' in navigator && location.protocol.startsWith('http') && !location.search.includes('demo')) {
    window.addEventListener('load', () => navigator.serviceWorker.register('sw.js').catch(() => {}));
  }

  show('title');
  // ?demo：電腦對電腦自動對戰（展示、截圖檢查用）
  if (new URLSearchParams(location.search).has('demo')) {
    const q = new URLSearchParams(location.search);
    G.demo = true; G.sound = false; G.mode = q.has('pvp') ? 'pvp' : 'cpu';
    if (q.has('pvp')) G.specs[1] = { ...E.PRESETS[2] };
    G.specs[0] = { ...E.PRESETS[+q.get('a') || 0] }; G.cpuSpec = { ...E.PRESETS[q.has('b') ? +q.get('b') : 2] };
    if (q.has('help')) { G.demo = false; show('help'); } else if (q.has('ws')) { G.demo = false; openSelect(0); } else startMatch();
    // ?demo&t=秒數：先快轉（截圖測試用）
    const ff = parseFloat(q.get('t'));
    if (ff > 0) for (let k = 0; k < ff * 60; k++) { update(1 / 60); pressed.clear(); }
  }
  requestAnimationFrame(frame);
  requestAnimationFrame(renderPreviews);
})();

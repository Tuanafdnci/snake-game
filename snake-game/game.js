// ═══════════════════════════════════════════════════════════
//  SNAKE ULTIMATE — game.js  (v3)
// ═══════════════════════════════════════════════════════════

// ── Canvas setup ──────────────────────────────────────────
const canvas = document.getElementById('canvas');
const ctx    = canvas.getContext('2d');
const COLS = 18, ROWS = 18;
let CELL = canvas.width / COLS;   // recalculated on resize

// ── Theme ─────────────────────────────────────────────────
let darkMode = localStorage.getItem('snakeTheme') !== 'light';
applyTheme();
document.getElementById('theme-toggle').addEventListener('click', () => {
  darkMode = !darkMode;
  applyTheme();
  localStorage.setItem('snakeTheme', darkMode ? 'dark' : 'light');
});
function applyTheme() {
  document.documentElement.setAttribute('data-theme', darkMode ? 'dark' : 'light');
  document.getElementById('theme-toggle').textContent = darkMode ? '🌙' : '☀️';
}

// ── Audio Engine ──────────────────────────────────────────
let audioCtx = null;
let musicOn  = localStorage.getItem('snakeMusic') !== 'off';
let musicNodes = null;

function getAC() {
  if (!audioCtx) audioCtx = new (window.AudioContext || window.webkitAudioContext)();
  return audioCtx;
}
function tone(freq, type, dur, vol = 0.12) {
  try {
    const ac = getAC(), o = ac.createOscillator(), g = ac.createGain();
    o.connect(g); g.connect(ac.destination);
    o.type = type; o.frequency.setValueAtTime(freq, ac.currentTime);
    g.gain.setValueAtTime(vol, ac.currentTime);
    g.gain.exponentialRampToValueAtTime(0.001, ac.currentTime + dur);
    o.start(ac.currentTime); o.stop(ac.currentTime + dur);
  } catch(e) {}
}
const SFX = {
  eat:    () => tone(520, 'square', .08),
  bonus:  () => { tone(800,'sine',.12); setTimeout(()=>tone(1050,'sine',.1),80); },
  bomb:   () => { tone(100,'sawtooth',.15,.2); setTimeout(()=>tone(60,'sawtooth',.3,.25),100); },
  freeze: () => tone(300, 'sine', .2),
  speed:  () => { tone(600,'sawtooth',.06); setTimeout(()=>tone(900,'sawtooth',.06),60); },
  portal: () => { tone(400,'sine',.08); setTimeout(()=>tone(700,'sine',.1),70); },
  level:  () => { [400,550,700].forEach((f,i)=>setTimeout(()=>tone(f,'sine',.15,.18),i*90)); },
  dead:   () => { tone(220,'sawtooth',.08); setTimeout(()=>tone(150,'sawtooth',.25,.2),80); },
  move:   () => tone(180, 'sine', .03, .04),
  life:   () => { tone(600,'sine',.1); setTimeout(()=>tone(800,'sine',.15),100); },
  timer:  () => tone(880, 'square', .06, .08),
};

// Background music (Web Audio chiptune loop)
function startMusic() {
  if (!musicOn) return;
  try {
    const ac = getAC();
    if (musicNodes) stopMusic();
    const notes = [261,293,329,349,392,440,493,523,493,440,392,349,329,293];
    let i = 0;
    const master = ac.createGain(); master.gain.setValueAtTime(0.06, ac.currentTime);
    master.connect(ac.destination);
    musicNodes = { master, interval: null };

    function playNote() {
      if (!musicOn) return;
      const o = ac.createOscillator(), g = ac.createGain();
      o.connect(g); g.connect(master);
      o.type = 'square';
      o.frequency.setValueAtTime(notes[i % notes.length], ac.currentTime);
      g.gain.setValueAtTime(0.5, ac.currentTime);
      g.gain.exponentialRampToValueAtTime(0.001, ac.currentTime + 0.18);
      o.start(ac.currentTime); o.stop(ac.currentTime + 0.2);
      i++;
    }
    playNote();
    musicNodes.interval = setInterval(playNote, 220);
  } catch(e) {}
}
function stopMusic() {
  if (musicNodes) {
    clearInterval(musicNodes.interval);
    try { musicNodes.master.disconnect(); } catch(e) {}
    musicNodes = null;
  }
}

const musicBtn = document.getElementById('music-toggle');
musicBtn.textContent = musicOn ? '🎵' : '🔇';
musicBtn.addEventListener('click', () => {
  musicOn = !musicOn;
  musicBtn.textContent = musicOn ? '🎵' : '🔇';
  localStorage.setItem('snakeMusic', musicOn ? 'on' : 'off');
  musicOn ? startMusic() : stopMusic();
});

// ── Skins ─────────────────────────────────────────────────
const SKINS = [
  { id:'classic', name:'Classic', head:'#10c85a', body:r=>`rgb(${r(10)},${r(200)},${r(80)})` },
  { id:'ocean',   name:'Ocean',   head:'#38bdf8', body:r=>`rgb(${r(10)},${r(130)},${r(220)})` },
  { id:'fire',    name:'Fire',    head:'#fb923c', body:r=>`rgb(${r(220)},${r(80)},${r(10)})` },
  { id:'candy',   name:'Candy',   head:'#f472b6', body:r=>`rgb(${r(220)},${r(60)},${r(160)})` },
  { id:'gold',    name:'Gold',    head:'#fbbf24', body:r=>`rgb(${r(220)},${r(160)},${r(10)})` },
  { id:'ghost',   name:'Ghost',   head:'#c4b5fd', body:r=>`rgb(${r(150)},${r(120)},${r(230)})` },
].map(s => ({ ...s, body: (ratio) => s.body(n => Math.round(n * ratio)) }));

const AI_SKIN  = { id:'ai', head:'#f87171', body:r => `rgb(${Math.round(220*r)},${Math.round(60*r)},${Math.round(60*r)})` };
const P2_SKIN  = { id:'p2', head:'#fb923c', body:r => `rgb(${Math.round(220*r)},${Math.round(120*r)},${Math.round(10*r)})` };

let selectedSkin = parseInt(localStorage.getItem('snakeSkin') || '0');

// ── Maps ──────────────────────────────────────────────────
function rect(x,y,w,h){ const a=[]; for(let c=x;c<x+w;c++) for(let r=y;r<y+h;r++) a.push({x:c,y:r}); return a; }
function scattered(spots){ return spots.flatMap(([x,y])=>rect(x,y,2,2)); }

const MAPS = [
  { id:'open',    name:'Open Field',  desc:'Classic wrap-around. No walls.',  obstacles:[], wrap:true  },
  { id:'cross',   name:'Cross Roads', desc:'Two walls cross the center.',       obstacles:[...rect(7,3,4,1),...rect(3,7,1,4),...rect(11,7,1,4),...rect(7,11,4,1)], wrap:true },
  { id:'maze',    name:'Maze',        desc:'Tight corridors. No wrap.',         obstacles:[...rect(3,3,1,6),...rect(3,3,6,1),...rect(14,3,1,6),...rect(9,3,6,1),...rect(3,14,6,1),...rect(9,14,6,1),...rect(3,9,1,6),...rect(14,9,1,6)], wrap:false },
  { id:'islands', name:'Islands',     desc:'Scattered blocks. Portals active.', obstacles:scattered([[2,2],[5,2],[10,2],[15,2],[2,8],[8,5],[14,5],[2,14],[5,14],[10,14],[15,14],[8,11],[13,9]]), wrap:true },
];

// ── Food & Bomb Types ─────────────────────────────────────
const FOOD_TYPES = [
  { id:'apple',  chance:.42, pts:1,  dur:0,    color:'#e24b4a', label:'',  effect:null,     emoji:'🍎' },
  { id:'bonus',  chance:.18, pts:3,  dur:0,    color:'#f0a500', label:'+3',effect:null,     emoji:'⭐' },
  { id:'freeze', chance:.10, pts:1,  dur:4000, color:'#7dd3fc', label:'❄', effect:'freeze', emoji:'❄️' },
  { id:'speed',  chance:.10, pts:2,  dur:3000, color:'#fb923c', label:'⚡',effect:'speed',  emoji:'⚡' },
  { id:'life',   chance:.08, pts:0,  dur:0,    color:'#f472b6', label:'♥', effect:'life',   emoji:'♥' },
  { id:'bomb',   chance:.12, pts:-2, dur:5000, color:'#1e293b', label:'💣',effect:'bomb',   emoji:'💣' },
];

// ── Portals ───────────────────────────────────────────────
// Two pairs of portal tiles on the Islands map
const PORTAL_PAIRS = [
  [{ x:0, y:5 }, { x:17, y:12 }],
  [{ x:5, y:0 }, { x:12, y:17 }],
];
let portalAnim = 0;

// ── Particles ─────────────────────────────────────────────
let particles = [];
function spawnParticles(x, y, color, count = 10) {
  for (let i = 0; i < count; i++) {
    const angle = (Math.PI * 2 * i) / count + Math.random() * 0.5;
    const speed = 1.5 + Math.random() * 2;
    particles.push({
      x: x * CELL + CELL / 2,
      y: y * CELL + CELL / 2,
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed,
      alpha: 1,
      color,
      r: 2 + Math.random() * 3,
      life: 0,
    });
  }
}
function updateParticles() {
  particles = particles.filter(p => p.alpha > 0.02);
  particles.forEach(p => {
    p.x += p.vx; p.y += p.vy;
    p.vy += 0.1;
    p.alpha -= 0.035;
    p.life++;
  });
}
function drawParticles() {
  particles.forEach(p => {
    ctx.save();
    ctx.globalAlpha = p.alpha;
    ctx.fillStyle = p.color;
    ctx.beginPath(); ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
  });
}

// ── Leaderboard ───────────────────────────────────────────
function getLB()      { return JSON.parse(localStorage.getItem('snakeLB') || '[]'); }
function saveLB(lb)   { localStorage.setItem('snakeLB', JSON.stringify(lb)); }
function addScore(name, score, mode) {
  const lb = getLB();
  lb.push({ name, score, mode, date: new Date().toLocaleDateString() });
  lb.sort((a,b) => b.score - a.score);
  saveLB(lb.slice(0, 30));
}
let lbFilter = 'all';
function filterLB(mode, el) {
  lbFilter = mode;
  document.querySelectorAll('.lb-tab').forEach(t => t.classList.remove('active'));
  el.classList.add('active');
  renderLeaderboard();
}
function renderLeaderboard() {
  const list = document.getElementById('leaderboard-list');
  let lb = getLB();
  if (lbFilter !== 'all') lb = lb.filter(e => e.mode === lbFilter);
  if (!lb.length) { list.innerHTML = '<div class="lb-empty">No scores yet!</div>'; return; }
  const medals = ['gold','silver','bronze'];
  list.innerHTML = lb.map((e,i) => `
    <div class="lb-row">
      <span class="lb-rank ${medals[i]||''}">${i+1}</span>
      <span class="lb-name">${e.name}</span>
      <span class="lb-score">${e.score}</span>
      <span class="lb-badge">${e.mode}</span>
    </div>`).join('');
}
function clearLeaderboard() {
  if (confirm('Clear all scores?')) { localStorage.removeItem('snakeLB'); renderLeaderboard(); }
}

// ── Game State ────────────────────────────────────────────
let gameMode    = 'solo';
let selectedMap = 0;
let playerNames = ['Player 1', 'Player 2'];

let players  = [];
let foods    = [];
let bombs    = [];
let effects  = [];
let loop     = null;
let running  = false;
let level    = 1;
let tick     = 0;

// Time Attack
const TIME_LIMIT = 60;
let timeLeft = TIME_LIMIT;
let timerInterval = null;

const BASE_SPEED = 155, SPD_PER_LEVEL = 10, PTS_PER_LEVEL = 5;
let manualSpeed = BASE_SPEED;

// ── DOM ───────────────────────────────────────────────────
const overlay      = document.getElementById('overlay');
const overlayTitle = document.getElementById('overlay-title');
const overlaySub   = document.getElementById('overlay-sub');
const levelBanner  = document.getElementById('level-banner');
const hud          = document.getElementById('hud');
const hint         = document.getElementById('hint');

// ── Navigation ────────────────────────────────────────────
function goTo(id) {
  document.querySelectorAll('.screen').forEach(s => s.classList.remove('active'));
  document.getElementById(id).classList.add('active');
  if (id === 'screen-leaderboard') renderLeaderboard();
  if (id === 'screen-skins')       renderSkins();
  if (id === 'screen-map')         renderMaps();
  if (id === 'screen-menu')        { stopMusic(); stopTimer(); }
}
function selectMode(mode) {
  gameMode = mode;
  goTo('screen-map');
}
function startGameFromName() {
  const inputs = document.querySelectorAll('.name-field input');
  playerNames[0] = inputs[0]?.value.trim() || 'Player 1';
  if (gameMode === 'duo') playerNames[1] = inputs[1]?.value.trim() || 'Player 2';
  goTo('screen-game');
  startGame();
}

// ── Render Maps ───────────────────────────────────────────
function renderMaps() {
  const grid = document.getElementById('map-grid');
  grid.innerHTML = '';
  MAPS.forEach((map, i) => {
    const card = document.createElement('div');
    card.className = 'map-card' + (selectedMap === i ? ' selected' : '');
    card.innerHTML = `<div class="map-name">${map.name}</div><div class="map-desc">${map.desc}</div>`;
    card.addEventListener('click', () => {
      selectedMap = i;
      document.querySelectorAll('.map-card').forEach(c => c.classList.remove('selected'));
      card.classList.add('selected');
      setTimeout(() => { buildNameScreen(); goTo('screen-name'); }, 180);
    });
    grid.appendChild(card);
  });
}

function buildNameScreen() {
  document.getElementById('name-title').textContent =
    gameMode === 'duo' ? 'Enter Player Names' : 'Enter Your Name';
  const container = document.getElementById('name-inputs');
  container.innerHTML = '';
  const count = gameMode === 'duo' ? 2 : 1;
  for (let i = 0; i < count; i++) {
    const div = document.createElement('div'); div.className = 'name-field';
    div.innerHTML = `<label>${count > 1 ? `Player ${i+1}` : 'Your Name'}</label>
      <input maxlength="16" placeholder="${count>1?`Player ${i+1}`:'Your name'}" value="${playerNames[i]||''}"/>`;
    container.appendChild(div);
  }
}

// ── Render Skins ──────────────────────────────────────────
function renderSkins() {
  const grid = document.getElementById('skin-grid');
  grid.innerHTML = '';
  SKINS.forEach((skin, i) => {
    const card = document.createElement('div');
    card.className = 'skin-card' + (selectedSkin === i ? ' selected' : '');
    const c = document.createElement('canvas'); c.width = 80; c.height = 32; c.className = 'skin-preview';
    const cx = c.getContext('2d');
    for (let s = 0; s < 5; s++) {
      const r = 1 - (s/5)*0.5;
      cx.fillStyle = skin.body(r);
      cx.beginPath(); cx.roundRect(s*14+2,8,12,12,3); cx.fill();
    }
    cx.fillStyle = skin.head;
    cx.beginPath(); cx.roundRect(2,8,12,12,3); cx.fill();
    card.appendChild(c);
    const nm = document.createElement('div'); nm.className = 'skin-name'; nm.textContent = skin.name;
    card.appendChild(nm);
    card.addEventListener('click', () => {
      selectedSkin = i;
      localStorage.setItem('snakeSkin', i);
      document.querySelectorAll('.skin-card').forEach(c2 => c2.classList.remove('selected'));
      card.classList.add('selected');
    });
    grid.appendChild(card);
  });
}

// ── Init Players ──────────────────────────────────────────
function initPlayers() {
  const skin = SKINS[selectedSkin] || SKINS[0];
  players = []; effects = []; particles = [];

  players.push({
    snake: [{x:4,y:9},{x:3,y:9},{x:2,y:9}],
    dir:{x:1,y:0}, nextDir:{x:1,y:0},
    score:0, lives:3, alive:true,
    skin, name: playerNames[0], isAI: false,
  });
  effects.push({ freeze:false, speed:false, timer:null });

  if (gameMode === 'duo') {
    players.push({
      snake: [{x:13,y:9},{x:14,y:9},{x:15,y:9}],
      dir:{x:-1,y:0}, nextDir:{x:-1,y:0},
      score:0, lives:3, alive:true,
      skin: P2_SKIN, name: playerNames[1], isAI: false,
    });
    effects.push({ freeze:false, speed:false, timer:null });
  }

  if (gameMode === 'ai') {
    players.push({
      snake: [{x:13,y:9},{x:14,y:9},{x:15,y:9}],
      dir:{x:-1,y:0}, nextDir:{x:-1,y:0},
      score:0, lives:3, alive:true,
      skin: AI_SKIN, name: '🤖 AI', isAI: true,
    });
    effects.push({ freeze:false, speed:false, timer:null });
  }

  level = 1; tick = 0;
  foods = []; bombs = [];
  spawnFood(); spawnFood();
  spawnBomb();
}

// ── Start / End ───────────────────────────────────────────
function startGame() {
  if (loop) clearInterval(loop);
  stopTimer();
  initPlayers();
  running = true;
  overlay.classList.add('hidden');
  buildHUD();
  updateHUD();
  setHint();

  if (gameMode === 'time') startTimer();
  startMusic();

  draw();
  loop = setInterval(step, currentSpeed());
}

function currentSpeed() {
  return Math.max(BASE_SPEED - (level - 1) * SPD_PER_LEVEL, 55);
}
function restartLoop() { clearInterval(loop); loop = setInterval(step, currentSpeed()); }

function setHint() {
  const hints = {
    solo: 'Arrow keys · ❄Freeze · ⚡Speed · ♥Life · ⭐+3pts · 💣AVOID BOMBS',
    duo:  'P1: Arrows · P2: WASD · Avoid 💣 bombs!',
    ai:   'Arrow keys · Beat the AI · 💣 Bombs hurt everyone!',
    time: 'Arrow keys · 60 seconds · Score as much as possible!',
  };
  hint.textContent = hints[gameMode] || '';
}

// ── Timer (Time Attack) ───────────────────────────────────
function startTimer() {
  timeLeft = TIME_LIMIT;
  updateTimerHUD();
  timerInterval = setInterval(() => {
    timeLeft--;
    updateTimerHUD();
    if (timeLeft <= 5) SFX.timer();
    if (timeLeft <= 0) endGame();
  }, 1000);
}
function stopTimer() {
  if (timerInterval) clearInterval(timerInterval);
  timerInterval = null;
}
function updateTimerHUD() {
  const el = document.getElementById('hud-timer');
  const bar = document.getElementById('hud-timer-bar');
  if (el) el.textContent = timeLeft;
  if (bar) {
    const pct = (timeLeft / TIME_LIMIT) * 100;
    bar.style.width = pct + '%';
    bar.style.background = timeLeft <= 10 ? '#f87171' : timeLeft <= 20 ? '#f0a500' : 'var(--g1)';
  }
}

// ── HUD ───────────────────────────────────────────────────
function buildHUD() {
  hud.innerHTML = '';
  players.forEach((p, i) => {
    const col = i === 0 ? 'green' : 'red';
    hud.innerHTML += `
      <div class="hud-card">
        <span class="hud-label">${p.name}</span>
        <span class="hud-val ${col}" id="hud-score-${i}">0</span>
      </div>
      <div class="hud-card">
        <span class="hud-label">Lives</span>
        <div class="hearts" id="hud-lives-${i}"></div>
      </div>`;
  });
  hud.innerHTML += `<div class="hud-card"><span class="hud-label">Level</span><span class="hud-val gold" id="hud-level">1</span></div>`;
  if (gameMode === 'time') {
    hud.innerHTML += `
      <div class="hud-card" style="width:100%;align-items:flex-start;">
        <span class="hud-label">Time · <span id="hud-timer" style="color:var(--g1)">${TIME_LIMIT}</span>s</span>
        <div class="timer-bar-wrap"><div class="timer-bar" id="hud-timer-bar" style="width:100%"></div></div>
      </div>`;
  }
}
function updateHUD() {
  players.forEach((p, i) => {
    const se = document.getElementById(`hud-score-${i}`);
    const le = document.getElementById(`hud-lives-${i}`);
    if (se) se.textContent = p.score;
    if (le) le.innerHTML = '♥'.repeat(p.lives) + `<span style="color:var(--muted2)">♥</span>`.repeat(Math.max(0, 3 - p.lives));
  });
  const lv = document.getElementById('hud-level');
  if (lv) lv.textContent = level;
}

// ── Food / Bomb Spawning ──────────────────────────────────
function pickFoodType() {
  const r = Math.random(); let cum = 0;
  for (const f of FOOD_TYPES) { cum += f.chance; if (r < cum) return f; }
  return FOOD_TYPES[0];
}
function occupiedCells() {
  return [...players.flatMap(p => p.snake), ...MAPS[selectedMap].obstacles, ...foods, ...bombs,
          ...PORTAL_PAIRS.flatMap(pair => pair)];
}
function randomFreeCell() {
  const occ = occupiedCells();
  let pos, tries = 0;
  do { pos = { x: Math.floor(Math.random()*COLS), y: Math.floor(Math.random()*ROWS) }; tries++; }
  while (occ.some(o => o.x===pos.x && o.y===pos.y) && tries < 300);
  return pos;
}
function spawnFood() { foods.push({ ...randomFreeCell(), ...pickFoodType() }); }
function spawnBomb() {
  const pos = randomFreeCell();
  bombs.push({ ...pos, id:'bomb', color:'#334155', label:'💣', timer: null,
    expires: Date.now() + 6000 + Math.random() * 4000 });
}

// ── Portal check ──────────────────────────────────────────
function checkPortal(head) {
  if (selectedMap !== 3) return null; // only Islands map
  for (const pair of PORTAL_PAIRS) {
    if (head.x === pair[0].x && head.y === pair[0].y) return { ...pair[1] };
    if (head.x === pair[1].x && head.y === pair[1].y) return { ...pair[0] };
  }
  return null;
}

// ── AI Brain ──────────────────────────────────────────────
function aiMove(pi) {
  const p = players[pi];
  if (!p.alive) return;
  const map = MAPS[selectedMap];

  // Find nearest safe food (avoid bombs)
  const target = foods.filter(f => f.id !== 'bomb').sort((a,b) => {
    const da = Math.abs(a.x-p.snake[0].x)+Math.abs(a.y-p.snake[0].y);
    const db = Math.abs(b.x-p.snake[0].x)+Math.abs(b.y-p.snake[0].y);
    return da-db;
  })[0];

  if (!target) return;

  const head = p.snake[0];
  const dirs = [
    {x:0,y:-1},{x:0,y:1},{x:-1,y:0},{x:1,y:0}
  ].filter(d => !(d.x===-p.dir.x && d.y===-p.dir.y)); // no reverse

  // Score each direction: prefer moving toward target, penalize danger
  const scored = dirs.map(d => {
    let nx = head.x + d.x, ny = head.y + d.y;
    if (map.wrap) { nx=(nx+COLS)%COLS; ny=(ny+ROWS)%ROWS; }
    let score = 0;
    // Penalize walls
    if (!map.wrap && (nx<0||nx>=COLS||ny<0||ny>=ROWS)) return {d, score:-999};
    // Penalize obstacles
    if (map.obstacles.some(o=>o.x===nx&&o.y===ny)) return {d,score:-999};
    // Penalize self
    if (p.snake.some(s=>s.x===nx&&s.y===ny)) return {d,score:-800};
    // Penalize bombs
    if (bombs.some(b=>b.x===nx&&b.y===ny)) score-=50;
    // Reward moving toward target
    const dist = Math.abs(nx-target.x)+Math.abs(ny-target.y);
    score -= dist;
    // Small random noise to avoid loops
    score += (Math.random()-0.5)*3;
    return {d, score};
  });

  scored.sort((a,b)=>b.score-a.score);
  if (scored.length > 0 && scored[0].score > -800) {
    p.nextDir = scored[0].d;
  }
}

// ── Game Step ─────────────────────────────────────────────
function step() {
  tick++;
  portalAnim = (portalAnim + 1) % 60;

  // Expire old bombs
  const now = Date.now();
  bombs = bombs.filter(b => now < b.expires);
  if (Math.random() < 0.008) spawnBomb(); // occasionally spawn new bomb

  players.forEach((p, pi) => {
    if (!p.alive) return;
    if (p.isAI) aiMove(pi);

    p.dir = { ...p.nextDir };
    const eff = effects[pi];
    if (eff.freeze && tick % 2 === 0) return;

    const map = MAPS[selectedMap];
    let head = { x: p.snake[0].x + p.dir.x, y: p.snake[0].y + p.dir.y };

    // Portal
    const portal = checkPortal(head);
    if (portal) { head = portal; SFX.portal(); spawnParticles(head.x, head.y, '#a78bfa', 8); }

    // Wrap or wall
    if (map.wrap) { head.x=(head.x+COLS)%COLS; head.y=(head.y+ROWS)%ROWS; }
    else if (head.x<0||head.x>=COLS||head.y<0||head.y>=ROWS) { killPlayer(pi); return; }

    // Obstacle
    if (map.obstacles.some(o=>o.x===head.x&&o.y===head.y)) { killPlayer(pi); return; }

    // Self
    if (p.snake.some(s=>s.x===head.x&&s.y===head.y)) { killPlayer(pi); return; }

    // Other player collision
    if (gameMode !== 'solo') {
      const others = players.filter((_,j)=>j!==pi);
      if (others.some(op=>op.alive&&op.snake.some(s=>s.x===head.x&&s.y===head.y))) { killPlayer(pi); return; }
    }

    p.snake.unshift(head);

    // Eat bomb?
    const bi = bombs.findIndex(b=>b.x===head.x&&b.y===head.y);
    if (bi !== -1) {
      bombs.splice(bi, 1);
      p.score = Math.max(0, p.score - 2);
      SFX.bomb();
      spawnParticles(head.x, head.y, '#475569', 14);
      showBanner('💣 BOOM! -2pts');
      updateHUD();
      p.snake.pop();
      return;
    }

    // Eat food?
    const fi = foods.findIndex(f=>f.x===head.x&&f.y===head.y);
    if (fi !== -1) {
      const food = foods[fi];
      foods.splice(fi, 1);
      spawnFood();
      p.score = Math.max(0, p.score + food.pts);
      spawnParticles(head.x, head.y, food.color, food.id==='bonus'?16:10);
      applyEffect(food, pi);

      const totalScore = gameMode==='duo'||gameMode==='ai'
        ? players.reduce((s,p2)=>s+p2.score,0)
        : p.score;
      const newLevel = Math.floor(totalScore / PTS_PER_LEVEL) + 1;
      if (newLevel > level) {
        level = newLevel;
        SFX.level();
        showBanner(`⬆ Level ${level}!`);
        restartLoop();
      }
      updateHUD();
    } else {
      p.snake.pop();
    }
  });

  updateParticles();

  const alive = players.filter(p=>p.alive);
  if (alive.length === 0) { endGame(); return; }
  if (gameMode==='solo'&&!players[0].alive) { endGame(); return; }
  if ((gameMode==='duo'||gameMode==='ai')&&alive.length===1&&players.some(p=>!p.alive)) { endGame(); return; }

  draw();
}

function killPlayer(pi) {
  const p = players[pi];
  p.lives--;
  SFX.dead();
  spawnParticles(p.snake[0].x, p.snake[0].y, p.skin.head, 18);
  updateHUD();
  if (p.lives <= 0) {
    p.alive = false;
  } else {
    const sx = pi===0?4:13, sdx = pi===0?1:-1;
    p.snake = [{x:sx,y:9},{x:sx-sdx,y:9},{x:sx-sdx*2,y:9}];
    p.dir = {x:sdx,y:0}; p.nextDir = {x:sdx,y:0};
    showBanner(`${p.name} respawns!`);
  }
}

function applyEffect(food, pi) {
  const eff = effects[pi];
  switch(food.effect) {
    case 'freeze':
      SFX.freeze(); eff.freeze=true;
      if(eff.timer) clearTimeout(eff.timer);
      eff.timer=setTimeout(()=>{eff.freeze=false;},food.dur);
      break;
    case 'speed':
      SFX.speed(); eff.speed=true;
      if(eff.timer) clearTimeout(eff.timer);
      clearInterval(loop); loop=setInterval(step,Math.max(currentSpeed()-40,40));
      eff.timer=setTimeout(()=>{eff.speed=false;restartLoop();},food.dur);
      break;
    case 'life':
      SFX.life(); players[pi].lives=Math.min(players[pi].lives+1,5);
      break;
    default:
      food.id==='bonus'?SFX.bonus():SFX.eat();
  }
}

function endGame() {
  clearInterval(loop); stopTimer(); stopMusic();
  running = false;

  players.forEach(p => { if(p.score>0&&!p.isAI) addScore(p.name,p.score,{solo:'1P',duo:'2P',ai:'AI',time:'Time'}[gameMode]||'1P'); });

  let title = 'GAME OVER', sub = '';
  if (gameMode==='time') {
    title='TIME UP!';
    const best=parseInt(localStorage.getItem('snakeBest')||'0');
    const s=players[0].score;
    if(s>best)localStorage.setItem('snakeBest',s);
    sub=`Score: ${s} · Best: ${Math.max(s,best)}`;
  } else if (gameMode==='duo') {
    const [p1,p2]=players;
    sub=p1.score>p2.score?`${p1.name} wins! ${p1.score} vs ${p2.score}`
       :p2.score>p1.score?`${p2.name} wins! ${p2.score} vs ${p1.score}`
       :`Draw! Both scored ${p1.score}`;
  } else if (gameMode==='ai') {
    const [p1,ai]=players;
    sub=p1.score>ai.score?`You win! ${p1.score} vs ${ai.score} 🎉`
       :ai.score>p1.score?`AI wins! ${ai.score} vs ${p1.score} 🤖`
       :`Draw! ${p1.score} each`;
  } else {
    const best=parseInt(localStorage.getItem('snakeBest')||'0');
    const s=players[0].score;
    if(s>best)localStorage.setItem('snakeBest',s);
    sub=`Score: ${s} · Best: ${Math.max(s,best)} · Level: ${level}`;
  }

  overlayTitle.textContent = title;
  overlaySub.textContent   = sub;
  overlay.classList.remove('hidden');
}

// ── Drawing ───────────────────────────────────────────────
function getCSS(v) { return getComputedStyle(document.documentElement).getPropertyValue(v).trim(); }

function draw() {
  ctx.fillStyle = getCSS('--canvas-bg') || '#111520';
  ctx.fillRect(0,0,canvas.width,canvas.height);

  // Grid
  ctx.strokeStyle = getCSS('--grid-line') || 'rgba(255,255,255,0.03)';
  ctx.lineWidth = 0.5;
  for(let c=1;c<COLS;c++){ctx.beginPath();ctx.moveTo(c*CELL,0);ctx.lineTo(c*CELL,canvas.height);ctx.stroke();}
  for(let r=1;r<ROWS;r++){ctx.beginPath();ctx.moveTo(0,r*CELL);ctx.lineTo(canvas.width,r*CELL);ctx.stroke();}

  // Portals (only Islands map)
  if (selectedMap===3) {
    const pulse = 0.5+0.5*Math.sin(portalAnim*0.2);
    PORTAL_PAIRS.forEach((pair,pi)=>{
      const col = pi===0 ? '#a78bfa' : '#38bdf8';
      pair.forEach(p=>{
        ctx.save();
        ctx.globalAlpha = 0.3+pulse*0.4;
        ctx.fillStyle=col;
        ctx.beginPath();ctx.arc(p.x*CELL+CELL/2,p.y*CELL+CELL/2,CELL*0.42,0,Math.PI*2);ctx.fill();
        ctx.globalAlpha=1;
        ctx.strokeStyle=col;ctx.lineWidth=2;
        ctx.beginPath();ctx.arc(p.x*CELL+CELL/2,p.y*CELL+CELL/2,CELL*0.42,0,Math.PI*2);ctx.stroke();
        ctx.restore();
        ctx.fillStyle='#fff';ctx.font=`${Math.round(CELL*0.5)}px sans-serif`;
        ctx.textAlign='center';ctx.textBaseline='middle';
        ctx.fillText('🌀',p.x*CELL+CELL/2,p.y*CELL+CELL/2);
      });
    });
  }

  // Obstacles
  const obsCol = getCSS('--obstacle')||'#1e2436';
  const obsStr = getCSS('--obstacle-border')||'#2a3050';
  MAPS[selectedMap].obstacles.forEach(o=>{
    ctx.fillStyle=obsCol;
    ctx.beginPath();ctx.roundRect(o.x*CELL+1,o.y*CELL+1,CELL-2,CELL-2,3);ctx.fill();
    ctx.strokeStyle=obsStr;ctx.lineWidth=0.5;ctx.stroke();
  });

  // Bombs
  bombs.forEach(b=>{
    const timeRatio=(b.expires-Date.now())/(6000+4000);
    ctx.fillStyle=timeRatio<0.3?'#7f1d1d':'#334155';
    ctx.beginPath();ctx.roundRect(b.x*CELL+2,b.y*CELL+2,CELL-4,CELL-4,5);ctx.fill();
    ctx.fillStyle='#fff';ctx.font=`${Math.round(CELL*0.6)}px sans-serif`;
    ctx.textAlign='center';ctx.textBaseline='middle';
    ctx.fillText('💣',b.x*CELL+CELL/2,b.y*CELL+CELL/2);
    // flash when about to expire
    if(timeRatio<0.25&&Math.floor(Date.now()/200)%2===0){
      ctx.globalAlpha=0.4;ctx.fillStyle='#ef4444';
      ctx.beginPath();ctx.roundRect(b.x*CELL,b.y*CELL,CELL,CELL,5);ctx.fill();
      ctx.globalAlpha=1;
    }
  });

  // Food
  foods.forEach(food=>{
    const fc=food.x*CELL+CELL/2, fy=food.y*CELL+CELL/2, fr=CELL*0.28;
    ctx.fillStyle=food.color;
    if(food.id==='bonus'){
      ctx.shadowColor=food.color;ctx.shadowBlur=8;
      drawStar(fc,fy,5,fr,fr*0.5);ctx.shadowBlur=0;
      ctx.fillStyle='#fff';ctx.font=`bold ${Math.round(CELL*0.3)}px sans-serif`;
      ctx.textAlign='center';ctx.textBaseline='middle';
      ctx.fillText('+3',fc,fy+CELL*0.82);
    } else if(['freeze','speed','life'].includes(food.id)){
      ctx.beginPath();ctx.roundRect(food.x*CELL+3,food.y*CELL+3,CELL-6,CELL-6,4);ctx.fill();
      ctx.font=`${Math.round(CELL*0.52)}px sans-serif`;
      ctx.textAlign='center';ctx.textBaseline='middle';ctx.fillStyle='#fff';
      ctx.fillText(food.label,fc,fy);
    } else {
      ctx.beginPath();ctx.arc(fc,fy,fr,0,Math.PI*2);ctx.fill();
      ctx.strokeStyle='#3B6D11';ctx.lineWidth=2;ctx.lineCap='round';
      ctx.beginPath();ctx.moveTo(fc+1,fy-fr);ctx.lineTo(fc+3,fy-fr-4);ctx.stroke();
    }
  });

  // Snakes
  players.forEach((p,pi)=>{
    if(!p.alive)return;
    const eff=effects[pi];
    p.snake.forEach((seg,i)=>{
      const ratio=1-(i/p.snake.length)*0.5;
      ctx.fillStyle=eff.freeze?`rgba(125,211,252,${0.5+ratio*0.4})`:p.skin.body(ratio);
      if(eff.speed){ctx.shadowColor=p.skin.head;ctx.shadowBlur=6;}
      const pad=2;
      ctx.beginPath();ctx.roundRect(seg.x*CELL+pad,seg.y*CELL+pad,CELL-pad*2,CELL-pad*2,4);ctx.fill();
      ctx.shadowBlur=0;
      if(i===0){
        ctx.fillStyle='#fff';
        const ex=seg.x*CELL,ey=seg.y*CELL;
        let e1,e2;
        if(p.dir.x===1)      {e1={x:8,y:3};e2={x:8,y:12};}
        else if(p.dir.x===-1){e1={x:4,y:3};e2={x:4,y:12};}
        else if(p.dir.y===1) {e1={x:3,y:8};e2={x:12,y:8};}
        else                 {e1={x:3,y:4};e2={x:12,y:4};}
        ctx.beginPath();ctx.arc(ex+e1.x,ey+e1.y,2.2,0,Math.PI*2);ctx.fill();
        ctx.beginPath();ctx.arc(ex+e2.x,ey+e2.y,2.2,0,Math.PI*2);ctx.fill();
      }
    });
  });

  drawParticles();
}

function drawStar(cx,cy,spikes,outerR,innerR){
  let rot=(Math.PI/2)*3; const s=Math.PI/spikes;
  ctx.beginPath();ctx.moveTo(cx,cy-outerR);
  for(let i=0;i<spikes;i++){
    ctx.lineTo(cx+Math.cos(rot)*outerR,cy+Math.sin(rot)*outerR);rot+=s;
    ctx.lineTo(cx+Math.cos(rot)*innerR,cy+Math.sin(rot)*innerR);rot+=s;
  }
  ctx.lineTo(cx,cy-outerR);ctx.closePath();ctx.fill();
}

function showBanner(text){
  levelBanner.textContent=text;
  levelBanner.classList.add('show');
  setTimeout(()=>levelBanner.classList.remove('show'),1400);
}

// ── Input ─────────────────────────────────────────────────
const DIRS = {
  ArrowUp:    {pi:0,x:0,y:-1,oy:'y',ov:1},
  ArrowDown:  {pi:0,x:0,y:1, oy:'y',ov:-1},
  ArrowLeft:  {pi:0,x:-1,y:0,oy:'x',ov:1},
  ArrowRight: {pi:0,x:1,y:0, oy:'x',ov:-1},
  w:{pi:1,x:0,y:-1,oy:'y',ov:1},
  s:{pi:1,x:0,y:1, oy:'y',ov:-1},
  a:{pi:1,x:-1,y:0,oy:'x',ov:1},
  d:{pi:1,x:1,y:0, oy:'x',ov:-1},
};

function tryMove(key) {
  const m = DIRS[key]; if(!m) return false;
  if(gameMode==='solo'&&m.pi!==0) return false;
  if(gameMode==='time'&&m.pi!==0) return false;
  if(gameMode==='ai'&&m.pi!==0) return false;
  const p=players[m.pi]; if(!p||!p.alive||p.isAI) return false;
  if(m.oy==='y'&&p.dir.y===m.ov) return false;
  if(m.oy==='x'&&p.dir.x===m.ov) return false;
  p.nextDir={x:m.x,y:m.y}; return true;
}

document.addEventListener('keydown',e=>{
  if(e.code==='Space'){e.preventDefault();if(!running)startGame();return;}
  if(!running)return;
  if(tryMove(e.key))SFX.move();
  if(['ArrowUp','ArrowDown','ArrowLeft','ArrowRight'].includes(e.key))e.preventDefault();
});

// Mobile D-pad
['up','down','left','right'].forEach(dir=>{
  const keyMap={up:'ArrowUp',down:'ArrowDown',left:'ArrowLeft',right:'ArrowRight'};
  document.getElementById('btn-'+dir).addEventListener('click',()=>{
    if(running&&tryMove(keyMap[dir]))SFX.move();
  });
});

// Touch swipe
let tx,ty;
canvas.addEventListener('touchstart',e=>{tx=e.touches[0].clientX;ty=e.touches[0].clientY;e.preventDefault();},{passive:false});
canvas.addEventListener('touchend',e=>{
  if(!running)return;
  const dx=e.changedTouches[0].clientX-tx, dy=e.changedTouches[0].clientY-ty;
  let key=null;
  if(Math.abs(dx)>Math.abs(dy))key=dx>20?'ArrowRight':dx<-20?'ArrowLeft':null;
  else key=dy>20?'ArrowDown':dy<-20?'ArrowUp':null;
  if(key&&tryMove(key))SFX.move();
  e.preventDefault();
},{passive:false});

// ── Canvas resize for mobile ───────────────────────────────
function resizeCanvas(){
  const wrap=document.getElementById('canvas-wrap');
  const size=Math.min(360,window.innerWidth-32);
  wrap.style.width=size+'px'; wrap.style.height=size+'px';
  canvas.style.width=size+'px'; canvas.style.height=size+'px';
  CELL=size/COLS;
}
window.addEventListener('resize',resizeCanvas);
resizeCanvas();

// ── Boot ──────────────────────────────────────────────────
renderMaps();
renderSkins();
let controlMethod = 'dpad'; // Varsayılan seçim

function setCtrl(type) {
  controlMethod = type;
  // Görsel olarak hangi butonun seçili olduğunu belli et
  document.getElementById('ctrl-dpad').classList.toggle('active', type === 'dpad');
  document.getElementById('ctrl-swipe').classList.toggle('active', type === 'swipe');
}
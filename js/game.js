// game.js - vong lap game, input, va cham, HUD
(function () {
  const canvas = document.getElementById('game');
  const ctx = canvas.getContext('2d');
  const WORLD_W = window.ArenaBackground.W; // world width
  const WORLD_H = window.ArenaBackground.H;
  const GROUND_Y = window.ArenaBackground.GROUND_Y;
  const VIEW_W = window.ArenaBackground.VIEW_W || 960;
  const VIEW_H = window.ArenaBackground.VIEW_H || 540;
  const SIDE_PAD = window.ArenaBackground.SIDE_PAD || 0;
  const W = VIEW_W; // HUD/screen width
  const H = VIEW_H; // HUD/screen height

  // --- Input ---
  const keys = {};
  const justPressed = {};

  const DEFAULT_P1_BINDINGS = {
    p1_up: 'KeyW', p1_left: 'KeyA', p1_down: 'KeyS', p1_right: 'KeyD',
    p1_light: 'KeyJ', p1_charge: 'KeyK', p1_dash: 'KeyL',
    p1_shot: 'KeyU', p1_heavy: 'KeyI', p1_combo: 'KeyO'
  };
  let p1Bindings = loadBindings();

  function buildP1Map(bindings) {
    return {
      [bindings.p1_up]: 'up',
      [bindings.p1_left]: 'left',
      [bindings.p1_down]: 'down',
      [bindings.p1_right]: 'right',
      [bindings.p1_light]: 'light',
      [bindings.p1_charge]: 'charge',
      [bindings.p1_dash]: 'dash',
      [bindings.p1_shot]: 'shot',
      [bindings.p1_heavy]: 'heavy_skill',
      [bindings.p1_combo]: 'combo'
    };
  }
  let P1_MAP = buildP1Map(p1Bindings);

  // P2 map (fixed for 2-player mode)
  const P2_MAP = {
    ArrowUp: 'up', ArrowLeft: 'left', ArrowDown: 'down', ArrowRight: 'right',
    Numpad1: 'light', Numpad2: 'charge', Numpad3: 'dash',
    Numpad4: 'shot', Numpad5: 'heavy_skill', Numpad6: 'combo',
    Digit1: 'light', Digit2: 'charge', Digit3: 'dash',
    Digit4: 'shot', Digit5: 'heavy_skill', Digit6: 'combo'
  };

  function loadBindings() {
    try {
      const raw = localStorage.getItem('arena_p1_bindings');
      if (!raw) return { ...DEFAULT_P1_BINDINGS };
      const parsed = JSON.parse(raw);
      return { ...DEFAULT_P1_BINDINGS, ...parsed };
    } catch (e) { return { ...DEFAULT_P1_BINDINGS }; }
  }
  function saveBindings() {
    try { localStorage.setItem('arena_p1_bindings', JSON.stringify(p1Bindings)); } catch(e) {}
  }
  function resetBindings() {
    p1Bindings = { ...DEFAULT_P1_BINDINGS };
    P1_MAP = buildP1Map(p1Bindings);
    saveBindings();
    syncBindingInputs();
  }
  function syncBindingInputs() {
    document.querySelectorAll('.keybind-input').forEach(inp => {
      const k = inp.dataset.bind;
      if (k && p1Bindings[k]) inp.value = keyLabel(p1Bindings[k]);
    });
  }
  function keyLabel(code) {
    return String(code).replace('Key','').replace('Digit','').replace('Arrow','Arrow ').replace('Numpad','Num ');
  }

  function isAttackAction(action) {
    return ['light', 'heavy', 'kick', 'skill1', 'skill2', 'skill3'].indexOf(action) !== -1;
  }

  window.addEventListener('keydown', function (e) {
    if (e.code === 'Escape') {
      e.preventDefault();
      if (!game.inLobby && !game.escapePaused) openEscapeScreen();
      return;
    }
    if (e.repeat) return;
    keys[e.code] = true;
    justPressed[e.code] = true;
    // prevent page scrolling for game keys
    if (P1_MAP[e.code] || P2_MAP[e.code]) e.preventDefault();
  });
  window.addEventListener('keyup', function (e) {
    keys[e.code] = false;
  });

  function readInput(map) {
    const out = { up: false, down: false, left: false, right: false,
      light: false, charge: false, dash: false, shot: false, heavy_skill: false, combo: false };
    for (const code in map) {
      if (keys[code]) out[map[code]] = true;
    }
    return out;
  }

  function emptyInput() {
    return { up: false, down: false, left: false, right: false,
      light: false, charge: false, dash: false, shot: false, heavy_skill: false, combo: false };
  }

  function consumeJustPressed(map, action) {
    for (const code in map) {
      if (map[code] === action && justPressed[code]) {
        justPressed[code] = false;
        return true;
      }
    }
    return false;
  }

  // --- Config (menu settings) ---
  const config = {
    botDifficulty: 'normal', // easy | normal | hard | hell
    infiniteHp: false,
    infiniteTime: false,
    bg: 'forest',
    volume: 0.7,
    sfx: true
  };

  // --- Game state ---
  const game = {
    players: [],
    projectiles: [],
    particles: [],
    round: 1,
    maxRounds: 3,
    roundTimer: 99,
    roundOver: false,
    roundOverTimer: 0,
    roundEndEnergy: null, // thanh nộ tại thời điểm kết thúc hiệp (giữ sang hiệp sau)
    winner: null,
    matchWinner: null,
    hitStop: 0,
    shake: 0,
    message: '',
    messageTime: 0,
    mode: 'bot',      // 'bot' | 'human'
    inLobby: true,
    camera: { x: 0, y: 0, scale: 1, targetX: 0, targetY: 0, targetScale: 1 },
    preFightTimer: 0,
    roundResultsP1: [], // 'win' | 'lose' | 'draw'
    roundResultsP2: [],
    koPause: 0,
    koSlowmo: 0,
    koFocusId: null,
    koPending: false,
    roundSlots: 3,
    escapePaused: false
  };

  function spawnPlayers(mode) {
    const m = mode || game.mode || 'bot';
    const p1 = window.ArenaCharacter.createCharacter({
      id: 'p1', name: 'P1 - Shadow', x: SIDE_PAD + 180, y: 0, facing: 1,
      color: '#050507', color2: '#000000'
    });
    const p2 = window.ArenaCharacter.createCharacter({
      id: 'p2',
      name: m === 'bot' ? 'P2 - BOT' : 'P2 - Fire',
      x: SIDE_PAD + 740, y: 0, facing: -1,
      color: '#ff1f32', color2: '#ff1f32',
      isBot: m === 'bot'
    });
    game.players = [p1, p2];
  }

  function resetRound(full) {
    const p1 = game.players[0];
    const p2 = game.players[1];
    if (full) {
      p1.wins = 0; p2.wins = 0;
      game.round = 1;
      game.roundResultsP1 = [];
      game.roundResultsP2 = [];
      game.roundSlots = 3;
      game.matchWinner = null;
      game.roundEndEnergy = null;
    }
    // Giữ thanh nộ khi sang hiệp mới; chỉ reset khi bắt đầu trận mới (full).
    const snapshot = game.roundEndEnergy || {};
    const keepP1 = !full && typeof snapshot.p1 === 'number' ? snapshot.p1 : undefined;
    const keepP2 = !full && typeof snapshot.p2 === 'number' ? snapshot.p2 : undefined;
    window.ArenaCharacter.resetRound(p1, SIDE_PAD + 180, 1, keepP1);
    window.ArenaCharacter.resetRound(p2, SIDE_PAD + 740, -1, keepP2);
    if (!full) game.roundEndEnergy = null;
    // luôn xuất hiện đứng trên mặt đất
    p1.y = GROUND_Y - p1.h; p1.vy = 0; p1.onGround = true;
    p2.y = GROUND_Y - p2.h; p2.vy = 0; p2.onGround = true;
    game.projectiles = [];
    game.particles = [];
    game.roundTimer = 99;
    game.roundOver = false;
    game.roundOverTimer = 0;
    game.winner = null;
    game.hitStop = 0;
    game.preFightTimer = 3.0;
    game.message = 'SẴN SÀNG...';
    game.messageTime = 1.2;
    game.koPause = 0;
    game.koSlowmo = 0;
    game.koFocusId = null;
    game.koPending = false;
    game.escapePaused = false;
  }

  function showToast(text) {
    const el = document.getElementById('toast');
    el.textContent = text;
    el.classList.add('show');
    clearTimeout(showToast._t);
    showToast._t = setTimeout(function () { el.classList.remove('show'); }, 1600);
  }

  function setMode(mode) {
    game.mode = mode === 'human' ? 'human' : 'bot';
    const isBot = game.mode === 'bot';
    const p2 = game.players[1];
    p2.isBot = isBot;
    p2.name = isBot ? ('P2 - BOT (' + diffLabel(config.botDifficulty) + ')') : 'P2 - Fire';
    if (botController) {
      botController.comboQueue = [];
      botController.queueTimer = 0;
      botController.thinkCooldown = 0;
      if (window.ArenaBot && window.ArenaBot.setDifficulty) window.ArenaBot.setDifficulty(botController, config.botDifficulty);
    }
    updateModeUI();
  }

  function diffLabel(id){
    return ({easy:'Dễ', normal:'Bình thường', hard:'Khó', hell:'Địa ngục'})[id] || 'Bình thường';
  }

  function updateModeUI() {
    const isBot = game.mode === 'bot';
    const label = document.getElementById('mode-label');
    if (label) label.textContent = isBot
      ? ('Chế độ: Bạn đấu với BOT (' + diffLabel(config.botDifficulty) + ')')
      : 'Chế độ: 2 người trên cùng bàn phím';

    const panelTitle = document.getElementById('panel-p2-title');
    if (panelTitle) panelTitle.textContent = isBot ? ('Người chơi 2 (BOT ' + diffLabel(config.botDifficulty) + ' - Đỏ)') : 'Người chơi 2 (Fire - Đỏ)';

    const humanList = document.getElementById('panel-p2-human');
    const botNote = document.getElementById('panel-p2-bot');
    if (humanList) humanList.style.display = isBot ? 'none' : '';
    if (botNote) botNote.style.display = isBot ? '' : 'none';
    const diffLbl = document.getElementById('bot-diff-label');
    if (diffLbl) diffLbl.textContent = 'Độ khó: ' + diffLabel(config.botDifficulty);

    const sum = document.getElementById('lobby-config-summary');
    if (sum) {
      const bgName = (window.ArenaBackground && window.ArenaBackground.getThemeName) ? window.ArenaBackground.getThemeName(config.bg) : config.bg;
      sum.textContent = 'Phông nền: ' + bgName + ' • HP: ' + (config.infiniteHp ? 'vô hạn' : 'thường') + ' • Thời gian: ' + (config.infiniteTime ? 'vô hạn' : 'thường');
    }
  }

  function setBattleFullscreen(on) {
    document.body.classList.toggle('battle-mode', !!on);
  }

  function showMatchEndScreen(show, mode) {
    const screen = document.getElementById('match-end-screen');
    if (!screen) return;
    const escapeMode = !!show && mode === 'escape';
    const title = document.getElementById('match-end-title');
    const subtitle = document.getElementById('match-end-subtitle');
    if (title) title.textContent = escapeMode ? 'BATTLE PAUSED' : 'MATCH COMPLETE';
    if (subtitle) {
      subtitle.textContent = escapeMode
        ? 'Continue to resume from this moment'
        : 'Choose your next move';
    }
    screen.classList.toggle('visible', !!show);
    screen.classList.toggle('escape-mode', escapeMode);
    screen.setAttribute('aria-hidden', show ? 'false' : 'true');
    document.body.classList.toggle('match-end-mode', !!show);
  }

  function showLobby(show) {
    game.inLobby = !!show;
    const lobby = document.getElementById('lobby');
    if (lobby) lobby.classList.toggle('hidden', !game.inLobby);
    if (game.inLobby) {
      game.message = 'CHỌN CHẾ ĐỘ';
      game.messageTime = 999;
      setBattleFullscreen(false);
    } else {
      game.message = 'VÒNG ' + game.round;
      game.messageTime = 1.2;
      setBattleFullscreen(true);
    }
  }

  function returnToMainMenu() {
    showMatchEndScreen(false);
    game.escapePaused = false;
    for (const k in keys) keys[k] = false;
    for (const k in justPressed) justPressed[k] = false;
    resetRound(true);
    game.camera.x = SIDE_PAD;
    game.camera.y = 0;
    game.camera.scale = 1;
    game.camera.targetX = SIDE_PAD;
    game.camera.targetY = 0;
    game.camera.targetScale = 1;
    showLobby(true);
    showToast('Đã trở về màn hình chính');
  }

  function exitToLobby() {
    returnToMainMenu();
  }

  function openEscapeScreen() {
    game.escapePaused = true;
    for (const k in keys) keys[k] = false;
    for (const k in justPressed) justPressed[k] = false;
    showMatchEndScreen(true, 'escape');
  }

  function resumeMatch() {
    game.escapePaused = false;
    for (const k in keys) keys[k] = false;
    for (const k in justPressed) justPressed[k] = false;
    showMatchEndScreen(false);
  }

  function startMatch(mode) {
    showMatchEndScreen(false);
    game.escapePaused = false;
    if (window.ArenaBackground && window.ArenaBackground.setTheme) window.ArenaBackground.setTheme(config.bg);
    setMode(mode);
    resetRound(true);
    showLobby(false);
    showToast(mode === 'bot' ? ('Bắt đầu: Bạn vs BOT (' + diffLabel(config.botDifficulty) + ')') : 'Bắt đầu: 2 người chơi');
  }

  // --- Particles / effects ---
  function spawnHitParticles(x, y, color, count, kind) {
    for (let i = 0; i < count; i++) {
      const ang = Math.random() * Math.PI * 2;
      const sp = 60 + Math.random() * 320;
      game.particles.push({
        kind: kind || 'spark',
        x: x, y: y,
        vx: Math.cos(ang) * sp,
        vy: Math.sin(ang) * sp - 100,
        life: 0.25 + Math.random() * 0.35,
        maxLife: 0.6,
        color: color,
        size: 2 + Math.random() * 4
      });
    }
  }

  function spawnBloodSpray(x, y, dir) {
    for (let i = 0; i < 5; i++) {
      game.particles.push({
        kind: 'blood',
        x: x,
        y: y,
        vx: dir * (45 + Math.random() * 95) + (Math.random() - 0.5) * 35,
        vy: -35 - Math.random() * 105,
        life: 0.18 + Math.random() * 0.12,
        maxLife: 0.3,
        color: i % 2 ? '#f13b48' : '#bd1f35',
        size: 2 + Math.random() * 2
      });
    }
  }

  function spawnSlash(x, y, color, size) {
    game.particles.push({
      kind: 'ring', x: x, y: y, vx: 0, vy: 0,
      life: 0.22, maxLife: 0.22, color: color, size: size || 30
    });
  }

  function spawnShockwave(x, y, color, size) {
    game.particles.push({
      kind: 'shock', x: x, y: y, vx: 0, vy: 0,
      life: 0.35, maxLife: 0.35, color: color, size: size || 40
    });
  }

  function spawnFireBurst(x, y, dir) {
    for (let i = 0; i < 18; i++) {
      game.particles.push({
        kind: 'fire',
        x: x + (Math.random() - 0.5) * 20,
        y: y + (Math.random() - 0.5) * 20,
        vx: dir * (80 + Math.random() * 260) + (Math.random() - 0.5) * 80,
        vy: -40 - Math.random() * 220,
        life: 0.35 + Math.random() * 0.35,
        maxLife: 0.7,
        color: Math.random() > 0.5 ? '#ff7a2f' : '#ffd166',
        size: 6 + Math.random() * 10
      });
    }
    for (let i = 0; i < 10; i++) {
      game.particles.push({
        kind: 'ember',
        x: x, y: y,
        vx: dir * (40 + Math.random() * 180) + (Math.random() - 0.5) * 120,
        vy: -60 - Math.random() * 160,
        life: 0.5 + Math.random() * 0.3,
        maxLife: 0.8,
        color: '#ffb347',
        size: 2 + Math.random() * 3
      });
    }
    spawnShockwave(x, y, '#ff8a3a', 50);
  }

  function spawnLightningBurst(x, y, dir) {
    for (let i = 0; i < 3; i++) {
      game.particles.push({
        kind: 'bolt',
        x: x, y: y - 10 + i * 10,
        vx: dir * (120 + i * 60),
        vy: (Math.random() - 0.5) * 40,
        life: 0.22 + Math.random() * 0.1,
        maxLife: 0.32,
        color: i === 1 ? '#ffffff' : '#ffe95a',
        size: 70 + Math.random() * 50,
        dir: dir,
        jagged: Math.random() * 10
      });
    }
    for (let i = 0; i < 16; i++) {
      game.particles.push({
        kind: 'spark',
        x: x, y: y,
        vx: (Math.random() - 0.5) * 420,
        vy: (Math.random() - 0.5) * 260,
        life: 0.18 + Math.random() * 0.2,
        maxLife: 0.4,
        color: Math.random() > 0.4 ? '#fff59a' : '#9ad7ff',
        size: 2 + Math.random() * 3
      });
    }
    spawnShockwave(x, y, '#ffe95a', 46);
  }

  function spawnStormBurst(x, y, dir) {
    spawnFireBurst(x, y, dir);
    spawnLightningBurst(x + dir * 30, y - 10, dir);
    for (let i = 0; i < 14; i++) {
      game.particles.push({
        kind: 'smoke',
        x: x + (Math.random() - 0.5) * 30,
        y: y + (Math.random() - 0.5) * 20,
        vx: dir * (30 + Math.random() * 120),
        vy: -30 - Math.random() * 80,
        life: 0.5 + Math.random() * 0.3,
        maxLife: 0.8,
        color: '#c9a07a',
        size: 10 + Math.random() * 14
      });
    }
  }

  function spawnCastEffect(player, move) {
    const dir = player.facing;
    const cx = player.x + player.w / 2 + dir * 30;
    const cy = player.y + player.h * 0.45;
    const fx = move.effect;

    if (fx === 'punch') {
      const isP1 = player.id === 'p1';
      const primary = isP1 ? '#7c3aed' : '#df1932';
      const bright = isP1 ? '#c084fc' : '#fb7185';
      spawnHitParticles(cx + dir * 10, cy, bright, 6, 'spark');
      game.particles.push({ kind: 'impact', x: cx + dir * 20, y: cy, vx: 0, vy: 0, life: 0.12, maxLife: 0.12, color: primary, size: 18, dir: dir });
    } else if (fx === 'slash') {
      spawnSlash(cx + dir * 20, cy, '#ffe08a', 38);
      for (let i = 0; i < 8; i++) {
        game.particles.push({ kind: 'spark', x: cx + dir * 20, y: cy, vx: dir * (60 + Math.random() * 180), vy: (Math.random() - 0.5) * 160, life: 0.2 + Math.random() * 0.15, maxLife: 0.35, color: '#ffe8a0', size: 2 + Math.random() * 3 });
      }
    } else if (fx === 'kick') {
      spawnShockwave(cx + dir * 18, cy + 10, '#7dffcf', 34);
      for (let i = 0; i < 10; i++) {
        game.particles.push({ kind: 'spark', x: cx + dir * 16, y: cy + 10, vx: dir * (40 + Math.random() * 200), vy: -20 - Math.random() * 140, life: 0.2 + Math.random() * 0.2, maxLife: 0.4, color: '#9fffe0', size: 2 + Math.random() * 3 });
      }
    } else if (fx === 'dash') {
      for (let i = 0; i < 12; i++) {
        game.particles.push({ kind: 'smoke', x: player.x + player.w / 2 - dir * i * 8, y: player.y + player.h - 10, vx: -dir * (20 + Math.random() * 60), vy: -10 - Math.random() * 30, life: 0.25 + Math.random() * 0.2, maxLife: 0.45, color: '#9ad7ff', size: 6 + Math.random() * 6 });
      }
    } else if (fx === 'wave') {
      spawnShockwave(cx, cy, '#b8a2ff', 36);
    } else if (fx === 'super') {
      spawnShockwave(cx, cy, '#ff7adf', 60);
      spawnHitParticles(cx, cy, '#ff9fe8', 16, 'spark');
    } else if (fx === 'fire') {
      spawnFireBurst(cx + dir * 20, cy, dir);
    } else if (fx === 'lightning') {
      spawnLightningBurst(cx + dir * 30, cy, dir);
    } else if (fx === 'storm') {
      spawnStormBurst(cx + dir * 30, cy, dir);
    } else if (fx === 'dragon') {
      spawnFireBurst(cx + dir * 20, cy, dir);
      spawnShockwave(cx + dir * 30, cy, '#ffb067', 70);
      for (let i = 0; i < 10; i++) {
        game.particles.push({ kind: 'ember', x: cx, y: cy, vx: dir * (80 + Math.random() * 220), vy: -80 - Math.random() * 160, life: 0.5 + Math.random() * 0.3, maxLife: 0.8, color: '#ffd27a', size: 3 + Math.random() * 3 });
      }
    } else if (fx === 'dragon_combo') {
      const isP1 = player.id === 'p1';
      const primary = isP1 ? '#7c3aed' : '#df1932';
      const bright = isP1 ? '#d8b4fe' : '#ff9aa5';
      spawnShockwave(cx, cy, primary, 34);
      spawnHitParticles(cx, cy, bright, 8, 'spark');
    } else if (fx === 'thunder_combo') {
      spawnLightningBurst(cx + dir * 30, cy, dir);
      spawnShockwave(cx + dir * 20, cy, '#9ad7ff', 55);
    } else if (fx === 'bow_arrow') {
      // Bắt đầu lấy cung: lóe năng lượng nhẹ ở tay trước.
      const isP1 = player.id === 'p1';
      const primary = isP1 ? '#7c3aed' : '#df1932';
      const bright = isP1 ? '#d8b4fe' : '#ff9aa5';
      spawnHitParticles(cx + dir * 22, cy, bright, 6, 'spark');
      spawnShockwave(cx + dir * 22, cy, primary, 22);
    } else if (fx === 'heavy_skill') {
      spawnShockwave(cx + dir * 25, cy, '#ffcc66', 60);
      for (let i = 0; i < 12; i++) {
        game.particles.push({ kind: 'spark', x: cx + dir * 20, y: cy, vx: dir * (60 + Math.random() * 260), vy: (Math.random() - 0.5) * 220, life: 0.25 + Math.random() * 0.2, maxLife: 0.45, color: i % 2 ? '#ffe08a' : '#ffb36b', size: 2 + Math.random() * 4 });
      }
    } else if (fx === 'shot_cast') {
      const fireShot = player.id === 'p2';
      spawnShockwave(cx + dir * 10, cy, fireShot ? '#ef4444' : '#8b5cf6', 26);
      for (let i = 0; i < 8; i++) {
        const color = fireShot
          ? (i % 2 ? '#ff785f' : '#8f111b')
          : (i % 2 ? '#c084fc' : '#4c1d95');
        game.particles.push({ kind: 'spark', x: cx + dir * 10, y: cy, vx: dir * (40 + Math.random() * 160), vy: (Math.random() - 0.5) * 120, life: 0.18 + Math.random() * 0.15, maxLife: 0.33, color: color, size: 2 + Math.random() * 3 });
      }
    }
  }

  function updateParticles(dt) {
    const dtSec = dt / 1000;
    for (let i = game.particles.length - 1; i >= 0; i--) {
      const p = game.particles[i];
      p.life -= dtSec;
      p.x += (p.vx || 0) * dtSec;
      p.y += (p.vy || 0) * dtSec;
      if (p.kind === 'fire' || p.kind === 'ember') {
        p.vy -= 120 * dtSec; // rise
        p.vx *= 0.98;
      } else if (p.kind === 'smoke') {
        p.vy -= 30 * dtSec;
        p.vx *= 0.96;
      } else if (p.kind !== 'ring' && p.kind !== 'shock' && p.kind !== 'bolt' && p.kind !== 'impact') {
        p.vy += 600 * dtSec;
      }
      if (p.life <= 0) game.particles.splice(i, 1);
    }
  }

  function drawParticles(ctx) {
    for (let i = 0; i < game.particles.length; i++) {
      const p = game.particles[i];
      const a = clamp01(p.life / (p.maxLife || 0.3));
      ctx.save();
      ctx.globalAlpha = a;

      if (p.kind === 'ring') {
        ctx.strokeStyle = p.color;
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.size * (1.3 - a * 0.3), 0, Math.PI * 2);
        ctx.stroke();
      } else if (p.kind === 'shock') {
        ctx.strokeStyle = p.color;
        ctx.lineWidth = 4 * a;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.size * (1.5 - a), 0, Math.PI * 2);
        ctx.stroke();
        ctx.globalAlpha = a * 0.25;
        ctx.fillStyle = p.color;
        ctx.fill();
      } else if (p.kind === 'fire') {
        const r = p.size * (0.6 + a * 0.6);
        const g = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, r);
        g.addColorStop(0, '#fff6c0');
        g.addColorStop(0.35, p.color);
        g.addColorStop(1, 'rgba(255,60,0,0)');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
        ctx.fill();
      } else if (p.kind === 'ember') {
        ctx.fillStyle = p.color;
        ctx.fillRect(p.x - p.size / 2, p.y - p.size / 2, p.size, p.size);
      } else if (p.kind === 'smoke') {
        ctx.fillStyle = p.color;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.size * (0.7 + (1 - a) * 0.6), 0, Math.PI * 2);
        ctx.fill();
      } else if (p.kind === 'blood') {
        ctx.fillStyle = p.color;
        ctx.beginPath();
        ctx.ellipse(p.x, p.y, p.size * 0.65, p.size * 1.3, Math.atan2(p.vy, p.vx) + Math.PI / 2, 0, Math.PI * 2);
        ctx.fill();
      } else if (p.kind === 'bolt') {
        drawLightningBolt(ctx, p.x, p.y, p.x + p.dir * p.size, p.y + (p.vy || 0) * 0.05, p.color, 2.5);
      } else if (p.kind === 'impact') {
        ctx.strokeStyle = p.color;
        ctx.lineWidth = 3;
        const d = p.dir || 1;
        ctx.beginPath();
        ctx.moveTo(p.x - d * 6, p.y - p.size);
        ctx.lineTo(p.x + d * 14, p.y);
        ctx.lineTo(p.x - d * 6, p.y + p.size);
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(p.x - d * 16, p.y - p.size * 0.6);
        ctx.lineTo(p.x + d * 2, p.y);
        ctx.lineTo(p.x - d * 16, p.y + p.size * 0.6);
        ctx.stroke();
      } else {
        // spark
        ctx.fillStyle = p.color;
        ctx.fillRect(p.x - p.size / 2, p.y - p.size / 2, p.size, p.size);
      }
      ctx.restore();
    }
  }

  function drawLightningBolt(ctx, x1, y1, x2, y2, color, width) {
    const segments = 6;
    const dx = (x2 - x1) / segments;
    const dy = (y2 - y1) / segments;
    ctx.save();
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.shadowColor = color;
    ctx.shadowBlur = 12;
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    let px = x1, py = y1;
    for (let i = 1; i < segments; i++) {
      const j = (Math.random() - 0.5) * 26;
      px = x1 + dx * i + (Math.random() - 0.5) * 10;
      py = y1 + dy * i + j;
      ctx.lineTo(px, py);
    }
    ctx.lineTo(x2, y2);
    ctx.stroke();
    // glow core
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = Math.max(1, width * 0.4);
    ctx.stroke();
    ctx.restore();
  }

  function clamp01(v) { return Math.max(0, Math.min(1, v)); }

  // --- Projectiles (skill2) ---
  function spawnProjectile(owner, move, opts) {
    const dir = owner.facing;
    const def = move.projectile;
    const fireShot = move.id === 'shot' && owner.id === 'p2';
    const startX = dir === 1 ? owner.x + owner.w + 6 : owner.x - def.width - 6;
    const startY = owner.y + owner.h + (def.yOffset || move.yOffset || -50) + 10
      + ((opts && opts.yOffsetAdd) || 0);
    const knockbackX = (opts && typeof opts.knockbackX === 'number') ? opts.knockbackX : move.knockbackX;
    const knockbackY = (opts && typeof opts.knockbackY === 'number') ? opts.knockbackY : move.knockbackY;
    const hitstun = (opts && typeof opts.hitstun === 'number') ? opts.hitstun : move.hitstun;
    // Xoay hướng bay theo góc (dùng cho chiêu I bắn hình quạt).
    const angleDeg = (opts && typeof opts.angleDeg === 'number') ? opts.angleDeg : 0;
    const angleRad = angleDeg * Math.PI / 180;
    const baseVx = dir * def.speed;
    const baseVy = def.vy || 0;
    const cos = Math.cos(angleRad);
    const sin = Math.sin(angleRad);
    const velX = baseVx * cos - baseVy * sin;
    const velY = baseVx * sin + baseVy * cos;
    game.projectiles.push({
      ownerId: owner.id,
      x: startX,
      y: startY,
      vx: velX,
      vy: velY,
      w: def.width,
      h: def.height,
      age: 0,
      delay: (opts && opts.delay) || 0,
      life: def.life,
      damage: move.damage,
      hitstun: hitstun,
      knockbackX: knockbackX * dir,
      knockbackY: knockbackY,
      color: fireShot ? '#ef3325' : (def.color || move.color),
      effect: def.effect,
      theme: fireShot ? 'fire' : 'dark',
      moveId: move.id,
      blockable: !!move.blockable,
      volleyState: (opts && opts.volleyState) || null
    });
  }

  // Bắn toàn bộ mũi tên đã nạp của chiêu I ra CÙNG LÚC.
  // - 1 mũi: bay thẳng.
  // - 2 mũi: vẫn bay THẲNG như 1 mũi (song song, lệch nhẹ chiều dọc), không tản quạt.
  // - 3 mũi: tản thành hình quạt.
  // Sát thương cộng dồn theo số mũi trúng: 1 = 77, 2 = 85, 3 = 98.
  function spawnBowVolley(owner, move) {
    const volley = Math.max(1, Math.min(3, owner.bowVolleyCount || 1));
    const spreadDeg = 12;
    const straightGap = 7;
    let shots;
    if (volley === 1) {
      shots = [{ angleDeg: 0, yOffsetAdd: 0 }];
    } else if (volley === 2) {
      // Bắn thẳng song song: cùng góc 0, chỉ lệch nhẹ chiều dọc để thấy 2 mũi.
      shots = [
        { angleDeg: 0, yOffsetAdd: -straightGap },
        { angleDeg: 0, yOffsetAdd: straightGap }
      ];
    } else {
      shots = [
        { angleDeg: -spreadDeg, yOffsetAdd: 0 },
        { angleDeg: 0, yOffsetAdd: 0 },
        { angleDeg: spreadDeg, yOffsetAdd: 0 }
      ];
    }
    // State dùng chung cho cả loạt: theo dõi số mũi đã trúng và dame đã cộng dồn.
    const tier = (move.arrowVolleyDamage && move.arrowVolleyDamage.length)
      ? move.arrowVolleyDamage : [move.damage, move.damage, move.damage];
    const volleyState = { hits: 0, applied: 0, tier: tier };
    for (let k = 0; k < volley; k++) {
      spawnProjectile(owner, move, {
        angleDeg: shots[k].angleDeg,
        yOffsetAdd: shots[k].yOffsetAdd,
        volleyState: volleyState
      });
    }
    return volley;
  }

  function updateProjectiles(dt) {
    if (game.roundOver) {
      game.projectiles = [];
      return;
    }

    const dtSec = dt / 1000;
    for (let i = game.projectiles.length - 1; i >= 0; i--) {
      const pr = game.projectiles[i];
      // Mũi tên chờ bắn (volley) chưa xuất hiện, chưa di chuyển/ăn đòn.
      if (pr.delay > 0) {
        pr.delay -= dt;
        continue;
      }
      pr.x += pr.vx * dtSec;
      pr.y += (pr.vy || 0) * dtSec;
      pr.age += dt;
      pr.life -= dt;
      if (pr.life <= 0 || pr.x < -300 || pr.x > WORLD_W + 300 || pr.y < -400 || pr.y > WORLD_H + 400) {
        game.projectiles.splice(i, 1);
        continue;
      }
      // hit check
      const target = pr.ownerId === 'p1' ? game.players[1] : game.players[0];
      const owner = pr.ownerId === 'p1' ? game.players[0] : game.players[1];
      if (owner.dead || target.dead) {
        game.projectiles.splice(i, 1);
        continue;
      }
      // Mũi tên của chiêu I bắn cùng lúc: cho phép trúng dù mục tiêu vừa dính
      // 80ms bất tử, để cả loạt 3 mũi đều cộng dồn sát thương.
      if (target.invuln > 0 && pr.effect !== 'arrow') continue;
      const tRect = { x: target.x, y: target.y, w: target.w, h: target.h };
      const pRect = { x: pr.x, y: pr.y, w: pr.w, h: pr.h };
      if (window.ArenaCharacter.rectsOverlap(pRect, tRect)) {
        // Sát thương cộng dồn theo số mũi của cùng loạt đã trúng:
        // 1 mũi = 77, 2 mũi = 85, 3 mũi = 98. Mỗi mũi chỉ gây phần chênh
        // lệch còn thiếu để tổng đúng mốc (tránh cộng dồn vượt mốc).
        let hitDamage = pr.damage;
        let firstInVolley = true;
        if (pr.volleyState) {
          const st = pr.volleyState;
          st.hits += 1;
          const n = Math.min(st.hits, st.tier.length);
          const total = st.tier[n - 1];
          hitDamage = Math.max(0, total - st.applied);
          st.applied = total;
          firstInVolley = (n === 1);
        }
        // apply a simplified hit
        const fakeMove = {
          damage: hitDamage,
          // Mũi đầu đẩy mạnh; các mũi sau đẩy nhẹ để mục tiêu không văng khỏi loạt.
          knockbackX: firstInVolley ? Math.abs(pr.knockbackX) : 40,
          knockbackY: firstInVolley ? pr.knockbackY : 0,
          hitstun: firstInVolley ? pr.hitstun : 120,
          energyGain: 0,
          blockable: !!pr.blockable
        };
        const attacker = owner;
        // make attacker.face toward target for knockback calc
        const prevFacing = attacker.facing;
        attacker.facing = pr.vx >= 0 ? 1 : -1;
        const result = window.ArenaCharacter.applyHit(target, attacker, fakeMove, null);
        attacker.facing = prevFacing;
        if (result.hit) {
          spawnHitParticles(pr.x + pr.w / 2, pr.y + pr.h / 2, pr.color, result.blocked ? 6 : 10);
          spawnSlash(pr.x + pr.w / 2, pr.y + pr.h / 2, pr.color);
          game.hitStop = result.blocked ? 35 : (result.stunned ? 90 : 60);
          game.shake = result.blocked ? 2 : (result.stunned ? 8 : 6);
          if (result.stunned) { game.message = result.guardBroken ? 'PHÁ GIÁP!' : 'CHOÁNG!'; game.messageTime = 0.8; }
          else if (result.blocked) { game.message = 'ĐỠ!'; game.messageTime = 0.35; }
          attacker.energy = Math.min(attacker.maxEnergy, attacker.energy + 8);
        }
        game.projectiles.splice(i, 1);
      }
    }
  }

  function drawProjectiles(ctx) {
    for (let i = 0; i < game.projectiles.length; i++) {
      const pr = game.projectiles[i];
      if (pr.delay > 0) continue;
      const dir = pr.vx >= 0 ? 1 : -1;
      ctx.save();

      if (pr.effect === 'shot') {
        drawFireballProjectile(ctx, pr, dir);
        ctx.restore();
        continue;
      }

      if (pr.effect === 'arrow') {
        drawArrowProjectile(ctx, pr, dir);
        ctx.restore();
        continue;
      }

      // trail
      ctx.globalAlpha = 0.25;
      const trailGrad = ctx.createLinearGradient(pr.x, pr.y, pr.x - dir * 80, pr.y);
      trailGrad.addColorStop(0, pr.color);
      trailGrad.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = trailGrad;
      roundRect(ctx, dir === 1 ? pr.x - 70 : pr.x + pr.w, pr.y - 4, 70, pr.h + 8, 8);
      ctx.fill();

      // outer glow
      ctx.globalAlpha = 0.35;
      ctx.fillStyle = pr.color;
      roundRect(ctx, pr.x - 6, pr.y - 6, pr.w + 12, pr.h + 12, 10);
      ctx.fill();

      // core
      ctx.globalAlpha = 0.95;
      const core = ctx.createLinearGradient(pr.x, pr.y, pr.x + pr.w, pr.y + pr.h);
      core.addColorStop(0, '#ffffff');
      core.addColorStop(0.3, pr.color);
      core.addColorStop(1, '#4fc3ff');
      ctx.fillStyle = core;
      roundRect(ctx, pr.x, pr.y, pr.w, pr.h, 10);
      ctx.fill();

      // bright center line
      ctx.globalAlpha = 0.9;
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(pr.x + 6, pr.y + pr.h / 2);
      ctx.lineTo(pr.x + pr.w - 6, pr.y + pr.h / 2);
      ctx.stroke();

      // sparkles
      ctx.globalAlpha = 0.8;
      ctx.fillStyle = '#fff';
      ctx.fillRect(pr.x + pr.w / 2 - 2, pr.y - 6, 2, 4);
      ctx.fillRect(pr.x + pr.w / 2 + 4, pr.y + pr.h + 2, 2, 4);

      ctx.restore();
    }
  }

  function drawFireballProjectile(ctx, pr, dir) {
    const cx = pr.x + pr.w / 2;
    const cy = pr.y + pr.h / 2;
    const radius = Math.min(pr.w, pr.h) * 0.48;
    const pulse = 0.92 + Math.sin(pr.age * 0.025) * 0.08;
    const fire = pr.theme === 'fire';

    ctx.globalCompositeOperation = 'source-over';
    const shadow = ctx.createRadialGradient(cx, cy, radius * 0.1, cx, cy, radius * 1.8);
    shadow.addColorStop(0, fire ? 'rgba(46,4,2,0.82)' : 'rgba(24,5,42,0.78)');
    shadow.addColorStop(0.58, fire ? 'rgba(25,2,4,0.6)' : 'rgba(13,2,26,0.55)');
    shadow.addColorStop(1, 'rgba(8,0,16,0)');
    ctx.fillStyle = shadow;
    ctx.beginPath();
    ctx.arc(cx, cy, radius * 1.8, 0, Math.PI * 2);
    ctx.fill();

    ctx.globalCompositeOperation = 'lighter';

    const glow = ctx.createRadialGradient(cx, cy, radius * 0.15, cx, cy, radius * 2.1);
    glow.addColorStop(0, fire ? 'rgba(255,61,35,0.54)' : 'rgba(168,85,247,0.5)');
    glow.addColorStop(0.52, fire ? 'rgba(157,20,20,0.42)' : 'rgba(91,33,182,0.38)');
    glow.addColorStop(1, fire ? 'rgba(67,5,12,0)' : 'rgba(49,10,87,0)');
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(cx, cy, radius * 2.1, 0, Math.PI * 2);
    ctx.fill();

    for (let i = 0; i < 3; i++) {
      const trailX = cx - dir * (radius + 18 + i * 5);
      const trail = ctx.createLinearGradient(trailX, cy, trailX + dir * 22, cy);
      trail.addColorStop(0, fire ? 'rgba(36,2,4,0)' : 'rgba(24,5,42,0)');
      trail.addColorStop(0.6, fire
        ? (i === 1 ? 'rgba(239,51,37,0.82)' : 'rgba(112,12,20,0.76)')
        : (i === 1 ? 'rgba(109,40,217,0.78)' : 'rgba(76,29,149,0.72)'));
      trail.addColorStop(1, fire ? 'rgba(255,176,112,0.9)' : 'rgba(216,180,254,0.88)');
      ctx.globalAlpha = 0.7 - i * 0.13;
      ctx.strokeStyle = trail;
      ctx.lineWidth = 3 - i * 0.6;
      ctx.beginPath();
      ctx.moveTo(trailX, cy + (i - 1) * 5);
      ctx.lineTo(trailX + dir * 20, cy + (i - 1) * 3);
      ctx.stroke();
    }

    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(pr.age * 0.008 * dir);
    const wisps = fire
      ? [
        { color: '#ff6242', start: -0.5, end: 1.65 },
        { color: '#5f0a12', start: 1.8, end: 3.5 },
        { color: '#dc2626', start: 3.7, end: 5.2 }
      ]
      : [
        { color: '#c084fc', start: -0.5, end: 1.65 },
        { color: '#4c1d95', start: 1.8, end: 3.5 },
        { color: '#8b5cf6', start: 3.7, end: 5.2 }
      ];
    for (let i = 0; i < wisps.length; i++) {
      ctx.globalAlpha = 0.85;
      ctx.strokeStyle = wisps[i].color;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.ellipse(0, 0, radius * 1.18, radius * 0.7, i * 0.8, wisps[i].start, wisps[i].end);
      ctx.stroke();
    }
    ctx.restore();

    const core = ctx.createRadialGradient(cx - radius * 0.28, cy - radius * 0.32, radius * 0.08, cx, cy, radius * pulse);
    core.addColorStop(0, fire ? '#fff0dc' : '#f3e8ff');
    core.addColorStop(0.2, fire ? '#ff9561' : '#c084fc');
    core.addColorStop(0.52, fire ? '#ef3325' : '#8b5cf6');
    core.addColorStop(0.82, fire ? '#8f111b' : '#3b0764');
    core.addColorStop(1, fire ? '#180307' : '#0b0314');
    ctx.globalCompositeOperation = 'source-over';
    ctx.globalAlpha = 0.98;
    ctx.fillStyle = core;
    ctx.beginPath();
    ctx.arc(cx, cy, radius * pulse, 0, Math.PI * 2);
    ctx.fill();

    ctx.globalAlpha = 0.9;
    ctx.fillStyle = fire ? '#ffe0c2' : '#e9d5ff';
    ctx.beginPath();
    ctx.ellipse(cx - radius * 0.25, cy - radius * 0.28, radius * 0.19, radius * 0.12, -0.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalCompositeOperation = 'source-over';
  }

  function drawArrowProjectile(ctx, pr, dir) {
    const cx = pr.x + pr.w / 2;
    const cy = pr.y + pr.h / 2;
    const isP1 = pr.ownerId === 'p1';
    const primary = isP1 ? '#7c3aed' : '#df1932';
    const bright = isP1 ? '#d8b4fe' : '#ff9aa5';
    const core = '#ffffff';
    const halfLen = pr.w / 2;
    const headSize = Math.max(6, pr.h * 0.85);

    // Hướng bay thực tế (hỗ trợ đạn hình quạt); mặc định nằm ngang theo dir.
    let angle;
    if (typeof pr.vx === 'number' && typeof pr.vy === 'number' && (pr.vx !== 0 || pr.vy !== 0)) {
      angle = Math.atan2(pr.vy, pr.vx);
    } else {
      angle = dir < 0 ? Math.PI : 0;
    }

    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(angle);
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    // Vẽ mũi tên dọc trục +x, tâm ở gốc toạ độ (đã xoay theo hướng bay).
    const tailX = -halfLen;
    const headX = halfLen;

    // Hào quang năng lượng mờ quanh mũi tên (không phải tia laze).
    ctx.globalCompositeOperation = 'lighter';
    ctx.globalAlpha = 0.45;
    ctx.strokeStyle = primary;
    ctx.lineWidth = 7;
    ctx.shadowColor = primary;
    ctx.shadowBlur = 14;
    ctx.beginPath();
    ctx.moveTo(tailX, 0);
    ctx.lineTo(headX, 0);
    ctx.stroke();

    // Thân tên.
    ctx.globalCompositeOperation = 'source-over';
    ctx.shadowBlur = 0;
    ctx.globalAlpha = 1;
    ctx.strokeStyle = bright;
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.moveTo(tailX, 0);
    ctx.lineTo(headX - headSize * 0.7, 0);
    ctx.stroke();

    // Đầu tên (mũi nhọn).
    ctx.fillStyle = core;
    ctx.strokeStyle = primary;
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(headX, 0);
    ctx.lineTo(headX - headSize, -headSize * 0.6);
    ctx.lineTo(headX - headSize * 0.62, 0);
    ctx.lineTo(headX - headSize, headSize * 0.6);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Lông đuôi tên.
    ctx.strokeStyle = bright;
    ctx.lineWidth = 2;
    const fletch = pr.h * 0.55;
    for (const s of [-1, 1]) {
      ctx.beginPath();
      ctx.moveTo(tailX + 3, 0);
      ctx.lineTo(tailX + 11, s * fletch);
      ctx.stroke();
    }

    ctx.restore();
  }

  function roundRect(ctx, x, y, w, h, r) {
    const rr = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + rr, y);
    ctx.arcTo(x + w, y, x + w, y + h, rr);
    ctx.arcTo(x + w, y + h, x, y + h, rr);
    ctx.arcTo(x, y + h, x, y, rr);
    ctx.arcTo(x, y, x + w, y, rr);
    ctx.closePath();
  }

  // --- Combat resolution ---
  function handleAttacks(now, dt) {
    if (game.roundOver || game.inLobby || game.preFightTimer > 0) return;
    if (!config.infiniteTime && game.roundTimer <= dt / 1000) {
      game.roundTimer = 0;
      const p1 = game.players[0];
      const p2 = game.players[1];
      if (p1.hp === p2.hp) endRound(null);
      else endRound(p1.hp > p2.hp ? p1 : p2);
      return;
    }

    const p1 = game.players[0];
    const p2 = game.players[1];
    const pairs = [[p1, p2], [p2, p1]];
    for (let i = 0; i < pairs.length; i++) {
      const attacker = pairs[i][0];
      const target = pairs[i][1];
      if (game.roundOver || attacker.dead || target.dead || !attacker.action) continue;
      const m = attacker.action;
      const isFirePunch = m.id === 'fire_punch';
      const isThunderSlash = m.id === 'thunder_slash';
      const isDragonCombo = m.id === 'dragon_combo';
      if (attacker.actionHasHit && !isFirePunch && !isThunderSlash && !isDragonCombo) continue;
      if (isFirePunch && (
        attacker.firePunchHitCount >= m.firePunchDamage.length
        || attacker.actionTime < attacker.firePunchNextHitTime
      )) continue;
      if (isThunderSlash && (
        attacker.thunderSlashHitCount >= m.thunderSlashDamage.length
        || attacker.actionTime < attacker.thunderSlashNextHitTime
      )) continue;
      if (attacker.actionTime < m.activeStart || attacker.actionTime > m.activeEnd) continue;

      // Chiêu I: tới mốc nhả cung -> bắn toàn bộ mũi tên đã nạp CÙNG LÚC.
      if (m.id === 'heavy_skill') {
        if (!attacker._bowFired) {
          spawnBowVolley(attacker, m);
          attacker._bowFired = true;
          attacker._projectileSpawned = true;
        }
        continue; // chiêu chỉ bắn đạn, không có hit cận chiến
      }

      // J+J+O có 2 nhịp: nhịp 1 móc hàm gây choáng, nhịp 2 đẩy lùi gây sát thương.
      let dragonPhase = -1;
      if (isDragonCombo) {
        const hits = attacker.dragonComboHitCount || 0;
        const firstStart = (typeof m.firstHitStart === 'number') ? m.firstHitStart : m.activeStart;
        const firstEnd = (typeof m.firstHitEnd === 'number') ? m.firstHitEnd : m.activeStart;
        const secondStart = (typeof m.secondHitStart === 'number') ? m.secondHitStart : m.activeStart;
        const secondEnd = (typeof m.secondHitEnd === 'number') ? m.secondHitEnd : m.activeEnd;
        if (hits === 0 && attacker.actionTime >= firstStart && attacker.actionTime <= firstEnd) {
          dragonPhase = 0;
        } else if (hits <= 1 && attacker.actionTime >= secondStart && attacker.actionTime <= secondEnd) {
          dragonPhase = 1;
        }
        if (dragonPhase < 0) continue;
      }

      if (target.invuln > 0) continue;

      // projectile spawn (once)
      if (m.projectile && !attacker._projectileSpawned) {
        spawnProjectile(attacker, m);
        attacker._projectileSpawned = true;
      }

      const uppercut = m.id === 'light' && attacker.lightAttackCount >= 4;
      let hitMove = m;
      if (uppercut) {
        hitMove = Object.assign({}, m, {
          width: 82,
          range: 82,
          height: 90,
          yOffset: -84,
          hitstun: 360,
          knockbackX: 180,
          knockbackY: -780
        });
      } else if (isFirePunch) {
        hitMove = Object.assign({}, m, {
          damage: m.firePunchDamage[Math.min(attacker.firePunchHitCount, m.firePunchDamage.length - 1)],
          hitstun: 500
        });
      } else if (isThunderSlash) {
        hitMove = Object.assign({}, m, {
          damage: m.thunderSlashDamage[Math.min(attacker.thunderSlashHitCount, m.thunderSlashDamage.length - 1)]
        });
      } else if (isDragonCombo) {
        if (dragonPhase === 0) {
          hitMove = Object.assign({}, m, {
            damage: 0, stunOnly: true, forceStun: m.firstStun || 900,
            hitstun: m.firstHitstun || 220,
            knockbackX: (typeof m.firstKnockbackX === 'number') ? m.firstKnockbackX : 0,
            knockbackY: (typeof m.firstKnockbackY === 'number') ? m.firstKnockbackY : -30,
            breaksGuard: true, blockable: false
          });
        } else {
          hitMove = Object.assign({}, m, {
            damage: (typeof m.secondDamage === 'number') ? m.secondDamage : m.damage,
            stunOnly: false, forceStun: 0,
            hitstun: m.hitstun, knockbackX: m.knockbackX, knockbackY: m.knockbackY,
            width: (m.width || 150) + 24, range: (m.range || 150) + 24,
            breaksGuard: true
          });
        }
      }
      const hb = window.ArenaCharacter.getHitbox(attacker, hitMove);
      const tRect = { x: target.x, y: target.y, w: target.w, h: target.h };
      let didHit = window.ArenaCharacter.rectsOverlap(hb, tRect);
      // W+I: vòng tròn bao quanh bản thân (kiểm tra khoảng cách)
      if (didHit && m.aura) {
        const pcx = attacker.x + attacker.w / 2;
        const pcy = attacker.y + attacker.h / 2;
        const tcx = target.x + target.w / 2;
        const tcy = target.y + target.h / 2;
        const dx = tcx - pcx;
        const dy = tcy - pcy;
        const r = (hb.w / 2) + Math.min(target.w, target.h) * 0.35;
        didHit = (dx * dx + dy * dy) <= r * r;
      }
      // W+U: nửa hình tròn hướng lên, lấy chân người tung chiêu làm tâm
      if (didHit && m.arc) {
        const ax = attacker.x + attacker.w / 2;
        const feetY = attacker.y + attacker.h;
        const radius = m.arcRadius || hb.w / 2;
        const tcx = Math.max(target.x, Math.min(ax, target.x + target.w));
        const targetBottom = Math.min(target.y + target.h, feetY);
        const tcy = Math.max(target.y, Math.min(feetY, targetBottom));
        const dx = tcx - ax;
        const dy = tcy - feetY;
        didHit = target.y < feetY && dx * dx + dy * dy <= radius * radius;
      }
      // Chiêu chỉ bắn đạn (ví dụ cung của I) không gây hit cận chiến.
      if (didHit && !m.projectileOnly) {
        const combo = isFirePunch || isThunderSlash || m.chargedShot
          ? null
          : (attacker.activeCombo || null);
        let hx = (Math.max(hb.x, tRect.x) + Math.min(hb.x + hb.w, tRect.x + tRect.w)) / 2;
        let hy = (Math.max(hb.y, tRect.y) + Math.min(hb.y + hb.h, tRect.y + tRect.h)) / 2;
        if (isDragonCombo) {
          hx = target.x + target.w / 2;
          hy = dragonPhase === 0
            ? target.y + target.h * 0.2
            : target.y + target.h * 0.48;
        }
        const result = window.ArenaCharacter.applyHit(target, attacker, hitMove, combo, { x: hx, y: hy });
        const effectColor = m.id === 'fire_punch' || m.id === 'air_light' || m.id === 'air_heavy'
          || m.id === 'guard_break' || m.id === 'thunder_slash' || m.id === 'dragon_combo'
          || m.chargedShot
          ? (attacker.id === 'p1' ? '#7c3aed' : '#df1932')
          : (m.color || '#fff');
        if (result.hit) {
          if (isFirePunch) {
            attacker.firePunchHitCount += 1;
            attacker.firePunchNextHitTime = attacker.actionTime + m.hitInterval;
            attacker.actionHasHit = attacker.firePunchHitCount >= m.firePunchDamage.length;
          } else if (isThunderSlash) {
            attacker.thunderSlashHitCount += 1;
            attacker.thunderSlashNextHitTime = attacker.actionTime + m.hitInterval;
            attacker.actionHasHit = attacker.thunderSlashHitCount >= m.thunderSlashDamage.length;
          } else if (isDragonCombo) {
            attacker.dragonComboHitCount = dragonPhase === 0 ? 1 : 2;
            attacker.actionHasHit = attacker.dragonComboHitCount >= 2;
          } else {
            attacker.actionHasHit = true;
          }
          if (m.id === 'light' && !result.blocked) spawnBloodSpray(hx, hy, attacker.facing);
          spawnHitParticles(hx, hy, effectColor, result.blocked ? 6 : 14);
          spawnSlash(hx, hy, effectColor);
          game.hitStop = result.blocked ? 40 : (result.stunned ? 110 : 80);
          game.shake = result.blocked ? 3 : (result.stunned ? 9 : 7);
          if (isDragonCombo) {
            if (dragonPhase === 0) {
              // Nhịp móc hàm: dừng đà để giữ khoảng cách cho nhịp đẩy.
              attacker.vx = 0;
              game.hitStop = Math.max(game.hitStop, 100);
            } else {
              // Nhịp đẩy lùi: dư chấn mạnh hơn.
              game.hitStop = Math.max(game.hitStop, 130);
              game.shake = Math.max(game.shake, 12);
            }
          }
          if (result.stunned) {
            spawnShockwave(hx, hy, '#fff08a', 46);
            spawnHitParticles(hx, hy - 10, '#fff7a8', 10, 'spark');
            game.message = result.guardBroken ? 'PHÁ GIÁP!' : 'CHOÁNG!';
            game.messageTime = 0.8;
          } else if (result.blocked) {
            game.message = 'ĐỠ!';
            game.messageTime = 0.35;
          }
        }
      }
    }

    // clear projectile spawn flag when action ends
    for (let i = 0; i < game.players.length; i++) {
      const p = game.players[i];
      if (!p.action || p.actionTime >= p.action.duration) {
        p._projectileSpawned = false;
        p._bowFired = false;
        p.bowVolleyCount = 0;
        p.bowVolleyUntil = 0;
      }
    }
  }

  function pickComboFinisher(player, now) {
    // Look at recent buffer (within 1.1s) to decide finisher. O is combo-only.
    const recent = player.comboBuffer.filter(e => now - e.time < 1100);
    const ids = recent.map(e => e.moveId);
    const tail = ids.slice(-4).join(',');

    // Specific combos (ưu tiên combo dài/đẹp)
    if (tail.endsWith('dash,shot')) return 'thunder_combo';
    if (tail.endsWith('light,heavy_skill')) {
      return player.energy >= (player.maxEnergy || 300) ? 'storm_ult' : 'dragon_combo';
    }
    if (tail.endsWith('light,light')) return 'dragon_combo';

    // Generic: allow if at least 2 recent actions in buffer
    if (recent.length >= 2) return 'combo_finisher';
    return null;
  }

  function tryActions(player, map, now) {
    if (player.dead || player.hitstun > 0 || player.stun > 0) return;
    const inp = readInput(map);
    const action = player.action;
    const canCancelDelayedSpecialOnMove = action
      && (action.id === 'fire_punch' || action.id === 'thunder_slash')
      && player.actionTime >= (action.cancelAfter || 500);
    if (canCancelDelayedSpecialOnMove && (inp.left || inp.right || inp.up)) {
      if (action.id === 'fire_punch') {
        player.cooldowns.fire_punch = action.cooldown || 0;
        player.firePunchHitCount = 0;
        player.firePunchNextHitTime = 0;
      }
      player.action = null;
      player.actionTime = 0;
      player.actionHasHit = false;
      if (action.id === 'thunder_slash') {
        player.thunderSlashHitCount = 0;
        player.thunderSlashNextHitTime = 0;
      }
      player.activeCombo = null;
    }

    // Keep W + J/U/I available in the air and for 500ms after landing.
    if (inp.up || (player.airAttackMode && !player.onGround) || player.airAttackUntil > now) {
      if (consumeJustPressed(map, 'heavy_skill')) { performMove(player, 'air_heavy', now, true); return; }
      if (consumeJustPressed(map, 'shot')) { performMove(player, 'air_shot', now, true); return; }
      if (consumeJustPressed(map, 'light')) { performMove(player, 'air_light', now, true); return; }
    }

    // S + ... (đỡ đứng + kỹ năng)
    if (inp.down) {
      // S + J: phá đỡ
      if (consumeJustPressed(map, 'light')) { performMove(player, 'guard_break', now, true); return; }

      // Secret skills: hold S/down + U/I/O
      if (consumeJustPressed(map, 'shot')) { performMove(player, 'fire_punch', now, true); return; }
      if (consumeJustPressed(map, 'heavy_skill')) { performMove(player, 'thunder_slash', now, true); return; }
      if (consumeJustPressed(map, 'combo')) { performMove(player, 'storm_ult', now, true); return; }
    }

    // O = combo finisher only
    if (consumeJustPressed(map, 'combo')) {
      const finisher = pickComboFinisher(player, now);
      if (finisher) performMove(player, finisher, now, true);
      return;
    }

    if (consumeJustPressed(map, 'heavy_skill')) { performBowVolley(player, now); return; }
    if (consumeJustPressed(map, 'shot')) { performMove(player, 'shot', now, false); return; }
    if (consumeJustPressed(map, 'dash')) { performMove(player, 'dash', now, false); return; }
    if (consumeJustPressed(map, 'light')) { performMove(player, 'light', now, false); return; }
  }

  // Chiêu I: bấm I -> đứng khựng 0.2s chuẩn bị rồi mới nhả cung bắn.
  // Bấm I thêm trong lúc đang chuẩn bị để nạp thêm 1 mũi tên (tối đa 3).
  // Mỗi lần bấm thêm sẽ làm mới 0.2s chuẩn bị; hết 0.2s thì bắn toàn bộ mũi
  // đã nạp CÙNG LÚC, mỗi mũi 77 sát thương và cộng dồn khi trúng.
  function performBowVolley(player, now) {
    if (game.roundOver || player.dead) return false;
    const move = window.ArenaSkills.getMove('heavy_skill');
    if (!move) return false;

    const count = player.bowVolleyCount || 0;
    const inPrep = (player.bowVolleyUntil || 0) > now
      && count > 0
      && count < 3
      && !player._bowFired
      && player.action === move;

    if (inPrep) {
      // Nạp thêm mũi tên vào cung, không trừ thêm nộ, làm mới 0.2s chuẩn bị.
      player.bowVolleyCount = count + 1;
      player.bowVolleyUntil = now + 200;
      player.actionTime = 0;
      player.actionHasHit = false;
      game.shake = Math.max(game.shake, 3);
      return true;
    }

    // Bắt đầu volley mới: cần đủ nộ 100 và không vướng hồi chiêu.
    if (!window.ArenaCharacter.startMove(player, move, now)) return false;
    player.bowVolleyCount = 1;
    player.bowVolleyUntil = now + 200;
    player._bowFired = false;
    player._projectileSpawned = true;
    spawnCastEffect(player, move);
    game.shake = Math.max(game.shake, 6);
    game.hitStop = Math.max(game.hitStop, 30);
    return true;
  }

  function performMove(player, moveId, now, showName) {
    if (game.roundOver || player.dead) return false;
    const move = window.ArenaSkills.getMove(moveId);
    if (!move) return false;
    const ok = window.ArenaCharacter.startMove(player, move, now);
    if (ok) {
      if (move.projectile) player._projectileSpawned = false;
      // Bot/AI dùng đúng chiêu I: luôn bắn 1 mũi (không cộng volley).
      if (move.id === 'heavy_skill') {
        player.bowVolleyCount = 1;
        player._bowFired = false;
        player._projectileSpawned = true;
      }
      // Không hiện tên chiêu nữa (theo yêu cầu) - chỉ giữ message cho trạng thái như CHOÁNG/PHÁ GIÁP
      spawnCastEffect(player, move);
      // extra flair for big moves
      if (move.super) {
        game.shake = Math.max(game.shake, 8);
        game.hitStop = Math.max(game.hitStop, 40);
      }
    }
    return ok;
  }

  function endRound(winner) {
    if (game.roundOver) return;
    game.roundOver = true;
    game.koPending = false;
    game.projectiles = [];
    game.roundOverTimer = 2.6;
    game.winner = winner ? winner.id : null;
    const p1 = game.players[0];
    const p2 = game.players[1];
    // Chốt thanh nộ ngay khi hiệp kết thúc để giữ nguyên sang hiệp sau.
    game.roundEndEnergy = { p1: p1.energy, p2: p2.energy };
    if (!winner) {
      p1.wins += 1; p2.wins += 1;
      game.roundResultsP1.push('draw');
      game.roundResultsP2.push('draw');
      // hoa: them 1 o den nua (toi da 5 de tranh vo han)
      game.roundSlots = Math.min(5, (game.roundSlots || 3) + 1);
      game.message = 'DRAW';
      game.messageTime = 1.8;
      game.koPause = 0;
      game.koSlowmo = 0;
      game.koFocusId = null;
    } else if (winner.id === p1.id) {
      p1.wins += 1;
      game.roundResultsP1.push('win');
      game.roundResultsP2.push('lose');
      game.message = 'WINNER';
      game.messageTime = 2.2;
      game.koPause = 0.5;
      game.koSlowmo = 1.2;
      game.koFocusId = p1.id;
    } else {
      p2.wins += 1;
      game.roundResultsP1.push('lose');
      game.roundResultsP2.push('win');
      game.message = 'WINNER';
      game.messageTime = 2.2;
      game.koPause = 0.5;
      game.koSlowmo = 1.2;
      game.koFocusId = p2.id;
    }

    if (game.roundResultsP1.length >= 2 && game.roundResultsP1.slice(-2).every(result => result === 'win')) {
      game.matchWinner = p1.id;
    } else if (game.roundResultsP2.length >= 2 && game.roundResultsP2.slice(-2).every(result => result === 'win')) {
      game.matchWinner = p2.id;
    }
  }

  function startKoSequence() {
    const fallen = game.players.find(function (player) { return player.koInProgress; });
    if (!fallen) return false;
    game.koPending = true;
    game.koFocusId = fallen.id;
    game.projectiles = [];
    return true;
  }

  // --- Round logic ---
  function updateRound(dt, now) {
    const p1 = game.players[0];
    const p2 = game.players[1];

    if (game.koPending) {
      if (p1.koInProgress || p2.koInProgress) return;
      game.koPending = false;
    }

    if (p1.dead || p2.dead) {
      // wait for round over to resolve
    }

    if (!game.roundOver) {
      if (game.preFightTimer <= 0) {
        if (!config.infiniteTime) {
          game.roundTimer -= dt / 1000;
          if (game.roundTimer <= 0) {
            game.roundTimer = 0;
            if (p1.hp === p2.hp) endRound(null);
            else endRound(p1.hp > p2.hp ? p1 : p2);
          }
        } else {
          game.roundTimer = 99;
        }
      }
    }

    if (!game.roundOver) {
      if (p1.dead && p2.dead) endRound(null);
      else if (p2.dead) endRound(p1);
      else if (p1.dead) endRound(p2);
    } else {
      game.roundOverTimer -= dt / 1000;
      if (game.roundOverTimer <= 0) {
        const played = Math.max(game.roundResultsP1.length, game.roundResultsP2.length);
        const slots = game.roundSlots || 3;
        const allFilled = played >= slots;

        if (game.matchWinner || allFilled) {
          resetRound(true);
          showLobby(true);
          game.message = '';
          game.messageTime = 0;
          showMatchEndScreen(true);
          return;
        } else {
          game.round += 1;
          resetRound(false);
        }
      }
    }
  }

  function drawHUD(ctx) {
    const p1 = game.players[0];
    const p2 = game.players[1];

    // names
    ctx.font = 'bold 16px "Segoe UI", sans-serif';
    ctx.textBaseline = 'top';
    ctx.fillStyle = '#c084fc';
    ctx.textAlign = 'left';
    ctx.fillText('P1 - SHADOW', 30, 16);
    ctx.fillStyle = '#ffb0b8';
    ctx.textAlign = 'right';
    ctx.fillText((p2.isBot ? 'P2 - BOT (ĐỎ)' : 'P2 - FIRE'), W - 30, 16);

    // health bars
    drawBar(ctx, 30, 38, 360, 22, p1.hp / p1.maxHp, '#2b3440', '#49d17d', '#2a8f55');
    drawBar(ctx, W - 30 - 360, 38, 360, 22, p2.hp / p2.maxHp, '#2b3440', '#ff7a86', '#b84a55');

    // hp text
    ctx.font = 'bold 13px Consolas, monospace';
    ctx.fillStyle = '#fff';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(Math.ceil(p1.hp) + ' / ' + p1.maxHp, 30 + 180, 49);
    ctx.fillText(Math.ceil(p2.hp) + ' / ' + p2.maxHp, W - 30 - 180, 49);

    // Round markers under both health bars.
    drawRoundScore(ctx, 30, 62, game.roundResultsP1 || [], game.roundSlots || 3);
    const roundSlots = game.roundSlots || 3;
    const roundScoreWidth = roundSlots * 14 + (roundSlots - 1) * 6;
    drawRoundScore(ctx, W - 30 - roundScoreWidth, 62, game.roundResultsP2 || [], roundSlots);

    // energy bars (3 tang, cong don)
    drawEnergyBar(ctx, 30, 82, 260, 10, p1.energy, p1.maxEnergy, 'left');
    drawEnergyBar(ctx, W - 30 - 260, 82, 260, 10, p2.energy, p2.maxEnergy, 'right');

    ctx.font = '10px Consolas, monospace';
    ctx.fillStyle = '#cfd6e6';
    ctx.textBaseline = 'top';
    ctx.textAlign = 'left';
    ctx.fillText('NANG LUONG (3 TANG)', 30, 94);
    ctx.textAlign = 'right';
    ctx.fillText('NANG LUONG (3 TANG)', W - 30, 94);

    // guard bars (giap)
    drawGuardBar(ctx, 30, 108, 180, 12, p1.guard, p1.guardMax, 'left');
    drawGuardBar(ctx, W - 30 - 180, 108, 180, 12, p2.guard, p2.guardMax, 'right');
    ctx.font = '10px Consolas, monospace';
    ctx.fillStyle = '#b8becd';
    ctx.textBaseline = 'top';
    ctx.textAlign = 'left';
    ctx.fillText('GIAP (DO)', 30, 122);
    ctx.textAlign = 'right';
    ctx.fillText('GIAP (DO)', W - 30, 122);

    // combo hien khi danh dinh 3 lan+ (hieu ung lua) duoi thanh giap (cua nguoi thuc hien)
    drawComboFlame(ctx, p1, 30, 138, 'left');
    drawComboFlame(ctx, p2, W - 30, 138, 'right');

    // timer (an so vong choi)
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#1a1f2e';
    roundRect(ctx, W / 2 - 36, 22, 72, 46, 8);
    ctx.fill();
    ctx.strokeStyle = '#f2c14e';
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.fillStyle = game.roundTimer <= 10 ? '#ff8080' : '#ffe28a';
    ctx.font = 'bold 28px Consolas, monospace';
    ctx.fillText(String(Math.ceil(game.roundTimer)), W / 2, 46);

    // (da bo o diem duoi khung thoi gian)

    // combo indicator
    drawComboIndicator(ctx, p1, 30, 110, 'left');
    drawComboIndicator(ctx, p2, W - 30, 110, 'right');

    // bottom hint
    ctx.textAlign = 'center';
    ctx.textBaseline = 'bottom';
    ctx.font = '12px "Segoe UI", sans-serif';
    ctx.fillStyle = 'rgba(255,255,255,0.55)';
    ctx.fillText('ESC: Sảnh chờ  |  S: Đỡ  |  S+J: Phá đỡ  |  W+J/U/I: Đánh lên  |  S+U/I/O: Bí kỹ', W / 2, H - 8);
  }

  function drawComboIndicator(ctx, p, x, y, align) {
    // Đã bỏ hiển thị tên chiêu/combo theo yêu cầu
    return;
  }

  function drawComboFlame(ctx, p, x, y, align) {
    const hits = p.comboHits || 0;
    if (hits < 3) return;
    const text = 'COMBO x' + hits;
    ctx.save();
    ctx.font = 'bold 16px "Segoe UI", sans-serif';
    ctx.textBaseline = 'top';
    ctx.textAlign = align === 'right' ? 'right' : 'left';
    const t = (typeof performance !== 'undefined' ? performance.now() : Date.now()) * 0.01;
    const flicker = 0.6 + 0.4 * Math.sin(t * 1.7);

    // glow layers
    ctx.shadowColor = 'rgba(255,120,20,0.95)';
    ctx.shadowBlur = 18;
    ctx.fillStyle = 'rgba(255,80,10,' + (0.35 + flicker*0.25) + ')';
    ctx.fillText(text, x, y);

    ctx.shadowColor = 'rgba(255,210,60,0.95)';
    ctx.shadowBlur = 10;
    ctx.fillStyle = '#ffcc55';
    ctx.fillText(text, x, y);

    ctx.shadowBlur = 0;
    ctx.fillStyle = '#fff2b0';
    ctx.fillText(text, x, y);

    // little flames above text
    const dir = align === 'right' ? -1 : 1;
    const baseX = align === 'right' ? x - 58 : x + 8;
    for (let i=0;i<5;i++) {
      const fx = baseX + i*12*dir;
      const fy = y + 18 + Math.sin(t*2 + i)*2;
      const h = 7 + (i%2)*3 + flicker*4;
      ctx.fillStyle = i%2 ? 'rgba(255,170,40,0.9)' : 'rgba(255,90,20,0.9)';
      ctx.beginPath();
      ctx.moveTo(fx, fy);
      ctx.quadraticCurveTo(fx-4, fy-h*0.5, fx, fy-h);
      ctx.quadraticCurveTo(fx+4, fy-h*0.5, fx, fy);
      ctx.fill();
    }
    ctx.restore();
  }

  function drawSkillSlots(ctx, x, y, count, align) {
    const size = 16;
    const gap = 6;
    for (let i = 0; i < count; i++) {
      const sx = x + i * (size + gap);
      ctx.fillStyle = '#111319';
      roundRect(ctx, sx, y, size, size, 3);
      ctx.fill();
      ctx.strokeStyle = '#4a4f5e';
      ctx.lineWidth = 1;
      ctx.stroke();
    }
  }

  function drawEnergyBar(ctx, x, y, w, h, energy, maxEnergy, align) {
    const total = Math.max(1, maxEnergy || 300);
    const perTier = total / 3;
    const colors = ['#39d96a', '#f2c94c', '#eb5757']; // tang 1 xanh la, tang 2 vang, tang 3 do
    // background
    ctx.fillStyle = '#1e2430';
    roundRect(ctx, x, y, w, h, 4);
    ctx.fill();

    // cong don theo tung tang
    for (let tier = 0; tier < 3; tier++) {
      const tierStart = tier * perTier;
      const filled = clamp01((energy - tierStart) / perTier);
      if (filled <= 0) continue;
      const segX = x + (tier * w / 3);
      const segW = (w / 3) * filled;
      ctx.save();
      roundRect(ctx, x, y, w, h, 4);
      ctx.clip();
      ctx.fillStyle = colors[tier];
      ctx.globalAlpha = 0.95;
      ctx.fillRect(segX, y + 1, segW, h - 2);
      ctx.restore();
    }

    // tier separators (3 tang)
    ctx.strokeStyle = 'rgba(255,255,255,0.45)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(x + w/3, y); ctx.lineTo(x + w/3, y+h);
    ctx.moveTo(x + (2*w/3), y); ctx.lineTo(x + (2*w/3), y+h);
    ctx.stroke();

    ctx.strokeStyle = 'rgba(255,255,255,0.25)';
    ctx.lineWidth = 1;
    roundRect(ctx, x, y, w, h, 4);
    ctx.stroke();

    // text
    ctx.font = '9px Consolas, monospace';
    ctx.fillStyle = '#eef6ff';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(Math.floor(energy) + '/' + Math.floor(total), x + w/2, y + h/2 + 0.5);
  }

  function drawRoundScore(ctx, x, y, p1Results, slots) {
    const box = 14;
    const gap = 6;
    for (let i = 0; i < slots; i++) {
      const r = p1Results[i]; // win/lose/draw/undefined
      let c = '#111319'; // o den trong
      if (r === 'win' || r === 'draw') c = '#2f8cff';
      else if (r === 'lose') c = '#e05252';
      const sx = x + i * (box + gap);
      ctx.fillStyle = c;
      roundRect(ctx, sx, y, box, box, 3);
      ctx.fill();
      ctx.strokeStyle = '#4a4f5e';
      ctx.lineWidth = 1;
      ctx.stroke();
    }
  }

  function drawBar(ctx, x, y, w, h, ratio, bg, c1, c2) {
    ratio = clamp01(ratio);
    ctx.fillStyle = bg;
    roundRect(ctx, x, y, w, h, 4);
    ctx.fill();
    if (ratio > 0) {
      const g = ctx.createLinearGradient(x, y, x, y + h);
      g.addColorStop(0, c1);
      g.addColorStop(1, c2);
      ctx.fillStyle = g;
      roundRect(ctx, x, y, w * ratio, h, 4);
      ctx.fill();
    }
    ctx.strokeStyle = 'rgba(255,255,255,0.25)';
    ctx.lineWidth = 1;
    roundRect(ctx, x, y, w, h, 4);
    ctx.stroke();
  }

  function drawGuardBar(ctx, x, y, w, h, value, max, align) {
    const segs = max || 6;
    const gap = 4;
    const segW = (w - gap * (segs - 1)) / segs;
    for (let i = 0; i < segs; i++) {
      const sx = x + i * (segW + gap);
      const filled = i < value;
      ctx.fillStyle = filled ? '#9a9a9a' : '#2a2d36';
      roundRect(ctx, sx, y, segW, h, 3);
      ctx.fill();
      ctx.strokeStyle = filled ? '#d0d0d0' : '#4a4f5e';
      ctx.lineWidth = 1;
      ctx.stroke();
      if (filled) {
        ctx.fillStyle = 'rgba(255,255,255,0.18)';
        ctx.fillRect(sx + 2, y + 2, segW - 4, 3);
      }
    }
  }

  function drawCenterMessage(ctx) {
    if (game.messageTime <= 0 || !game.message) return;
    const a = clamp01(Math.min(1, game.messageTime / 0.3));
    ctx.save();
    ctx.globalAlpha = a;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    const isWinnerMsg = game.roundOver && game.message === 'WINNER';
    const isDrawMsg = game.roundOver && game.message === 'DRAW';
    if (isWinnerMsg || isDrawMsg) {
      const label = isDrawMsg ? 'DRAW' : 'WINNER';
      ctx.font = 'bold 72px "Segoe UI", sans-serif';
      ctx.fillStyle = '#000';
      ctx.fillText(label, W / 2 + 3, H / 2 - 30 + 3);
      ctx.fillStyle = isDrawMsg ? '#9fd3ff' : '#ffe36b';
      ctx.fillText(label, W / 2, H / 2 - 30);
      ctx.font = 'bold 24px "Segoe UI", sans-serif';
      ctx.fillStyle = '#ffffff';
      if (isWinnerMsg) {
        const winner = game.players.find(p => p.id === game.winner);
        ctx.fillText(winner ? winner.name : '', W / 2, H / 2 + 24);
      }
    } else {
      ctx.font = 'bold 48px "Segoe UI", sans-serif';
      ctx.fillStyle = '#000';
      ctx.fillText(game.message, W / 2 + 2, H / 2 - 40 + 2);
      ctx.fillStyle = '#ffe28a';
      ctx.fillText(game.message, W / 2, H / 2 - 40);
      if (game.roundOver) {
        ctx.font = '20px "Segoe UI", sans-serif';
        ctx.fillStyle = '#fff';
        ctx.fillText(game.matchWinner ? 'Hai hiệp thắng liên tiếp - về sảnh chờ' : 'Vong tiep theo...', W / 2, H / 2 + 6);
      }
    }
    ctx.restore();
  }

  // --- Main loop ---
  let lastTime = 0;
  const botController = window.ArenaBot ? window.ArenaBot.createBot() : null;

  function frame(ts) {
    requestAnimationFrame(frame);
    if (!lastTime) { lastTime = ts; return; }
    let dt = Math.min(50, ts - lastTime); // cap delta
    lastTime = ts;
    const now = ts;

    if (game.escapePaused) {
      render(ts);
      for (const k in justPressed) justPressed[k] = false;
      return;
    }

    // hit stop
    if (game.hitStop > 0) {
      game.hitStop -= dt;
      updateCamera(dt);
      render(ts);
      return;
    }

    // KO cinematic: dung 0.5s roi quay cham don danh cuoi + zoom vao winner
    if (game.koPause > 0) {
      game.koPause = Math.max(0, game.koPause - dt / 1000);
      updateCamera(dt);
      updateParticles(dt);
      render(ts);
      // clear justPressed flags (consumed or not)
      for (const k in justPressed) justPressed[k] = false;
      return;
    }
    if (game.koSlowmo > 0) {
      game.koSlowmo = Math.max(0, game.koSlowmo - dt / 1000);
      dt = dt * 0.25; // quay cham
      // van cho round timer xu ly tiep
    }

    // message timer
    if (game.messageTime > 0 && game.messageTime < 900) game.messageTime -= dt / 1000;

    // read inputs and trigger actions (edge-triggered)
    const p1 = game.players[0];
    const p2 = game.players[1];
    let in1 = emptyInput();
    let in2 = emptyInput();

    // 3s chuẩn bị trước khi bắt đầu hiệp
    if (!game.inLobby && !game.roundOver && !game.koPending && game.preFightTimer > 0) {
      game.preFightTimer = Math.max(0, game.preFightTimer - dt / 1000);
      const sec = Math.ceil(game.preFightTimer);
      if (game.preFightTimer > 0) {
        game.message = String(sec);
        game.messageTime = 0.2;
      } else {
        game.message = 'CHIẾN!';
        game.messageTime = 0.8;
      }
    }

    if (!game.inLobby && !game.roundOver && !game.koPending && game.preFightTimer <= 0) {
      in1 = readInput(P1_MAP);
      if (window.ArenaCharacter.canAct(p1)) {
        if (in1.left && !in1.right) p1.facing = -1;
        else if (in1.right && !in1.left) p1.facing = 1;
      }
      tryActions(p1, P1_MAP, now);

      if (p2.isBot && botController) {
        in2 = window.ArenaBot.update(botController, p2, p1, dt);
        if (window.ArenaCharacter.canAct(p2)) {
          if (in2.left && !in2.right) p2.facing = -1;
          else if (in2.right && !in2.left) p2.facing = 1;
        }
      } else {
        in2 = readInput(P2_MAP);
        if (window.ArenaCharacter.canAct(p2)) {
          if (in2.left && !in2.right) p2.facing = -1;
          else if (in2.right && !in2.left) p2.facing = 1;
        }
        tryActions(p2, P2_MAP, now);
      }
    } else if (!game.inLobby && game.roundOver) {
      // allow no control during KO pause
      in1 = emptyInput();
      in2 = emptyInput();
    } else {
      // lobby / countdown: keep players idle
      in1 = emptyInput();
      in2 = emptyInput();
    }

    // update players
    const platforms = (window.ArenaBackground && window.ArenaBackground.getPlatforms) ? window.ArenaBackground.getPlatforms() : [];
    const world = { groundY: GROUND_Y, width: WORLD_W, platforms: platforms };
    window.ArenaCharacter.update(p1, dt, in1, world, now);
    window.ArenaCharacter.update(p2, dt, in2, world, now);

    // face each other when idle
    autoFace(p1, p2);

    if (!game.inLobby) {
      if (!game.koPending) {
        handleAttacks(now, dt);
        if (!startKoSequence()) {
          updateProjectiles(dt);
          startKoSequence();
        }
      }
      updateParticles(dt);
      updateRound(dt, now);
    } else {
      // light idle particles cleanup
      updateParticles(dt);
    }

    updateCamera(dt);

    // clear justPressed flags (consumed or not)
    for (const k in justPressed) justPressed[k] = false;

    render(ts);
  }

  function autoFace(p1, p2) {
    // Giữ hướng mặt theo nút di chuyển (A/D hoặc mũi tên). Không tự xoay theo đối thủ.
  }

  function updateCamera(dt) {
    const p1 = game.players[0];
    const p2 = game.players[1];
    const cam = game.camera;
    if (!p1 || !p2) return;

    const c1x = p1.x + p1.w / 2;
    const c1y = p1.y + p1.h / 2;
    const c2x = p2.x + p2.w / 2;
    const c2y = p2.y + p2.h / 2;

    // KO/Winner cinematic: zoom vao nhan vat thang
    const focus = (game.koFocusId && (game.roundOver || game.koPending || game.koPause > 0 || game.koSlowmo > 0))
      ? (game.koFocusId === p1.id ? p1 : p2)
      : null;

    let midX, midY, targetScale;
    if (focus) {
      midX = focus.x + focus.w / 2;
      midY = (focus.y + focus.h / 2) - 20;
      targetScale = 1.85; // zoom gan nhan vat winner
    } else {
      midX = (c1x + c2x) / 2;
      const playerMidY = ((c1y + c2y) / 2);
      const sceneMidY = GROUND_Y - 120; // can bang troi/dat
      midY = playerMidY * 0.45 + sceneMidY * 0.55;

      const dx = Math.abs(c1x - c2x);
      const dy = Math.abs(c1y - c2y);
      const padX = 200;
      const padY = 180;
      const neededW = dx + padX * 2;
      const neededH = dy + padY * 2;
      const scaleX = VIEW_W / Math.max(420, neededW);
      const scaleY = VIEW_H / Math.max(260, neededH);
      targetScale = Math.min(scaleX, scaleY);
      targetScale = Math.max(0.6, Math.min(1.45, targetScale));
    }

    const viewW = VIEW_W / targetScale;
    const viewH = VIEW_H / targetScale;
    let targetX = midX - viewW / 2;
    let targetY = midY - viewH / 2;

    // Clamp camera to world bounds
    targetX = Math.max(0, Math.min(WORLD_W - viewW, targetX));
    targetY = Math.max(-40, Math.min(WORLD_H - viewH, targetY));

    // Smooth follow (nhanh hon khi zoom winner)
    const k = 1 - Math.pow(focus ? 0.82 : 0.88, dt / 16.666);
    cam.scale += (targetScale - cam.scale) * k;
    cam.x += (targetX - cam.x) * k;
    cam.y += (targetY - cam.y) * k;
  }

  function render(ts) {
    const cam = game.camera;
    ctx.save();
    // screen shake
    let sx = 0, sy = 0;
    if (game.shake > 0) {
      sx = (Math.random() - 0.5) * game.shake;
      sy = (Math.random() - 0.5) * game.shake;
      game.shake *= 0.85;
      if (game.shake < 0.5) game.shake = 0;
    }

    // world (camera)
    ctx.save();
    ctx.translate(-cam.x * cam.scale + sx, -cam.y * cam.scale + sy);
    ctx.scale(cam.scale, cam.scale);

    window.ArenaBackground.draw(ctx, ts);
    drawProjectiles(ctx);
    // draw players (further back first)
    const p1 = game.players[0];
    const p2 = game.players[1];
    if (p1.y <= p2.y) { window.ArenaCharacter.draw(ctx, p1, ts); window.ArenaCharacter.draw(ctx, p2, ts); }
    else { window.ArenaCharacter.draw(ctx, p2, ts); window.ArenaCharacter.draw(ctx, p1, ts); }
    drawParticles(ctx);
    ctx.restore();

    // HUD in screen space
    drawHUD(ctx);
    drawCenterMessage(ctx);

    ctx.restore();
  }

  // --- Buttons / Menu wiring ---
  document.getElementById('btn-save').addEventListener('click', function () {
    const r = window.ArenaSave.save(game);
    showToast(r.ok ? 'Đã lưu trận!' : ('Lỗi lưu: ' + r.error));
  });
  document.getElementById('btn-load').addEventListener('click', function () {
    const r = window.ArenaSave.load(game);
    if (r.ok) {
      if (r.state && r.state.mode) setMode(r.state.mode);
      else setMode(game.players[1].isBot ? 'bot' : 'human');
      showLobby(false);
      updateModeUI();
      showToast('Đã tải bản lưu!');
      game.message = 'ĐÃ TẢI TRẬN';
      game.messageTime = 1.2;
    } else {
      showToast(r.error);
    }
  });
  document.getElementById('btn-reset').addEventListener('click', function () {
    resetRound(true);
    if (game.inLobby) showLobby(false);
    showToast('Đã bắt đầu lại!');
  });
  document.getElementById('btn-lobby').addEventListener('click', function () {
    resetRound(true);
    showLobby(true);
    for (const k in keys) keys[k] = false;
  });
  document.getElementById('btn-exit').addEventListener('click', function () { exitToLobby(); });

  // Menu bar toggles
  function openBar(name) {
    document.querySelectorAll('.menu-bar').forEach(b => b.classList.remove('open'));
    const bar = document.getElementById('bar-' + name);
    if (bar) bar.classList.add('open');
  }
  document.querySelectorAll('[data-toggle]').forEach(btn => {
    btn.addEventListener('click', function () {
      const name = btn.getAttribute('data-toggle');
      const bar = document.getElementById('bar-' + name);
      if (!bar) return;
      const isOpen = bar.classList.contains('open');
      document.querySelectorAll('.menu-bar').forEach(b => b.classList.remove('open'));
      if (!isOpen) bar.classList.add('open');
    });
  });
  // default open bot
  openBar('bot');

  // Difficulty
  function setDifficulty(diff) {
    config.botDifficulty = diff;
    document.querySelectorAll('.diff-btn').forEach(b => b.classList.toggle('active', b.dataset.diff === diff));
    if (botController && window.ArenaBot && window.ArenaBot.setDifficulty) window.ArenaBot.setDifficulty(botController, diff);
    updateModeUI();
  }
  document.querySelectorAll('.diff-btn').forEach(btn => {
    btn.addEventListener('click', function(){ setDifficulty(btn.dataset.diff); });
  });

  // Start buttons
  document.getElementById('btn-start-bot').addEventListener('click', function(){ startMatch('bot'); });
  document.getElementById('btn-start-pvp').addEventListener('click', function(){ startMatch('human'); });
  document.getElementById('btn-match-continue').addEventListener('click', function () {
    if (game.escapePaused) resumeMatch();
    else startMatch(game.mode);
  });
  document.getElementById('btn-match-home').addEventListener('click', function () {
    returnToMainMenu();
  });

  // Settings: volume
  const vol = document.getElementById('opt-volume');
  const volVal = document.getElementById('opt-volume-val');
  vol.addEventListener('input', function(){ config.volume = (+vol.value)/100; volVal.textContent = vol.value + '%'; });
  document.getElementById('opt-sfx').addEventListener('change', function(e){ config.sfx = e.target.checked; });

  // Keybind capture (P1)
  let capturingBind = null;
  function syncBindingInputs() {
    document.querySelectorAll('.keybind-input').forEach(inp => {
      const k = inp.dataset.bind;
      if (k && p1Bindings[k]) inp.value = keyLabel(p1Bindings[k]);
    });
  }
  document.querySelectorAll('.keybind-input').forEach(inp => {
    inp.addEventListener('focus', function(){ capturingBind = inp.dataset.bind; inp.classList.add('capturing'); inp.value = '...'; });
    inp.addEventListener('blur', function(){ inp.classList.remove('capturing'); capturingBind = null; syncBindingInputs(); });
    inp.addEventListener('keydown', function(e){
      e.preventDefault();
      e.stopPropagation();
      if (!capturingBind) return;
      if (e.code === 'Escape') { inp.blur(); return; }
      p1Bindings[capturingBind] = e.code;
      P1_MAP = buildP1Map(p1Bindings);
      inp.value = keyLabel(e.code);
      capturingBind = null;
      inp.classList.remove('capturing');
      inp.blur();
    });
  });
  document.getElementById('btn-save-bindings').addEventListener('click', function(){
    P1_MAP = buildP1Map(p1Bindings);
    saveBindings();
    showToast('Đã lưu gán phím P1');
  });
  document.getElementById('btn-reset-bindings').addEventListener('click', function(){
    resetBindings();
    showToast('Đã đặt lại phím mặc định');
  });

  // Custom match options
  document.getElementById('opt-inf-hp').addEventListener('change', function(e){ config.infiniteHp = e.target.checked; updateModeUI(); });
  document.getElementById('opt-inf-time').addEventListener('change', function(e){ config.infiniteTime = e.target.checked; updateModeUI(); });
  document.querySelectorAll('.bg-pick').forEach(btn => {
    btn.addEventListener('click', function(){
      config.bg = btn.dataset.bg || 'forest';
      document.querySelectorAll('.bg-pick').forEach(b => b.classList.toggle('active', b === btn));
      if (window.ArenaBackground && window.ArenaBackground.setTheme) window.ArenaBackground.setTheme(config.bg);
      updateModeUI();
    });
  });

  // Lobby animated background
  const lobbyBg = document.getElementById('lobby-bg');
  let lobbyLast = 0;
  function lobbyLoop(ts){
    requestAnimationFrame(lobbyLoop);
    if (!game.inLobby) { lobbyLast = ts; return; }
    if (!lobbyLast) lobbyLast = ts;
    const dt = Math.min(50, ts - lobbyLast);
    lobbyLast = ts;
    if (lobbyBg && window.ArenaBackground && window.ArenaBackground.drawLobbyBg) {
      // keep canvas sized to element
      const r = lobbyBg.getBoundingClientRect();
      const w = Math.max(800, Math.floor(r.width));
      const h = Math.max(500, Math.floor(r.height));
      if (lobbyBg.width !== w || lobbyBg.height !== h) { lobbyBg.width = w; lobbyBg.height = h; }
      window.ArenaBackground.drawLobbyBg(lobbyBg, dt);
    }
  }
  requestAnimationFrame(lobbyLoop);

  // --- Boot ---
  spawnPlayers('bot');
  resetRound(true);
  // center camera on original arena
  game.camera.x = SIDE_PAD;
  game.camera.y = 0;
  game.camera.scale = 1;
  setMode('bot');
  setDifficulty(config.botDifficulty);
  syncBindingInputs();
  updateModeUI();
  showLobby(true);
  requestAnimationFrame(frame);

  // expose for debugging / bot
  window.ArenaGame = game;
  window.ArenaGameApi = {
    performMove: performMove,
    getNow: function () { return performance.now(); }
  };
})();

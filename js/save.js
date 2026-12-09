// save.js - luu / tai tran dau (localStorage)
(function () {
  const KEY = 'arena_pvp_save_v1';

  function getState(game) {
    const p1 = game.players[0];
    const p2 = game.players[1];
    function pack(p) {
      return {
        x: p.x, y: p.y, vx: p.vx, vy: p.vy,
        facing: p.facing,
        hp: p.hp, energy: p.energy,
        wins: p.wins,
        dead: p.dead,
        hitstun: p.hitstun
      };
    }
    return {
      version: 1,
      savedAt: new Date().toISOString(),
      round: game.round,
      roundTimer: game.roundTimer,
      roundOver: game.roundOver,
      roundOverTimer: game.roundOverTimer,
      winner: game.winner,
      mode: game.mode || (p2.isBot ? 'bot' : 'human'),
      p1: pack(p1),
      p2: pack(p2)
    };
  }

  function applyState(game, state) {
    if (!state || !state.p1 || !state.p2) return false;
    const p1 = game.players[0];
    const p2 = game.players[1];
    function unpack(p, s) {
      p.x = Number(s.x) || p.x;
      p.y = Number(s.y) || p.y;
      p.vx = Number(s.vx) || 0;
      p.vy = Number(s.vy) || 0;
      p.facing = s.facing === -1 ? -1 : 1;
      p.hp = Math.max(0, Math.min(p.maxHp, Number(s.hp)));
      p.energy = Math.max(0, Math.min(p.maxEnergy, Number(s.energy)));
      p.wins = Number(s.wins) || 0;
      p.dead = !!s.dead;
      p.hitstun = Number(s.hitstun) || 0;
      p.action = null;
      p.actionTime = 0;
      p.actionHasHit = false;
      p.cooldowns = {};
      p.comboBuffer = [];
      p.blocking = false;
      p.charging = false;
      p.flash = 0;
      p.invuln = 0;
    }
    unpack(p1, state.p1);
    unpack(p2, state.p2);
    game.round = Number(state.round) || 1;
    game.roundTimer = Number(state.roundTimer) || 99;
    game.roundOver = !!state.roundOver;
    game.roundOverTimer = Number(state.roundOverTimer) || 0;
    game.winner = state.winner || null;
    if (state.mode === 'bot' || state.mode === 'human') {
      game.mode = state.mode;
    }
    return true;
  }

  function save(game) {
    try {
      const state = getState(game);
      localStorage.setItem(KEY, JSON.stringify(state));
      return { ok: true, savedAt: state.savedAt };
    } catch (e) {
      return { ok: false, error: String(e) };
    }
  }

  function load(game) {
    try {
      const raw = localStorage.getItem(KEY);
      if (!raw) return { ok: false, error: 'Chưa có bản lưu nào.' };
      const state = JSON.parse(raw);
      const applied = applyState(game, state);
      if (!applied) return { ok: false, error: 'Bản lưu bị lỗi.' };
      return { ok: true, savedAt: state.savedAt, state: state };
    } catch (e) {
      return { ok: false, error: 'Không đọc được bản lưu.' };
    }
  }

  function clear() {
    try { localStorage.removeItem(KEY); } catch (e) {}
  }

  window.ArenaSave = {
    save: save,
    load: load,
    clear: clear,
    KEY: KEY
  };
})();

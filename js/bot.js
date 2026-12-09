// bot.js - AI cho P2, biết dùng kỹ năng và combo (có độ khó)
(function () {
  function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }

  const DIFFS = {
    easy:   { thinkMin: 260, thinkRand: 260, block: 0,    combo: 0,    chargeBelow: 0,   aggress: 0.55, queueDelay: 170, canBlock: false, canCharge: false },
    normal: { thinkMin: 90,  thinkRand: 120, block: 0.25, combo: 0.45, chargeBelow: 30,  aggress: 0.75, queueDelay: 90,  canBlock: true,  canCharge: true  },
    hard:   { thinkMin: 50,  thinkRand: 70,  block: 0.45, combo: 0.80, chargeBelow: 45,  aggress: 0.92, queueDelay: 55,  canBlock: true,  canCharge: true  },
    hell:   { thinkMin: 0,   thinkRand: 0,   block: 0.60, combo: 1,    chargeBelow: 200, aggress: 1.0,  queueDelay: 0,   canBlock: true,  canCharge: true  }
  };

  function createBot() {
    return {
      thinkCooldown: 0,
      comboQueue: [],
      queueTimer: 0,
      strafeDir: 1,
      strafeTimer: 0,
      feintTimer: 0,
      feinting: false,
      platformTargetX: null,
      platformTargetJump: false,
      difficulty: 'normal'
    };
  }

  function setDifficulty(bot, diff) {
    bot.difficulty = DIFFS[diff] ? diff : 'normal';
  }
  function getDifficulty(bot){ return bot.difficulty || 'normal'; }
  function cfg(bot){ return DIFFS[bot.difficulty] || DIFFS.normal; }

  function hasResources(p, moveId) {
    const m = window.ArenaSkills.getMove(moveId);
    if (!m) return false;
    if ((p.cooldowns[moveId] || 0) > 0) return false;
    let cost = m.energyCost || 0;
    if (m.consumeAllEnergy) cost = 1;
    if (m.requireFullEnergy) cost = p.maxEnergy || 300;
    if (p.energy < cost) return false;
    return true;
  }

  function canUse(p, moveId) {
    return hasResources(p, moveId) && window.ArenaCharacter.canAct(p);
  }

  function moveCategory(m) {
    return m && m.id === 'light' ? 'light' : 'skill';
  }

  // Kiểm tra đòn kế có thể "ngắt chiêu" (cancel) đòn hiện tại hay không,
  // khớp đúng luật cancel trong ArenaCharacter.startMove.
  function canCancelInto(p, moveId) {
    if (!p.action) return true;
    const cur = p.action;
    const next = window.ArenaSkills.getMove(moveId);
    if (!next) return false;
    const inRecovery = p.actionTime > (cur.activeEnd || 0);
    const a = moveCategory(cur);
    const b = moveCategory(next);
    const canCancelShot = cur.id === 'shot'
      && (moveId === 'light' || moveId === 'dash')
      && p.actionTime >= (cur.activeStart || 0);
    const canCancelDelayed = (cur.id === 'fire_punch' || cur.id === 'thunder_slash')
      && moveId !== cur.id
      && p.actionTime >= (cur.cancelAfter || 500);
    return canCancelShot || canCancelDelayed || (inRecovery && a !== b);
  }

  // Số đòn còn lại trước khi đối thủ bị choáng (giống công thức trong applyHit).
  function hitsToStun(me) {
    const comboBonus = Math.min(3, Math.floor((me.comboHits || 0) / 3));
    return Math.max(2, 5 - comboBonus);
  }

  function closeToStun(me, enemy) {
    const need = hitsToStun(me);
    return enemy.stun <= 0 && (enemy.hitsSinceStun || 0) >= Math.max(1, need - 1);
  }

  // Địa ngục: ngắt khung recovery của chiêu để nối đòn nhanh, dồn choáng.
  function tryHellCancel(bot, me, enemy, d) {
    if (!me.action) return false;
    const cur = me.action;
    const curCat = moveCategory(cur);
    // Chỉ ngắt sau khi đòn hiện tại đã qua hết khung active (không cắt mất sát thương).
    if (me.actionTime <= (cur.activeEnd || 0)) return false;

    const vulnerable = enemy.hitstun > 0 || enemy.stun > 0;
    const pressuringStun = closeToStun(me, enemy) && d < 140;
    // Chỉ ngắt khi có lý do: đối thủ đang khựng/sắp choáng và ở gần.
    if (!(vulnerable || pressuringStun) || d > 170) return false;

    let follow = null;
    if (curCat === 'skill') {
      // Chiêu -> đánh thường để có thể cancel ngay trong recovery.
      if (d <= 110 && hasResources(me, 'light')) follow = 'light';
    } else {
      // Đánh thường -> nối chiêu khác hệ, ưu tiên đòn nhanh/ít nội tại.
      const options = d <= 110
        ? ['guard_break', 'shot', 'air_light', 'heavy_skill']
        : ['shot', 'air_shot'];
      for (let i = 0; i < options.length; i++) {
        if (hasResources(me, options[i])) { follow = options[i]; break; }
      }
    }
    if (!follow || !canCancelInto(me, follow)) return false;
    const did = executeAction(me, follow);
    if (did) bot.queueTimer = 0;
    return did;
  }

  function dist(a, b) {
    return Math.abs((a.x + a.w / 2) - (b.x + b.w / 2));
  }

  function getCharacterPlatform(character, platforms) {
    const feet = character.y + character.h;
    return platforms.find(platform => {
      const overlapsX = character.x + character.w > platform.x &&
        character.x < platform.x + platform.w;
      if (!overlapsX) return false;
      if (character.onGround) return Math.abs(feet - platform.y) <= 12;
      return feet <= platform.y + 35 && feet >= platform.y - 170;
    }) || null;
  }

  function getHellPlatformRoute(bot, me, enemy) {
    const bg = window.ArenaBackground;
    if (!bg || !bg.getPlatforms) return null;
    const platforms = bg.getPlatforms();
    if (!platforms.length) return null;

    const enemyPlatform = getCharacterPlatform(enemy, platforms);
    const mePlatform = getCharacterPlatform(me, platforms);
    const enemyOnPlatform = !!enemyPlatform;
    const meOnTargetPlatform = !!enemyPlatform && mePlatform === enemyPlatform;

    if (!enemyPlatform || meOnTargetPlatform) {
      bot.platformTargetX = null;
      bot.platformTargetJump = false;
      return {
        enemyOnPlatform: enemyOnPlatform,
        meOnTargetPlatform: meOnTargetPlatform,
        targetX: null,
        shouldJump: false
      };
    }

    if (me.onGround || typeof bot.platformTargetX !== 'number') {
      const feet = me.y + me.h;
      const riseToTarget = feet - enemyPlatform.y;
      let target = null;
      if (riseToTarget > 20 && riseToTarget <= 170) {
        target = enemyPlatform;
      } else if (riseToTarget > 170) {
        const reachable = platforms.filter(platform => {
          const rise = feet - platform.y;
          return rise > 20 && rise <= 170;
        });
        const targetCenter = enemyPlatform.x + enemyPlatform.w / 2;
        const meCenter = me.x + me.w / 2;
        reachable.sort((a, b) =>
          Math.abs(a.x + a.w / 2 - targetCenter) * 2 +
          Math.abs(a.x + a.w / 2 - meCenter) -
          Math.abs(b.x + b.w / 2 - targetCenter) * 2 -
          Math.abs(b.x + b.w / 2 - meCenter)
        );
        target = reachable[0] || null;
      } else {
        const currentPlatform = me.onGround ? mePlatform : null;
        if (currentPlatform) {
          const movingRight = enemyPlatform.x + enemyPlatform.w / 2 > me.x + me.w / 2;
          bot.platformTargetX = movingRight
            ? currentPlatform.x + currentPlatform.w + me.w / 2 + 20
            : currentPlatform.x - me.w / 2 - 20;
          bot.platformTargetJump = false;
          return {
            enemyOnPlatform: true,
            meOnTargetPlatform: false,
            targetX: bot.platformTargetX,
            shouldJump: false
          };
        }
      }

      if (!target) {
        bot.platformTargetX = null;
        bot.platformTargetJump = false;
        return {
          enemyOnPlatform: true,
          meOnTargetPlatform: false,
          targetX: null,
          shouldJump: false
        };
      }

      let targetX = target.x + target.w / 2;
      bot.platformTargetJump = true;

      const currentPlatform = me.onGround ? mePlatform : null;
      if (currentPlatform && target.y < currentPlatform.y) {
        const movingRight = target.x + target.w / 2 > currentPlatform.x + currentPlatform.w / 2;
        const stageX = currentPlatform.x + (movingRight ? currentPlatform.w - 10 : 10);
        const landingX = movingRight ? target.x + 10 : target.x + target.w - 10;
        if (Math.abs((me.x + me.w / 2) - stageX) > 24) {
          targetX = stageX;
          bot.platformTargetJump = false;
        } else {
          targetX = landingX;
        }
      }

      bot.platformTargetX = targetX;
    }

    return {
      enemyOnPlatform: true,
      meOnTargetPlatform: false,
      targetX: bot.platformTargetX,
      shouldJump: bot.platformTargetJump
    };
  }

  function canChainTwoLights(me) {
    return (me.lightAttackCount || 0) !== 3;
  }

  function pickBasicPlan(me, d, allowShortCombo) {
    if (d < 110 && canUse(me, 'light')) {
      if (allowShortCombo && canChainTwoLights(me) && Math.random() < 0.75) {
        return { seq: ['light', 'light'], name: 'quick_poke' };
      }
      return { seq: ['light'], name: 'poke' };
    }
    if (d >= 100 && d < 700 && canUse(me, 'shot')) {
      return { seq: ['shot'], name: 'ranged' };
    }
    if (d > 260 && canUse(me, 'dash')) {
      if (allowShortCombo && d < 520 && canUse(me, 'shot')) return { seq: ['dash', 'shot'], name: 'dash_shot' };
      return { seq: ['dash'], name: 'dash_in' };
    }
    if (canUse(me, 'light')) return { seq: ['light'], name: 'poke' };
    if (canUse(me, 'shot')) return { seq: ['shot'], name: 'ranged' };
    return null;
  }

  function pickNormalPlan(me, enemy, d) {
    const en = me.energy;
    const canLight = canUse(me, 'light');
    const canHeavy = en >= 100 && canUse(me, 'heavy_skill');

    if (d < 140 && canLight && canHeavy && Math.random() < 0.45) {
      return { seq: ['light', 'heavy_skill'], name: 'light_heavy' };
    }
    if (d < 140 && canHeavy && (enemy.hitstun > 0 || enemy.stun > 0)) {
      return { seq: ['heavy_skill'], name: 'heavy_punish' };
    }
    if (d < 120 && canLight) return { seq: ['light'], name: 'poke' };
    if (d >= 100 && d < 700 && canUse(me, 'shot')) return { seq: ['shot'], name: 'ranged' };
    if (d > 260 && canUse(me, 'dash') && d < 520 && canUse(me, 'shot')) {
      return { seq: ['dash', 'shot'], name: 'dash_shot' };
    }
    if (d > 260 && canUse(me, 'dash')) return { seq: ['dash'], name: 'dash_in' };
    if (canLight) return { seq: ['light'], name: 'poke' };
    if (canUse(me, 'shot')) return { seq: ['shot'], name: 'ranged' };
    return null;
  }

  function pickHardPlan(bot, me, enemy, d) {
    const en = me.energy;
    const c = cfg(bot);

    if (d < 120 && enemy.blocking && canUse(me, 'guard_break') && Math.random() < 0.7) {
      return { seq: ['guard_break'], name: 'guard_break' };
    }
    if (d < 120 && canUse(me, 'air_light') && Math.random() < c.combo * 0.3) {
      return { seq: ['air_light'], name: 'air_light' };
    }
    if (d < 150 && canUse(me, 'air_heavy') && en >= 55 && Math.random() < c.combo * 0.25) {
      return { seq: ['air_heavy'], name: 'air_heavy' };
    }
    if (d < 120 && canUse(me, 'light') && canChainTwoLights(me) && en >= 30 && Math.random() < c.combo) {
      return { seq: ['light', 'light', 'combo:dragon_combo'], name: 'dragon_chain' };
    }
    if (d > 140 && d < 420 && canUse(me, 'dash') && en >= 45 && Math.random() < c.combo) {
      return { seq: ['dash', 'shot', 'combo:thunder_combo'], name: 'thunder_chain' };
    }
    if (d < 140 && canUse(me, 'light') && canUse(me, 'heavy_skill') && en >= 100 && Math.random() < c.combo) {
      if (canChainTwoLights(me)) return { seq: ['light', 'light', 'heavy_skill'], name: 'launcher' };
    }
    if (d > 160 && d < 520 && canUse(me, 'dash') && Math.random() < c.aggress) {
      return { seq: ['dash', 'shot'], name: 'dash_shot' };
    }
    if (d < 150 && canUse(me, 'heavy_skill') && en >= 100 &&
        (enemy.hitstun > 0 || enemy.stun > 0 || Math.random() < 0.25 * c.aggress)) {
      return { seq: ['heavy_skill'], name: 'heavy' };
    }
    if (d < 260 && canUse(me, 'air_shot') && Math.random() < c.combo * 0.25) {
      return { seq: ['air_shot'], name: 'air_shot' };
    }
    if (d < 110 && canUse(me, 'light')) {
      if (canChainTwoLights(me) && Math.random() < 0.55 * c.combo) return { seq: ['light', 'light'], name: 'poke2' };
      return { seq: ['light'], name: 'poke' };
    }
    if (d >= 110 && d < 700 && canUse(me, 'shot')) return { seq: ['shot'], name: 'shot' };
    if (d > 260 && canUse(me, 'dash')) return { seq: ['dash'], name: 'dash_in' };
    return null;
  }

  function pickHellPlan(me, enemy, d, aerialDuel) {
    const en = me.energy;

    if (enemy.blocking) {
      if (d < 120 && canUse(me, 'guard_break')) {
        return { seq: ['guard_break'], name: 'shield_break' };
      }
      if (en >= 100 && canUse(me, 'thunder_slash')) {
        return { seq: ['thunder_slash'], name: 'shield_break_ult' };
      }
      if (en >= 35 && d < 1200 && canUse(me, 'fire_punch')) {
        return { seq: ['fire_punch'], name: 'shield_break_beam' };
      }
    }

    if (aerialDuel && d < 180) {
      if (en >= 100 && d < 150 && canChainTwoLights(me) &&
          canUse(me, 'air_shot') && canUse(me, 'air_heavy') && canUse(me, 'dragon_combo')) {
        return {
          seq: ['air_shot', 'air_heavy', 'light', 'light', 'combo:dragon_combo'],
          name: 'platform_air_combo'
        };
      }
      if (en >= 70 && d < 160 && canUse(me, 'air_shot') && canUse(me, 'air_heavy')) {
        return { seq: ['air_shot', 'air_heavy'], name: 'platform_air_pair' };
      }
      if (en >= 55 && d < 160 && canUse(me, 'air_heavy')) {
        return { seq: ['air_heavy'], name: 'platform_air_heavy' };
      }
      if (d < 100 && canUse(me, 'air_shot')) {
        return { seq: ['air_shot'], name: 'platform_air_shot' };
      }
    }
    if (aerialDuel && d >= 180) return null;

    if (en >= (me.maxEnergy || 300) && d < 220 && canUse(me, 'storm_ult')) {
      return { seq: ['storm_ult'], name: 'stored_energy_ult' };
    }
    if (en >= 100 && d >= 220 && canUse(me, 'thunder_slash')) {
      return { seq: ['thunder_slash'], name: 'long_range_ult' };
    }
    return pickBasicPlan(me, d, true);
  }

  function pickCombo(bot, me, enemy, aerialDuel) {
    const d = dist(me, enemy);
    if (bot.difficulty === 'easy') return pickBasicPlan(me, d, false);
    if (bot.difficulty === 'normal') return pickNormalPlan(me, enemy, d);
    if (bot.difficulty === 'hell') return pickHellPlan(me, enemy, d, aerialDuel);
    return pickHardPlan(bot, me, enemy, d);
  }

  function update(bot, me, enemy, dt) {
    const out = emptyInput();
    if (me.dead || enemy.dead) return out;
    const c = cfg(bot);

    const d = dist(me, enemy);
    const dirToEnemy = (enemy.x + enemy.w / 2) >= (me.x + me.w / 2) ? 1 : -1;
    if (window.ArenaCharacter.canAct(me)) me.facing = dirToEnemy;
    const platformRoute = bot.difficulty === 'hell' ? getHellPlatformRoute(bot, me, enemy) : null;
    const platformPursuit = !!(platformRoute && platformRoute.enemyOnPlatform && !platformRoute.meOnTargetPlatform);
    const aerialDuel = !!(platformRoute && platformRoute.enemyOnPlatform && platformRoute.meOnTargetPlatform);

    if (platformPursuit && bot.comboQueue.length > 0) {
      bot.comboQueue = [];
      bot.queueTimer = 0;
    }

    bot.strafeTimer -= dt;
    if (bot.strafeTimer <= 0) {
      bot.strafeTimer = 400 + Math.random() * 600;
      bot.strafeDir = Math.random() < 0.5 ? -1 : 1;
    }

    if (bot.difficulty === 'hell') {
      bot.feintTimer -= dt;
      if (bot.feintTimer <= 0) {
        bot.feinting = d < 260 && Math.random() < 0.45;
        bot.feintTimer = bot.feinting ? 100 + Math.random() * 100 : 250 + Math.random() * 250;
      }
    }

    // Charge when low energy and safe
    const shieldedHellOpponent = bot.difficulty === 'hell' && enemy.blocking;
    const wantCharge = c.canCharge && me.energy < c.chargeBelow && d > 220 &&
      !enemy.action && !shieldedHellOpponent && !platformPursuit && bot.comboQueue.length === 0;
    if (wantCharge && window.ArenaCharacter.canAct(me)) {
      out.charge = true;
      if (d < 280) { if (dirToEnemy === 1) out.left = true; else out.right = true; }
      return out;
    }

    // Block sometimes if enemy is attacking and close
    if (!platformPursuit && c.canBlock && enemy.action && d < 180 &&
        Math.random() < c.block && window.ArenaCharacter.canAct(me)) {
      out.down = true;
      // sometimes immediate punish after block window by queuing a move later (handled naturally)
      return out;
    }

    if (platformPursuit && platformRoute.targetX !== null) {
      const targetDx = platformRoute.targetX - (me.x + me.w / 2);
      if (targetDx > 18) out.right = true;
      else if (targetDx < -18) out.left = true;
      if (me.onGround && platformRoute.shouldJump) out.up = true;
    } else if (aerialDuel && me.onGround) {
      out.up = true;
      if (d > 100) {
        if (dirToEnemy === 1) out.right = true; else out.left = true;
      }
    // Hell briefly retreats to bait a response, then resumes pressure.
    } else if (bot.difficulty === 'hell' && bot.feinting && d < 260) {
      if (dirToEnemy === 1) out.left = true; else out.right = true;
    // Close distance / keep spacing
    } else if (d > 150) {
      if (dirToEnemy === 1) out.right = true; else out.left = true;
      if (Math.random() < (0.004 + c.aggress*0.004) && me.onGround) out.up = true;
    } else if (d < 70) {
      if (dirToEnemy === 1) out.left = true; else out.right = true;
    } else {
      if (bot.strafeDir > 0) out.right = true; else out.left = true;
      if (Math.random() < (0.008 + c.aggress*0.006) && me.onGround) out.up = true;
    }

    // Combo queue execution
    if (bot.comboQueue.length > 0) {
      const next = bot.comboQueue[0];
      const canNow = window.ArenaCharacter.canAct(me);
      const canCancelNow = bot.difficulty === 'hell'
        && hasResources(me, next.moveId)
        && canCancelInto(me, next.moveId);
      if (canNow || canCancelNow) {
        bot.queueTimer -= dt;
        if (bot.queueTimer <= 0) {
          const did = executeAction(me, next.moveId);
          if (did) {
            bot.comboQueue.shift();
            bot.queueTimer = c.queueDelay;
          } else {
            bot.comboQueue = [];
            bot.queueTimer = 0;
          }
        }
      }
      return out;
    }

    // Địa ngục: ngắt khung recovery của chiêu để nối đòn nhanh, dồn choáng.
    if (bot.difficulty === 'hell' && !platformPursuit && tryHellCancel(bot, me, enemy, d)) {
      return out;
    }

    if (platformPursuit) return out;

    // Decision tick
    bot.thinkCooldown -= dt;
    if (bot.thinkCooldown > 0) return out;
    bot.thinkCooldown = c.thinkMin + Math.random() * c.thinkRand;
    if (!window.ArenaCharacter.canAct(me)) return out;

    const plan = pickCombo(bot, me, enemy, aerialDuel);
    if (plan && plan.seq && plan.seq.length) {
      bot.comboQueue = [];
      for (let i = 0; i < plan.seq.length; i++) {
        bot.comboQueue.push({ moveId: plan.seq[i], delay: c.queueDelay });
      }
      bot.queueTimer = 0;
    }
    return out;
  }

  function executeAction(me, moveId) {
    const now = performance.now();
    if (moveId === 'fire_punch' || moveId === 'thunder_slash' || moveId === 'storm_ult') {
      return window.ArenaGameApi.performMove(me, moveId, now, true);
    }
    if (moveId.indexOf('combo:') === 0) {
      const finisher = moveId.split(':')[1];
      return window.ArenaGameApi.performMove(me, finisher, now, true);
    }
    return window.ArenaGameApi.performMove(me, moveId, now, moveId !== 'light');
  }

  function emptyInput() {
    return { up: false, down: false, left: false, right: false,
      light: false, charge: false, dash: false, shot: false, heavy_skill: false, combo: false };
  }

  window.ArenaBot = {
    createBot: createBot,
    update: update,
    setDifficulty: setDifficulty,
    getDifficulty: getDifficulty,
    DIFFS: DIFFS
  };
})();

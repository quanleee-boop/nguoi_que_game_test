// character.js - nhan vat, di chuyen, tan cong, render
(function () {
  const GRAVITY = 1800;
  const MOVE_SPEED = 320;
  const JUMP_VEL = -760;
  const FRICTION = 0.82;
  const MAX_ENERGY = 300; // 3 tang nang luong
  const HIT_INVULN = 80; // ms tranh trung don lap lien tuc

  function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }

  function createCharacter(opts) {
    const sprite = opts.sprite || null;
    const w = sprite ? sprite.width : 44;
    const h = sprite ? sprite.height : 86;
    return {
      id: opts.id,
      name: opts.name,
      x: opts.x,
      y: opts.y,
      w: w,
      h: h,
      vx: 0,
      vy: 0,
      facing: opts.facing, // 1 = right, -1 = left
      color: opts.color,
      color2: opts.color2,
      hp: 500,
      maxHp: 500,
      energy: 100,
      maxEnergy: MAX_ENERGY,
      onGround: false,
      landingPoseUntil: 0,
      airAttackMode: false,
      airAttackUntil: 0,
      blocking: false,
      charging: false,
      dead: false,
      koInProgress: false,
      koLanded: false,
      koRotation: 0,
      koSpinElapsed: 0,
      koSpinDuration: 0,

      // action state
      action: null,        // current move def
      actionTime: 0,       // ms elapsed in action
      actionHasHit: false, // prevent multi-hit per swing
      firePunchHitCount: 0,
      firePunchNextHitTime: 0,
      thunderSlashHitCount: 0,
      thunderSlashNextHitTime: 0,
      dragonComboHitCount: 0,
      cooldowns: {},       // moveId -> ms remaining

      // combat feedback
      hitstun: 0,
      stun: 0,            // choáng (không thể hành động)
      comboHits: 0,       // số hit dính liên tiếp (hiển thị)
      comboDecay: 0,      // thời gian còn lại trước khi reset comboHits
      stunThreshold: 5,   // số đòn để bị choáng (tăng dần)
      hitsSinceStun: 0,   // đếm số đòn kể từ lần choáng gần nhất
      invuln: 0,
      flash: 0,
      hitFlash: 0,
      hitFlashX: w / 2,
      hitFlashY: h / 2,
      comboBuffer: [],     // [{moveId, time}]
      lastComboName: '',
      lastComboTime: 0,
      wins: 0,
      isBot: !!opts.isBot,
      sprite: sprite,

      // guard meter (giáp)
      guardMax: 6,
      guard: 6,
      guardRegenDelay: 0,

      // alternating attack (no khựng when switching light<->skill)
      lastMoveCategory: null,
      lightAttackCount: 0,
      uppercutSide: -1,

      // rớt xuyên bệ (lá/cành) bằng cách bấm xuống 2 lần liên tiếp
      dropThroughUntil: 0,
      _downPrev: false,
      _lastDownTapTime: -1e9,
      _dropTapQueued: false,

      // chiêu I: nạp nhiều mũi tên (tối đa 3) khi bấm liên tiếp
      bowVolleyCount: 0,
      bowVolleyUntil: 0,
      _bowFired: false
    };
  }

  function resetRound(p, x, facing, energyOverride) {
    p.x = x;
    p.y = 0;
    p.vx = 0;
    p.vy = 0;
    p.facing = facing;
    p.hp = p.maxHp;
    // Giữ thanh nộ giữa các hiệp: nếu có energyOverride thì dùng lại,
    // ngược lại (trận mới) reset về mức khởi đầu.
    p.energy = (typeof energyOverride === 'number')
      ? clamp(energyOverride, 0, p.maxEnergy)
      : 50;
    p.onGround = false;
    p.landingPoseUntil = 0;
    p.airAttackMode = false;
    p.airAttackUntil = 0;
    p.blocking = false;
    p.charging = false;
    p.dropThroughUntil = 0;
    p._downPrev = false;
    p._lastDownTapTime = -1e9;
    p._dropTapQueued = false;
    p.bowVolleyCount = 0;
    p.bowVolleyUntil = 0;
    p._bowFired = false;
    p.dead = false;
    p.koInProgress = false;
    p.koLanded = false;
    p.koRotation = 0;
    p.koSpinElapsed = 0;
    p.koSpinDuration = 0;
    p.action = null;
    p.actionTime = 0;
    p.actionHasHit = false;
    p.firePunchHitCount = 0;
    p.firePunchNextHitTime = 0;
    p.thunderSlashHitCount = 0;
    p.thunderSlashNextHitTime = 0;
    p.dragonComboHitCount = 0;
    p.cooldowns = {};
    p.hitstun = 0;
    p.stun = 0;
    p.comboHits = 0;
    p.comboDecay = 0;
    p.stunThreshold = 5;
    p.hitsSinceStun = 0;
    p.invuln = 0;
    p.flash = 0;
    p.hitFlash = 0;
    p.hitFlashX = p.w / 2;
    p.hitFlashY = p.h / 2;
    p.comboBuffer = [];
    p.lastComboName = '';
    p.lastComboTime = 0;
    p.guardMax = 6;
    p.guard = p.guardMax;
    p.guardRegenDelay = 0;
    p.lastMoveCategory = null;
    p.lightAttackCount = 0;
    p.uppercutSide = -1;
  }

  function isBusy(p) {
    return p.action !== null || p.hitstun > 0 || p.stun > 0 || p.dead;
  }

  function canAct(p) {
    return !p.action && p.hitstun <= 0 && p.stun <= 0 && !p.dead;
  }

  function getMoveCategory(move) {
    if (!move) return null;
    return move.id === 'light' ? 'light' : 'skill';
  }

  function startMove(p, move, now, opts) {
    if (p.dead) return false;
    if (p.hitstun > 0 || p.stun > 0) return false;
    const volleyAllow = !!(opts && opts.volleyAllow);
    if ((p.cooldowns[move.id] || 0) > 0 && !volleyAllow) return false;

    let requiredEnergy = (move.energyCost || 0);
    if (move.consumeAllEnergy) requiredEnergy = 1; // can co it nhat 1 nang luong
    if (move.consumeTier) requiredEnergy = move.consumeTier * 100;
    // Mot so chieu (vi du S+O) chi kich hoat khi noi tai day du 3 thanh
    if (move.requireFullEnergy) requiredEnergy = p.maxEnergy;
    if (p.energy < requiredEnergy) return false;

    if (p.action) {
      // Xen danh thuong <-> chieu: bo khung recovery khi doi loai
      const cur = p.action;
      const inRecovery = p.actionTime > (cur.activeEnd || 0);
      const a = getMoveCategory(cur);
      const b = getMoveCategory(move);
      const canCancelShot = cur.id === 'shot'
        && (move.id === 'light' || move.id === 'dash')
        && p.actionTime >= (cur.activeStart || 0);
      const canCancelDelayedSpecial = (cur.id === 'fire_punch' || cur.id === 'thunder_slash')
        && move.id !== cur.id
        && p.actionTime >= (cur.cancelAfter || 500);
      // Bắn nối mũi tên chiêu I: cho phép tái kích hoạt cùng chiêu trong volley.
      const sameMoveVolley = volleyAllow && cur.id === move.id;
      if (!(sameMoveVolley || canCancelShot || canCancelDelayedSpecial || (inRecovery && a && b && a !== b))) return false;
      if (cur.id === 'fire_punch' && canCancelDelayedSpecial) {
        p.cooldowns.fire_punch = cur.cooldown || 0;
      }
    }

    if (move.consumeAllEnergy) {
      p.energy = 0;
    } else if (move.consumeTier) {
      p.energy = Math.max(0, p.energy - move.consumeTier * 100);
    } else {
      p.energy -= (move.energyCost || 0);
    }

    p.action = move;
    p.actionTime = 0;
    p.actionHasHit = false;
    if (move.id === 'fire_punch') {
      p.firePunchHitCount = 0;
      p.firePunchNextHitTime = move.firstHitDelay || 0;
    }
    if (move.id === 'thunder_slash') {
      p.thunderSlashHitCount = 0;
      p.thunderSlashNextHitTime = move.firstHitDelay || 0;
    }
    if (move.id === 'dragon_combo') {
      p.dragonComboHitCount = 0;
    }
    if (move.id === 'light') {
      p.lightAttackCount += 1;
      if (p.lightAttackCount === 4) {
        p.uppercutSide = p.uppercutSide === 1 ? -1 : 1;
      }
    } else {
      p.lightAttackCount = 0;
    }
    p.cooldowns[move.id] = move.id === 'fire_punch'
      ? 0
      : (move.id === 'light' && p.lightAttackCount >= 4
        ? (move.duration || 0) + 1000
        : (move.cooldown || 0));
    p.blocking = false;

    // record for combo matching (nội bộ)
    p.comboBuffer.push({ moveId: move.id, time: now });
    if (p.comboBuffer.length > 8) p.comboBuffer.shift();

    // lunge
    if (move.lunge) {
      p.vx = p.facing * move.lunge;
      if (move.dash) p.vy = 0;
    }
    // Chiêu I: đứng khựng lại để chuẩn bị bắn.
    if (move.id === 'heavy_skill') p.vx = 0;

    const combo = window.ArenaSkills.matchCombo(p.comboBuffer);
    if (combo) {
      p.activeCombo = combo;
      p.lastComboName = combo.name;
      p.lastComboTime = now;
    } else {
      p.activeCombo = null;
    }
    p.lastMoveCategory = getMoveCategory(move);
    return true;
  }

  function applyHit(target, attacker, move, combo, hitPoint) {
    if (target.dead) return { hit: false };

    // facing check: can block if facing attacker
    const attackDir = attacker.facing;
    let dmg = move.stunOnly ? 0 : move.damage;
    // Đánh thường: sát thương dao động ngẫu nhiên trong khoảng [damageMin, damageMax].
    if (!move.stunOnly && typeof move.damageMin === 'number' && typeof move.damageMax === 'number') {
      const lo = Math.min(move.damageMin, move.damageMax);
      const hi = Math.max(move.damageMin, move.damageMax);
      dmg = Math.round(lo + Math.random() * (hi - lo));
    }
    let kbX = (move.knockbackX || 0) * attackDir;
    let kbY = move.knockbackY || -60;
    let stun = move.hitstun || 200;

    if (combo) {
      dmg = Math.round(dmg * (combo.bonusDamageMul || 1));
      kbY += (combo.bonusKnockbackY || 0);
      stun += (combo.bonusHitstun || 0);
    }

    const canBlockThis = !!move.blockable;
    let blocked = canBlockThis && target.blocking && target.onGround && (target.facing !== attackDir) && target.hitstun <= 0 && target.stun <= 0;
    let guardBroken = false;
    let guardHit = false;

    // S+I uses reduced damage only when the target is actively guarding.
    if (move.id === 'thunder_slash') {
      const waveIndex = Math.min(attacker.thunderSlashHitCount || 0, 3);
      if (blocked) {
        const isFinalSlash = waveIndex === 3;
        const guardDamage = move.thunderSlashGuardDamage || [];
        dmg = guardDamage[waveIndex] || move.damage;
        if (isFinalSlash) {
          blocked = false;
          guardHit = true;
          guardBroken = true;
          target.guard = 0;
          target.guardRegenDelay = 3000;
          target.blocking = false;
          target.stun = Math.max(target.stun || 0, 1200);
          stun = Math.max(stun, 900);
          kbX *= 0.35;
          kbY = Math.min(kbY, -180);
        } else {
          guardHit = target.guard > 0;
          target.guard = Math.max(0, target.guard - 1);
          target.guardRegenDelay = 1800;
          kbX *= 0.2;
          kbY = -10;
          stun = Math.round(stun * 0.2);
        }
      } else {
        dmg = move.damage;
      }
    }

    // Guard-break moves (S+J / S+U) pha do: mat het giap va choang
    else if (target.blocking && target.onGround && (target.facing !== attackDir) && move.breaksGuard) {
      blocked = false;
      guardBroken = true;
      target.guard = 0;
      target.guardRegenDelay = 2500;
      target.blocking = false;
      stun += 250;
      kbX *= 0.8;
      kbY = Math.min(kbY, -220);
    } else if (blocked && move.chargedShot && (target.guard || 0) > 0) {
      guardHit = true;
      target.guard = Math.max(0, target.guard - 1);
      target.guardRegenDelay = 1800;
      dmg = 40;
      kbX *= 0.2;
      kbY = Math.min(kbY, -10);
      stun = Math.round(stun * 0.2);
      if (target.guard <= 0) {
        guardBroken = true;
        target.stun = Math.max(target.stun || 0, 1100);
        target.blocking = false;
      }
    } else if (blocked) {
      if ((target.guard || 0) > 0) {
        // đỡ thành công: tiêu hao 1 nấc giáp
        guardHit = true;
        target.guard = Math.max(0, target.guard - 1);
        target.guardRegenDelay = 1800;
        dmg = Math.max(1, Math.round(dmg * 0.15));
        kbX *= 0.2;
        kbY = Math.min(kbY, -10);
        stun = Math.round(stun * 0.2);
        if (target.guard <= 0) {
          // hết giáp sau lần đỡ này -> choáng gãy giáp
          guardBroken = true;
          target.stun = Math.max(target.stun || 0, 1100);
          target.blocking = false;
        }
      } else {
        // đang giữ S nhưng hết giáp -> dính đòn và bị choáng
        blocked = false;
        guardBroken = true;
        target.blocking = false;
        target.stun = Math.max(target.stun || 0, 1100);
        dmg = Math.max(1, Math.round(dmg * 1.05));
        stun += 150;
      }
    }

    target.hp = clamp(target.hp - dmg, 0, target.maxHp);
    target.vx = kbX;
    target.vy = kbY;
    if (move.id === 'fire_punch') stun = 500;
    target.hitstun = stun;
    target.invuln = HIT_INVULN;
    target.flash = 120;
    if (!blocked && move.id === 'light') {
      target.hitFlash = 190;
      target.hitFlashX = clamp(hitPoint ? hitPoint.x - target.x : target.w / 2, 0, target.w);
      target.hitFlashY = target.h * 0.43;
    }
    target.onGround = false;
    if (target.action && target.action.id === 'fire_punch') {
      target.cooldowns.fire_punch = target.action.cooldown || 0;
    }
    target.action = null; // interrupt
    target.actionTime = 0;
    target.charging = false;

    // Combo tinh cho nguoi thuc hien (attacker). Khi combo cao thi de gay choang hon (tam thoi).
    // Reset khi combo ve 0.
    let stunned = false;
    if (!blocked) {
      attacker.comboHits = (attacker.comboHits || 0) + 1;
      attacker.comboDecay = 1800;
      if (move.id === 'fire_punch') {
        target.hitsSinceStun = 0;
        target.stun = 500;
        stunned = true;
      } else {
        const comboBonus = Math.min(3, Math.floor((attacker.comboHits || 0) / 3));
        const threshold = Math.max(2, 5 - comboBonus);
        target.hitsSinceStun = (target.hitsSinceStun || 0) + 1;
        if (target.hitsSinceStun >= threshold && target.stun <= 0) {
          target.stun = 900;
          target.hitsSinceStun = 0;
          stunned = true;
          target.vy = Math.min(target.vy, -180);
        }
      }
    } else {
      // Đỡ thành công: không tính vào combo choáng
      target.comboDecay = Math.max(target.comboDecay || 0, 600);
    }

    if (!blocked && kbY <= -180) {
      target.stun = Math.max(target.stun || 0, stun);
      target.hitsSinceStun = 0;
      stunned = true;
    }

    // Một số đòn đánh dấu (ví dụ nhịp 1 của J+J+O) ép choáng trực tiếp.
    if (move.forceStun > 0) {
      target.stun = Math.max(target.stun || 0, move.forceStun);
      target.hitsSinceStun = 0;
      stunned = true;
    }

    // guard break always counts as stunned state feedback
    if (guardBroken && target.stun > 0) stunned = true;

    if (target.hp <= 0) {
      target.dead = true;
      target.hitstun = 0;
      target.stun = 0;
      const launchSpeed = 820;
      const launchDirection = Math.sign(kbX) || attackDir;
      const groundY = window.ArenaBackground && typeof window.ArenaBackground.GROUND_Y === 'number'
        ? window.ArenaBackground.GROUND_Y
        : target.y + target.h;
      const fallDistance = Math.max(0, groundY - (target.y + target.h));
      target.vx = launchDirection * 560;
      target.vy = -launchSpeed;
      target.koInProgress = true;
      target.koLanded = false;
      target.koRotation = 0;
      target.koSpinElapsed = 0;
      target.koSpinDuration = (launchSpeed + Math.sqrt(launchSpeed * launchSpeed + 2 * GRAVITY * fallDistance)) / GRAVITY * 1000;
    }

    // attacker gains energy
    attacker.energy = clamp(attacker.energy + (move.energyGain || 0) + (blocked ? 2 : 6), 0, attacker.maxEnergy);

    return { hit: true, damage: dmg, blocked: blocked, stunned: stunned, guardBroken: guardBroken, guardHit: guardHit, combo: combo ? combo.name : null };
  }

  function getHitbox(p, move) {
    const dir = p.facing;
    const range = move.range || 50;
    const w = move.width || range;
    const h = move.height || 30;
    const yOff = move.yOffset || -50;

    // W+I: vòng tròn bao quanh bản thân (dùng AABB bao quanh)
    if (move.aura) {
      const size = Math.max(w, h);
      return {
        x: p.x + p.w / 2 - size / 2,
        y: p.y + p.h / 2 - size / 2,
        w: size,
        h: size
      };
    }

    // W+U: hitbox nửa vòng tròn hướng lên, lấy chân làm đường kính
    if (move.arc) {
      const radius = move.arcRadius || w / 2;
      const feetY = p.y + p.h;
      return {
        x: p.x + p.w / 2 - radius,
        y: feetY - radius,
        w: radius * 2,
        h: radius
      };
    }

    if (move.chargedShot) {
      const worldW = (window.ArenaBackground && window.ArenaBackground.W) ? window.ArenaBackground.W : 2000;
      const originX = dir === 1 ? p.x + p.w : p.x;
      const farX = dir === 1 ? worldW : 0;
      const travelProgress = clamp(
        (p.actionTime - move.activeStart) / Math.max(1, move.projectileTravelDuration || 1),
        0,
        1
      );
      const headX = originX + (farX - originX) * travelProgress;
      return {
        x: Math.min(originX, headX),
        y: p.y + p.h * 32 / 86 - h / 2,
        w: Math.max(1, Math.abs(headX - originX)),
        h: h
      };
    }

    // S+I sword waves use the full-range hitbox.
    if (move.fullMapBeam) {
      const worldW = (window.ArenaBackground && window.ArenaBackground.W) ? window.ArenaBackground.W : 2000;
      const beamTop = (typeof move.beamTop === 'number') ? move.beamTop : (p.y - h - 20);
      const frontX = dir === 1 ? (p.x + p.w) : 0;
      const beamW = dir === 1 ? (worldW - frontX) : (p.x);
      return {
        x: frontX,
        y: beamTop,
        w: Math.max(0, beamW),
        h: Math.max(60, (p.y + p.h) - beamTop)
      };
    }

    return {
      x: dir === 1 ? p.x + p.w : p.x - w,
      y: p.y + p.h + yOff,
      w: w,
      h: h
    };
  }

  function rectsOverlap(a, b) {
    return a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
  }

  function update(p, dt, input, world, now) {
    const dtSec = dt / 1000;
    const wasGrounded = p.onGround;

    // cooldowns
    for (const k in p.cooldowns) {
      p.cooldowns[k] = Math.max(0, p.cooldowns[k] - dt);
    }
    if (p.lightAttackCount >= 4 && p.cooldowns.light === 0) {
      p.lightAttackCount = 0;
    }
    if (p.hitstun > 0) p.hitstun = Math.max(0, p.hitstun - dt);
    if (p.stun > 0) p.stun = Math.max(0, p.stun - dt);
    if (p.invuln > 0) p.invuln = Math.max(0, p.invuln - dt);
    if (p.flash > 0) p.flash = Math.max(0, p.flash - dt);
    if (p.hitFlash > 0) p.hitFlash = Math.max(0, p.hitFlash - dt);
    if (p.comboDecay > 0) {
      p.comboDecay = Math.max(0, p.comboDecay - dt);
      if (p.comboDecay === 0) {
        p.comboHits = 0;
        p.hitsSinceStun = 0; // hết chuỗi thì reset đếm choáng
      }
    }

    // prune old combo buffer
    p.comboBuffer = p.comboBuffer.filter(e => now - e.time < 1200);

    // Double-tap xuống (S+S) để rớt xuyên bệ đang đứng.
    const downHeld = !!input.down;
    if (downHeld && !p._downPrev && canAct(p)) {
      if (now - (p._lastDownTapTime || 0) <= 300) {
        p._lastDownTapTime = -1e9; // đã dùng, tránh kích hoạt liên tiếp
        p._dropTapQueued = true;
      } else {
        p._lastDownTapTime = now;
      }
    }
    p._downPrev = downHeld;

    // movement
    const canMove = canAct(p);
    p.blocking = false;
    p.charging = false;
    if (canMove) {
      const left = input.left;
      const right = input.right;
      const down = input.down;
      const up = input.up;
      const charge = input.charge;

      if (charge && p.onGround) {
        p.charging = true;
        p.vx *= 0.6;
        if (Math.abs(p.vx) < 10) p.vx = 0;
      } else if (left && !right) {
        p.vx = -MOVE_SPEED;
        p.facing = -1;
      } else if (right && !left) {
        p.vx = MOVE_SPEED;
        p.facing = 1;
      } else {
        p.vx *= FRICTION;
        if (Math.abs(p.vx) < 10) p.vx = 0;
      }

      // block: hold down while on ground
      if (down && p.onGround && !p.charging) {
        p.blocking = true;
        p.vx *= 0.5;
      }

      // S immediately interrupts the jump and sends the character down.
      if (down && !p.onGround) {
        p.vy = 900;
      }

      // jump
      if (up && p.onGround && !p.charging) {
        p.vy = JUMP_VEL;
        p.onGround = false;
        p.airAttackMode = true;
        p.blocking = false;
      }

      // S+S: rớt xuống xuyên qua bệ (lá/cành) nếu đang đứng trên bệ.
      if (p._dropTapQueued) {
        p._dropTapQueued = false;
        const standingOnPlatform = p.onGround && (p.y + p.h) < (world.groundY - 2);
        if (standingOnPlatform) {
          p.dropThroughUntil = now + 300;
          p.onGround = false;
          p.blocking = false;
          p.vy = Math.max(p.vy, 160);
        }
      }
    } else {
      // during action/hitstun apply friction lightly
      if (p.onGround && !p.action) {
        p.vx *= 0.85;
      }
      if (p.action && p.action.dash) {
        // keep dash velocity
      } else if (p.action) {
        p.vx *= 0.9;
      }
    }

    // action progress
    if (p.action) {
      p.actionTime += dt;
      if (p.actionTime >= p.action.duration) {
        if (p.action.id === 'fire_punch') {
          p.cooldowns.fire_punch = p.action.cooldown || 0;
        }
        p.action = null;
        p.actionTime = 0;
        p.actionHasHit = false;
        p.activeCombo = null;
      }
    }

    if (p.koInProgress) {
      p.koSpinElapsed += dt;
      p.koRotation = Math.PI * 2 * clamp(p.koSpinElapsed / Math.max(1, p.koSpinDuration), 0, 1);
    }

    // gravity
    p.vy += GRAVITY * dtSec;
    if (p.vy > 1200) p.vy = 1200;

    // integrate
    p.x += p.vx * dtSec;
    p.y += p.vy * dtSec;

    // ground + platforms (one-way: land when falling)
    const groundY = world.groundY;
    let justLanded = false;
    p.onGround = false;
    if (p.y + p.h >= groundY) {
      justLanded = !wasGrounded;
      if (p.airAttackMode) p.airAttackUntil = now + 500;
      p.y = groundY - p.h;
      p.vy = 0;
      p.onGround = true;
      p.airAttackMode = false;
    }

    const plats = p.koInProgress ? [] : (world.platforms || []);
    if (!p.onGround && p.vy >= 0 && now >= (p.dropThroughUntil || 0)) {
      for (let i = 0; i < plats.length; i++) {
        const pl = plats[i];
        const px1 = p.x + 10;
        const px2 = p.x + p.w - 10;
        const prevBottom = (p.y - p.vy * dtSec) + p.h;
        const currBottom = p.y + p.h;
        const overlapX = px2 > pl.x && px1 < pl.x + pl.w;
        const crossed = prevBottom <= pl.y + 6 && currBottom >= pl.y;
        if (overlapX && crossed) {
          justLanded = !wasGrounded;
          if (p.airAttackMode) p.airAttackUntil = now + 500;
          p.y = pl.y - p.h;
          p.vy = 0;
          p.onGround = true;
          p.airAttackMode = false;
          break;
        }
      }
    }
    if (p.koInProgress && p.onGround) {
      p.koInProgress = false;
      p.koLanded = true;
      p.koRotation = Math.PI * 2;
      p.vx *= 0.35;
    }
    if (justLanded) p.landingPoseUntil = now + 360;

    // bounds
    p.x = clamp(p.x, 20, world.width - p.w - 20);

    // energy regen (K charge boosts regen a lot)
    if (!p.dead) {
      const regen = p.charging ? 28 : 4;
      p.energy = clamp(p.energy + dtSec * regen, 0, p.maxEnergy);
    }

    // guard regen (không hồi khi đang đỡ hoặc đang bị choáng)
    if (!p.dead) {
      if (p.guardRegenDelay > 0) p.guardRegenDelay = Math.max(0, p.guardRegenDelay - dt);
      if (p.guard < p.guardMax && p.guardRegenDelay <= 0 && !p.blocking && p.stun <= 0 && p.hitstun <= 0) {
        // 1 nấc mỗi 1200ms
        p._guardRegenAcc = (p._guardRegenAcc || 0) + dt;
        while (p._guardRegenAcc >= 1200 && p.guard < p.guardMax) {
          p._guardRegenAcc -= 1200;
          p.guard += 1;
        }
      } else {
        p._guardRegenAcc = 0;
      }
    }
  }

  function draw(ctx, p, now) {
    if (p.dead) {
      ctx.save();
      ctx.globalAlpha = p.koInProgress ? 0.9 : 0.25;
      drawBody(ctx, p, now);
      ctx.restore();
      return;
    }
    drawBody(ctx, p, now);
    drawAttackEffect(ctx, p, now);
  }

  function drawBody(ctx, p, now) {
    const x = p.x;
    const y = p.y;
    const w = p.w;
    const h = p.h;

    ctx.save();
    if (p.flash > 0 && Math.floor(now / 30) % 2 === 0) {
      ctx.globalAlpha = 0.6;
    }

    ctx.fillStyle = 'rgba(0,0,0,0.3)';
    ctx.beginPath();
    ctx.ellipse(x + w / 2, window.ArenaBackground.GROUND_Y + 4, Math.max(24, w * 0.45), 7, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.save();
    if (p.koInProgress) {
      ctx.translate(x + w / 2, y + h / 2);
      ctx.rotate(p.koRotation);
      ctx.translate(-x - w / 2, -y - h / 2);
    }
    if (p.charging) drawChargeFlame(ctx, p, now);
    if (p.blocking) drawBlockShield(ctx, p, now);
    if (p.action && p.action.id === 'air_shot'
      && p.actionTime >= p.action.activeStart && p.actionTime <= p.action.activeEnd) {
      drawAirShotSpears(ctx, p, p.actionTime);
    }
    if (p.action && p.action.hammer
      && p.actionTime >= p.action.visualStart && p.actionTime <= p.action.visualEnd) {
      const progress = p.actionTime / Math.max(1, p.action.duration);
      drawGuardBreakHammer(ctx, p, getHitbox(p, p.action), progress, now);
    }
    if (p.action && p.action.id === 'dash') {
      for (let i = 3; i >= 1; i--) {
        ctx.save();
        ctx.globalAlpha = 0.1 + (4 - i) * 0.08;
        drawStickFigure(ctx, p, now, -p.facing * (i * 14 + p.actionTime * 0.04), true);
        ctx.restore();
      }
    }
    drawStickFigure(ctx, p, now, 0, false);
    if (p.action && p.action.id === 'storm_ult') {
      drawStormScepter(ctx, p, now);
    }
    if (p.hitFlash > 0) {
      const hitX = x + p.hitFlashX;
      const hitY = y + p.hitFlashY;
      const radius = 8 + Math.min(7, p.hitFlash * 0.04);
      ctx.save();
      ctx.globalAlpha = Math.min(1, p.hitFlash / 100);
      ctx.globalCompositeOperation = 'lighter';
      const flash = ctx.createRadialGradient(hitX, hitY, 1, hitX, hitY, radius);
      flash.addColorStop(0, 'rgba(255,255,204,0.98)');
      flash.addColorStop(0.28, 'rgba(255,239,0,0.96)');
      flash.addColorStop(0.66, 'rgba(255,92,24,0.68)');
      flash.addColorStop(1, 'rgba(238,30,48,0)');
      ctx.fillStyle = flash;
      ctx.beginPath();
      ctx.arc(hitX, hitY, radius, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
    ctx.restore();

    // stun stars
    if (p.stun > 0) {
      ctx.save();
      ctx.fillStyle = '#ffe97a';
      ctx.strokeStyle = '#fff6bf';
      ctx.lineWidth = 1.5;
      for (let i = 0; i < 3; i++) {
        const a = now * 0.008 + i * (Math.PI * 2 / 3);
        const sx = x + w / 2 + Math.cos(a) * 18;
        const sy = y - 6 + Math.sin(a * 1.4) * 4;
        ctx.beginPath();
        ctx.arc(sx, sy, 3, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      }
      ctx.font = 'bold 11px Segoe UI, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'bottom';
      ctx.fillStyle = '#fff3a0';
      ctx.fillText('CHOÁNG', x + w / 2, y - 14);
      ctx.restore();
    }

    function drawStickFigure(ctx, p, now, offsetX, ghost) {
      const dir = p.facing;
      const scale = p.h / 86;
      const action = p.action;
      const isLight = action && action.id === 'light';
      const isShot = action && action.id === 'shot';
      const isChargedShot = action && action.chargedShot;
      const isBowShot = action && action.bowShot;
      const isFirePunch = action && action.id === 'fire_punch';
      const isGuardBreak = action && action.id === 'guard_break';
      const isThunderSlash = action && action.id === 'thunder_slash';
      const isStormUlt = action && action.id === 'storm_ult';
      const isDragonCombo = action && action.id === 'dragon_combo';
      const isAirLight = action && action.id === 'air_light';
      const isAirShot = action && action.id === 'air_shot';
      const shotProgress = isShot ? Math.max(0, Math.min(1, p.actionTime / Math.max(1, action.duration))) : 0;
      const isUppercut = isLight && p.lightAttackCount >= 4;
      const progress = action ? Math.max(0, Math.min(1, p.actionTime / Math.max(1, action.duration))) : 0;
      const slashProgress = isThunderSlash
        ? (p.actionTime % Math.max(1, action.hitInterval || 500)) / Math.max(1, action.hitInterval || 500)
        : 0;
      const rawExtension = Math.max(0, 1 - Math.abs(progress - 0.42) / 0.38);
      const extension = rawExtension * rawExtension * (3 - 2 * rawExtension);
      const uppercutLift = Math.max(0, 1 - Math.abs(progress - 0.5) / 0.5);
      const landing = !ghost && p.onGround && now < p.landingPoseUntil && !p.blocking;
      const jumping = !ghost && !p.onGround && p.vy < 0 && !(action && action.id === 'dash');
      const falling = !ghost && !p.onGround && p.vy >= 0 && !(action && action.id === 'dash') && !isLight;
      const dash = action && action.id === 'dash';
      const speed = Math.min(1, Math.abs(p.vx) / MOVE_SPEED);
      const runBlend = p.onGround && !p.blocking && !action && !landing ? speed : 0;
      const forwardSpeed = p.vx * dir;
      const gaitPhase = now * (0.012 + speed * 0.008) * (forwardSpeed < 0 ? -1 : 1);
      const breath = Math.sin(now * 0.0032 + p.x * 0.008);
      const idleSway = !ghost && runBlend < 0.05 && p.onGround && !p.blocking
        ? Math.sin(now * 0.0018 + p.x * 0.01)
        : 0;
      const runBob = Math.abs(Math.sin(gaitPhase * 2));
      const bodyBob = !ghost && p.onGround && !landing
        ? (runBlend > 0.05 ? runBob * 1.4 * runBlend : breath * 1.05)
        : 0;
      const jumpLean = jumping ? clamp(forwardSpeed / MOVE_SPEED, -1, 1) * 0.18 : 0;
      const torsoLean = idleSway * 0.07
        + Math.sign(forwardSpeed || 1) * runBlend * 0.1
        + (isLight ? Math.sin(progress * Math.PI) * 0.11 : 0)
        + (isShot ? Math.sin(shotProgress * Math.PI * 2) * 0.18 : 0)
        + (isChargedShot ? Math.sin(progress * Math.PI) * 0.04 : 0)
        + (isBowShot ? Math.sin(Math.min(1, p.actionTime / Math.max(1, action.activeStart)) * Math.PI) * 0.05 : 0)
        + (isGuardBreak ? Math.sin(progress * Math.PI) * 0.1 : 0)
        + (isThunderSlash ? Math.sin(slashProgress * Math.PI * 2) * 0.12 : 0)
        + (isAirLight ? Math.sin(progress * Math.PI) * 0.07 : 0)
        + (isAirShot ? Math.sin(progress * Math.PI) * 0.1 : 0)
        - (isUppercut ? uppercutLift * 0.1 : 0)
        + (dash ? 0.16 : 0)
        + jumpLean
        + (falling ? 0.04 : 0);
      const hipShift = idleSway * 1.4 + Math.sin(gaitPhase) * runBlend * 1.8;
      const color = p.color || '#f4f4f4';
      const outline = color;
      const auraColor = p.id === 'p1' ? '#a855f7' : '#09090d';

      ctx.save();
      ctx.translate(p.x + p.w / 2 + offsetX + hipShift * 0.3, p.y + bodyBob);
      ctx.scale(dir * scale, scale);
      if (p.charging && !ghost) {
        const chargeScale = 1 + Math.sin(now * 0.02) * 0.02;
        ctx.scale(chargeScale, chargeScale);
      }

      let head = { x: idleSway * 0.5, y: 13 - breath * 1.1 };
      let neck = { x: idleSway * 0.35, y: 23 - breath * 0.75 };
      let shoulders = { x: idleSway * 0.3, y: 33 - breath * 1.35 };
      let hip = { x: 0, y: 58 + breath * 0.35 };
      let legs = [-1, 1].map(side => {
        const phase = gaitPhase + (side > 0 ? Math.PI : 0);
        const stride = Math.sin(phase) * 18 * runBlend;
        const lift = Math.max(0, Math.cos(phase)) * 8 * runBlend;
        return [
          { x: hip.x + side * 2.5, y: hip.y },
          { x: hip.x + side * 2 + stride * 0.48, y: 70 - lift * 0.35 },
          { x: hip.x + stride, y: 86 - lift }
        ];
      });
      if (p.onGround && runBlend < 0.05 && !landing && !p.blocking && !action) {
        legs = [
          [{ x: -4, y: 58 }, { x: -4.5, y: 72 }, { x: -5, y: 86 }],
          [{ x: 4, y: 58 }, { x: 4.5, y: 72 }, { x: 5, y: 86 }]
        ];
      }
      const idleArmSway = idleSway * 2.5;
      const armSwing = Math.sin(gaitPhase) * 11 * runBlend;
      const armBend = Math.cos(gaitPhase) * 3 * runBlend;
      let arms = [
        [
          { x: -6, y: 34 - breath },
          { x: -14 - armSwing * 0.35, y: 43 + idleArmSway + armBend },
          { x: -17 - armSwing, y: 53 + idleArmSway + armBend * 0.5 }
        ],
        [
          { x: 6, y: 34 - breath },
          { x: 14 + armSwing * 0.35, y: 43 - idleArmSway - armBend },
          { x: 17 + armSwing, y: 53 - idleArmSway - armBend * 0.5 }
        ]
      ];
      let frontArm = -1;

      if (p.charging && !ghost) {
        legs = [
          [{ x: -4, y: 58 }, { x: -4.5, y: 72 }, { x: -5, y: 86 }],
          [{ x: 4, y: 58 }, { x: 4.5, y: 72 }, { x: 5, y: 86 }]
        ];
        arms = [
          [{ x: -6, y: 34 }, { x: -12, y: 42 }, { x: -3, y: 48 }],
          [{ x: 6, y: 34 }, { x: 12, y: 42 }, { x: 3, y: 48 }]
        ];
        frontArm = 1;
      } else if (isBowShot && !ghost) {
        // Lấy cung: tay trước giữ cung đưa lên, tay sau kéo dây rồi thả.
        const chargeEnd = (typeof action.activeStart === 'number') ? action.activeStart : 600;
        const t = p.actionTime;
        const drawCharge = clamp(t / Math.max(1, chargeEnd), 0, 1);
        const drawEase = drawCharge * drawCharge * (3 - 2 * drawCharge);
        const release = clamp((t - chargeEnd) / 110, 0, 1);
        const relax = clamp((t - (chargeEnd + 110)) / 300, 0, 1);
        // Tay giữ cung: đưa cao ra trước, hạ dần khi thu cung.
        const bowHandX = 40 - relax * 26;
        const bowHandY = 30 + relax * 16;
        // Tay kéo dây: 40 -> 6 khi tụ lực, bật về 40 khi thả, rồi hạ xuống.
        let drawX = 40 - 34 * drawEase;
        drawX += (40 - drawX) * release;
        drawX -= relax * 26;
        let drawY = 30 - 2 * drawEase;
        drawY += (30 - drawY) * release;
        drawY += relax * 16;
        legs = [
          [{ x: -4, y: 58 }, { x: -12, y: 72 }, { x: -16, y: 86 }],
          [{ x: 4, y: 58 }, { x: 10, y: 72 }, { x: 14, y: 86 }]
        ];
        arms = [
          [{ x: -6, y: 34 }, { x: -13, y: 32 }, { x: drawX, y: drawY }],
          [{ x: 6, y: 34 }, { x: 19, y: 33 }, { x: bowHandX, y: bowHandY }]
        ];
        frontArm = 1;
      } else if (isThunderSlash && !ghost) {
        const swing = Math.sin(slashProgress * Math.PI);
        const gripX = 13 + swing * 6;
        const gripY = 25 - swing * 12;
        legs = [
          [{ x: -4, y: 58 }, { x: -14, y: 71 }, { x: -19, y: 86 }],
          [{ x: 4, y: 58 }, { x: 12, y: 71 }, { x: 17, y: 86 }]
        ];
        arms = [
          [{ x: -6, y: 34 }, { x: 1, y: 24 - swing * 4 }, { x: gripX - 2, y: gripY }],
          [{ x: 6, y: 34 }, { x: 12, y: 28 - swing * 5 }, { x: gripX + 2, y: gripY + 5 }]
        ];
        frontArm = 1;
      } else if (isGuardBreak && !ghost) {
        const swing = Math.max(0, Math.min(1, (progress - 0.18) / 0.16));
        const slam = swing * swing * (3 - 2 * swing);
        const impactBlend = Math.max(0, Math.min(1, (progress - 0.34) / 0.06));
        const impactPose = impactBlend * impactBlend * (3 - 2 * impactBlend);
        const headHeight = Math.min(action.height * 0.66 / scale, 70);
        const overheadGripX = (p.w / 2 + action.width / 2) / scale;
        const impactGripX = p.w / (2 * scale);
        const targetGripX = overheadGripX + (impactGripX - overheadGripX) * impactPose;
        const gripX = -44 + (targetGripX + 44) * slam;
        const lift = 18 * impactPose;
        const overheadGripY = p.h / scale - headHeight - 18;
        const impactGripY = p.h / scale - headHeight / 2 - lift / scale;
        const targetGripY = overheadGripY + (impactGripY - overheadGripY) * impactPose;
        const gripY = 28 + (targetGripY - 28) * slam;
        legs = [
          [{ x: -4, y: 58 }, { x: -14, y: 71 }, { x: -19, y: 86 }],
          [{ x: 4, y: 58 }, { x: 12, y: 71 }, { x: 17, y: 86 }]
        ];
        arms = [
          [{ x: -6, y: 34 }, { x: gripX * 0.35, y: 18 - slam * 4 + impactPose * 20 }, { x: gripX - 3, y: gripY - 4 }],
          [{ x: 6, y: 34 }, { x: gripX * 0.55, y: 20 - slam * 8 + impactPose * 22 }, { x: gripX + 3, y: gripY + 4 }]
        ];
        frontArm = 1;
      } else if (isAirLight && !ghost) {
        const handLift = Math.sin(progress * Math.PI) * 1.5;
        arms = [
          [{ x: -6, y: 34 }, { x: 2, y: 23 }, { x: 11, y: 17 + handLift }],
          [{ x: 6, y: 34 }, { x: 11, y: 23 }, { x: 19, y: 17 + handLift }]
        ];
        frontArm = 1;
      } else if (isFirePunch && !ghost) {
        const extension = Math.sin(progress * Math.PI);
        arms = [
          [{ x: -6, y: 34 }, { x: 10, y: 38 }, { x: 30 + extension * 6, y: 40 }],
          [{ x: 6, y: 34 }, { x: 18, y: 38 }, { x: 38 + extension * 4, y: 41 }]
        ];
        frontArm = 1;
      } else if (isAirShot && !ghost) {
        const lower = progress * progress * (3 - 2 * progress);
        arms = [
          [{ x: -6, y: 34 }, { x: 4, y: 40 + lower * 5 }, { x: 7, y: 46 + lower * 7 }],
          [{ x: 6, y: 34 }, { x: -4, y: 40 + lower * 5 }, { x: -7, y: 46 + lower * 7 }]
        ];
        frontArm = 1;
      } else if (p.blocking && !ghost) {
        legs = [
          [{ x: -5, y: 58 }, { x: -13, y: 70 }, { x: -17, y: 86 }],
          [{ x: 5, y: 58 }, { x: 13, y: 70 }, { x: 17, y: 86 }]
        ];
        arms = [
          [{ x: -6, y: 34 }, { x: 8, y: 36 }, { x: 20, y: 33 }],
          [{ x: 6, y: 34 }, { x: 8, y: 43 }, { x: 20, y: 46 }]
        ];
        frontArm = 1;
      } else if (landing) {
        head = { x: 0, y: 30 };
        neck = { x: 0, y: 39 };
        shoulders = { x: 0, y: 48 };
        hip = { x: 0, y: 62 };
        legs = [
          [{ x: -5, y: 62 }, { x: -13, y: 73 }, { x: -20, y: 86 }],
          [{ x: 5, y: 62 }, { x: 17, y: 70 }, { x: 15, y: 86 }]
        ];
        arms = [
          [{ x: -6, y: 48 }, { x: -11, y: 65 }, { x: -17, y: 86 }],
          [{ x: 6, y: 48 }, { x: 11, y: 65 }, { x: 17, y: 86 }]
        ];
      } else if (falling) {
        arms = [
          [{ x: -6, y: 34 }, { x: -17, y: 20 }, { x: -22, y: 5 }],
          [{ x: 6, y: 34 }, { x: 17, y: 20 }, { x: 22, y: 5 }]
        ];
        legs = [
          [{ x: -5, y: 58 }, { x: -15, y: 68 }, { x: -24, y: 75 }],
          [{ x: 5, y: 58 }, { x: 14, y: 68 }, { x: 23, y: 74 }]
        ];
      } else if (jumping) {
        arms = [
          [{ x: -6, y: 34 }, { x: -12, y: 39 }, { x: -21, y: 43 }],
          [{ x: 6, y: 34 }, { x: 16, y: 22 }, { x: 12, y: 8 }]
        ];
        legs = [
          [{ x: -3, y: 58 }, { x: -3, y: 72 }, { x: -4, y: 86 }],
          [{ x: 4, y: 58 }, { x: 14, y: 43 }, { x: 13, y: 59 }]
        ];
        frontArm = 1;
      } else if (dash) {
        head = { x: 7, y: 15 };
        neck = { x: 5, y: 25 };
        shoulders = { x: 4, y: 34 };
        hip = { x: 0, y: 58 };
        arms = [
          [{ x: -2, y: 34 }, { x: -16, y: 38 }, { x: -29, y: 43 }],
          [{ x: 10, y: 34 }, { x: 20, y: 27 }, { x: 32, y: 29 }]
        ];
        legs = [
          [{ x: -3, y: 58 }, { x: -17, y: 67 }, { x: -30, y: 71 }],
          [{ x: 4, y: 58 }, { x: 17, y: 66 }, { x: 29, y: 69 }]
        ];
      } else if (isStormUlt && !ghost) {
        const pose = getStormPose(p);
        legs = [
          [{ x: -5, y: 58 }, { x: -16, y: 71 }, { x: -22, y: 86 }],
          [{ x: 5, y: 58 }, { x: 14, y: 71 }, { x: 19, y: 86 }]
        ];
        arms = [
          [{ x: -6, y: 34 }, { x: -4, y: 44 }, { x: pose.handX * 0.42, y: pose.handY + 13 }],
          [{ x: 6, y: 34 }, { x: pose.handX * 0.58, y: pose.handY + 3 }, { x: pose.handX, y: pose.handY }]
        ];
        frontArm = 1;
      } else if (isDragonCombo && !ghost) {
        const secondStart = (typeof action.secondHitStart === 'number') ? action.secondHitStart : 560;
        if (p.actionTime < secondStart) {
          // Nhịp 1: móc hàm từ dưới lên, tay trước vung qua mặt.
          const firstStart = (typeof action.firstHitStart === 'number') ? action.firstHitStart : 360;
          const swingStart = Math.max(60, firstStart - 180);
          const pull = clamp((p.actionTime - 60) / Math.max(1, swingStart - 60), 0, 1);
          const strike = clamp((p.actionTime - swingStart) / Math.max(1, firstStart - swingStart), 0, 1);
          const ease = strike * strike * (3 - 2 * strike);
          const wind = pull * (1 - strike);
          const fistX = -6 + 42 * ease;
          const fistY = 50 - 34 * ease + wind * 5;
          arms = [
            [{ x: -6, y: 34 }, { x: -14, y: 42 }, { x: -16, y: 51 }],
            [{ x: 6, y: 34 }, { x: -4 + 12 * ease, y: 43 - 3 * ease + wind * 4 }, { x: fistX, y: fistY }]
          ];
          frontArm = 1;
          legs = [
            [{ x: -5, y: 58 }, { x: -14, y: 71 }, { x: -20, y: 86 }],
            [{ x: 5, y: 58 }, { x: 15, y: 69 }, { x: 24, y: 85 }]
          ];
        } else {
          // Nhịp 2: hai tay đẩy tới, đẩy lùi đối thủ.
          const secondEnd = (typeof action.secondHitEnd === 'number') ? action.secondHitEnd : 900;
          const push = clamp((p.actionTime - secondStart) / Math.max(1, secondEnd - secondStart), 0, 1);
          const ease = push * push * (3 - 2 * push);
          arms = [
            [{ x: -6, y: 34 }, { x: 8 + 4 * ease, y: 39 }, { x: 18 + 16 * ease, y: 34 - 2 * ease }],
            [{ x: 6, y: 34 }, { x: 12 + 5 * ease, y: 45 }, { x: 22 + 18 * ease, y: 44 }]
          ];
          frontArm = 1;
          legs = [
            [{ x: -5, y: 58 }, { x: -17, y: 70 }, { x: -24, y: 86 }],
            [{ x: 6, y: 58 }, { x: 14, y: 70 }, { x: 19, y: 86 }]
          ];
        }
      } else if (isUppercut) {
        const side = p.uppercutSide === -1 ? -1 : 1;
        const arm = side < 0 ? 0 : 1;
        head = { x: -2 * uppercutLift, y: 13 };
        neck = { x: -1 * uppercutLift, y: 23 };
        arms = [
          [{ x: -6, y: 34 }, { x: -15, y: 44 }, { x: -19, y: 53 }],
          [{ x: 6, y: 34 }, { x: 15, y: 44 }, { x: 19, y: 53 }]
        ];
        arms[arm] = [
          { x: side * 6, y: 34 },
          { x: side * 13, y: 25 },
          { x: 10, y: 9 - uppercutLift * 8 }
        ];
        frontArm = arm;
      } else if (isShot) {
        const ease = value => {
          const t = Math.max(0, Math.min(1, value));
          return t * t * (3 - 2 * t);
        };
        let fistX = 17;
        let fistY = 53;
        if (shotProgress < 0.2) {
          const t = ease(shotProgress / 0.2);
          fistX = 17 - 29 * t;
          fistY = 53 - 6 * t;
        } else if (shotProgress < 0.42) {
          const t = ease((shotProgress - 0.2) / 0.22);
          fistX = -12 + 57 * t;
          fistY = 47 - 10 * t;
        } else if (shotProgress < 0.76) {
          const pulse = Math.sin(now * 0.025) * 1.5;
          fistX = 45 + pulse;
          fistY = 37 - pulse * 0.35;
        } else {
          const t = ease((shotProgress - 0.76) / 0.24);
          fistX = 45 - 28 * t;
          fistY = 37 + 16 * t;
        }
        const shoulder = { x: 6, y: 34 - breath };
        arms[0] = [
          { x: -6, y: 34 - breath },
          { x: -12, y: 43 },
          { x: -3, y: 49 }
        ];
        arms[1] = [
          shoulder,
          {
            x: shoulder.x + (fistX - shoulder.x) * 0.52,
            y: shoulder.y + (fistY - shoulder.y) * 0.52 - 3
          },
          { x: fistX, y: fistY }
        ];
        frontArm = 1;
      } else if (isLight) {
        const leadSide = p.lightAttackCount % 2 === 0 ? -1 : 1;
        arms = [
          [{ x: -6, y: 34 }, { x: -14, y: 43 }, { x: -17, y: 52 }],
          [{ x: 6, y: 34 }, { x: 14, y: 43 }, { x: 17, y: 52 }]
        ];
        const lead = leadSide < 0 ? 0 : 1;
        const shoulder = { x: leadSide * 6, y: 34 - breath };
        const fist = { x: 10 + 31 * extension, y: 40 - 5 * extension };
        const elbowBend = (1 - extension) * 6;
        arms[lead] = [
          shoulder,
          {
            x: shoulder.x + (fist.x - shoulder.x) * 0.5 + leadSide * elbowBend,
            y: shoulder.y + (fist.y - shoulder.y) * 0.5 - elbowBend * 0.35
          },
          fist
        ];
        frontArm = lead;
      }

      const chestLift = breath * 1.4 + runBob * runBlend * 0.8;
      shoulders.y -= chestLift;
      neck.y -= chestLift * 0.55;
      head.y -= chestLift * 0.35;
      arms = arms.map(limb => limb.map((point, index) => {
        const adjusted = { x: point.x + hipShift * 0.5, y: point.y - (index === 0 ? chestLift : 0) };
        const dx = adjusted.x - hip.x;
        const dy = adjusted.y - hip.y;
        return {
          x: hip.x + dx * Math.cos(torsoLean) - dy * Math.sin(torsoLean),
          y: hip.y + dx * Math.sin(torsoLean) + dy * Math.cos(torsoLean)
        };
      }));
      const rotateTorsoPoint = point => {
        const dx = point.x - hip.x;
        const dy = point.y - hip.y;
        return {
          x: hip.x + dx * Math.cos(torsoLean) - dy * Math.sin(torsoLean),
          y: hip.y + dx * Math.sin(torsoLean) + dy * Math.cos(torsoLean)
        };
      };
      head = rotateTorsoPoint({ x: head.x + hipShift * 0.5, y: head.y });
      neck = rotateTorsoPoint({ x: neck.x + hipShift * 0.5, y: neck.y });
      shoulders = rotateTorsoPoint({ x: shoulders.x + hipShift * 0.5, y: shoulders.y });

      for (let i = 0; i < legs.length; i++) drawStickLimb(ctx, legs[i], color, outline, 5, auraColor);
      const backArm = frontArm === 0 ? 1 : 0;
      const topArm = frontArm < 0 ? 1 : frontArm;
      drawStickLimb(ctx, arms[backArm], color, outline, 4, auraColor);
      const leftShoulder = { x: shoulders.x - 7, y: shoulders.y };
      const rightShoulder = { x: shoulders.x + 7, y: shoulders.y };
      drawStickSegment(ctx, neck, leftShoulder, color, outline, 5, auraColor);
      drawStickSegment(ctx, neck, rightShoulder, color, outline, 5, auraColor);
      drawStickSegment(ctx, leftShoulder, rightShoulder, color, outline, 4, auraColor);
      drawStickSegment(ctx, shoulders, hip, color, outline, 6, auraColor);
      drawStickSegment(ctx, { x: hip.x - 5, y: hip.y }, { x: hip.x + 5, y: hip.y }, color, outline, 4, auraColor);
      drawStickLimb(ctx, arms[topArm], color, outline, 4, auraColor);

      // Cung năng lượng vẽ trong hệ toạ độ nhân vật để khớp chính xác tay cầm.
      if (isBowShot && !ghost && p.actionTime <= ((action.activeStart || 300) + 450)) {
        drawEnergyBow(ctx, p, arms[topArm][2], arms[backArm][2], now);
      }

      ctx.fillStyle = '#f3e7d8';
      ctx.strokeStyle = outline;
      ctx.lineWidth = 2.5;
      ctx.shadowColor = auraColor;
      ctx.shadowBlur = 5;
      ctx.beginPath();
      ctx.arc(head.x, head.y, 9, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.shadowBlur = 0;
      ctx.fillStyle = outline;
      ctx.beginPath();
      ctx.arc(head.x + 3, head.y - 1, 1.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    function drawStickLimb(ctx, points, color, outline, width, auraColor) {
      drawStickSegment(ctx, points[0], points[1], color, outline, width, auraColor);
      drawStickSegment(ctx, points[1], points[2], color, outline, width, auraColor);
    }

    function drawStickSegment(ctx, start, end, color, outline, width, auraColor) {
      ctx.lineCap = 'round';
      ctx.shadowColor = auraColor;
      ctx.shadowBlur = 4;
      ctx.strokeStyle = outline;
      ctx.lineWidth = width + 2.5;
      ctx.beginPath();
      ctx.moveTo(start.x, start.y);
      ctx.lineTo(end.x, end.y);
      ctx.stroke();
      ctx.shadowBlur = 0;
      ctx.strokeStyle = color;
      ctx.lineWidth = width;
      ctx.beginPath();
      ctx.moveTo(start.x, start.y);
      ctx.lineTo(end.x, end.y);
      ctx.stroke();
    }

    ctx.restore();
  }

  // J+J+O: nhịp 1 móc hàm gây choáng, nhịp 2 đẩy lùi gây sát thương.
  // Màu hiệu ứng theo nhân vật: P1 tím/đen, P2 đỏ/đen.
  function drawDragonComboEffect(ctx, p, hb, now) {
    const m = p.action;
    if (!m) return;
    const t = p.actionTime;
    const dir = p.facing;
    const scale = p.h / 86;
    const isP1 = p.id === 'p1';
    const dark = isP1 ? '#0b0112' : '#120104';
    const shadow = isP1 ? '#2a0a44' : '#32050c';
    const primary = isP1 ? '#7c3aed' : '#df1932';
    const bright = isP1 ? '#d8b4fe' : '#ff9aa5';
    const core = isP1 ? '#f7edff' : '#fff0ed';
    const firstStart = (typeof m.firstHitStart === 'number') ? m.firstHitStart : m.activeStart;
    const firstEnd = (typeof m.firstHitEnd === 'number') ? m.firstHitEnd : m.activeEnd;
    const secondStart = (typeof m.secondHitStart === 'number') ? m.secondHitStart : (m.activeStart + 300);
    const secondEnd = (typeof m.secondHitEnd === 'number') ? m.secondHitEnd : m.activeEnd;
    const baseX = p.x + p.w / 2;
    const bodyCy = p.y + p.h * 0.5;

    ctx.save();

    // Hào quang màu nhân vật trong suốt chiêu.
    ctx.globalCompositeOperation = 'source-over';
    ctx.globalAlpha = 0.18;
    const aura = ctx.createRadialGradient(baseX, bodyCy, 4, baseX, bodyCy, 62 * scale);
    aura.addColorStop(0, primary);
    aura.addColorStop(0.5, shadow);
    aura.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = aura;
    ctx.beginPath();
    ctx.ellipse(baseX, bodyCy, 54 * scale, 64 * scale, 0, 0, Math.PI * 2);
    ctx.fill();

    if (t < secondStart) {
      // --- Nhịp 1: đấm móc hàm ---
      const swingStart = Math.max(60, firstStart - 180);
      const wind = clamp((t - 40) / Math.max(1, swingStart - 40), 0, 1);
      const strike = clamp((t - swingStart) / Math.max(1, firstStart - swingStart), 0, 1);
      const ease = strike * strike * (3 - 2 * strike);
      const hookFade = 1 - clamp((t - firstEnd) / Math.max(1, secondStart - firstEnd), 0, 1);
      const fistLocalX = -6 + 42 * ease;
      const fistLocalY = 50 - 34 * ease;
      const fistX = baseX + dir * fistLocalX * scale;
      const fistY = p.y + fistLocalY * scale;
      const shoulderX = baseX + dir * 6 * scale;
      const shoulderY = p.y + 34 * scale;

      // Năng lượng tụ ở nắm đấm trước khi vung.
      const chargeA = clamp(wind * (1 - strike), 0, 1);
      if (chargeA > 0.02) {
        ctx.globalCompositeOperation = 'lighter';
        ctx.globalAlpha = 0.25 + chargeA * 0.55;
        const cg = ctx.createRadialGradient(fistX, fistY, 1, fistX, fistY, 22 * scale * chargeA + 4);
        cg.addColorStop(0, core);
        cg.addColorStop(0.35, bright);
        cg.addColorStop(0.7, primary);
        cg.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = cg;
        ctx.beginPath();
        ctx.arc(fistX, fistY, 22 * scale * chargeA + 4, 0, Math.PI * 2);
        ctx.fill();
      }

      if (strike > 0.01) {
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';

        // Vệt móc hàm: nền tối trước, rồi mới phủ màu phát sáng.
        ctx.beginPath();
        ctx.moveTo(shoulderX - dir * 18 * scale, shoulderY + 18 * scale);
        ctx.quadraticCurveTo(baseX + dir * 44 * scale, p.y + 46 * scale, fistX, fistY);
        ctx.globalCompositeOperation = 'source-over';
        ctx.globalAlpha = 0.55 * strike * hookFade;
        ctx.strokeStyle = dark;
        ctx.lineWidth = 13 * scale;
        ctx.stroke();
        ctx.globalAlpha = 0.7 * strike * hookFade;
        ctx.strokeStyle = shadow;
        ctx.lineWidth = 9 * scale;
        ctx.stroke();
        ctx.globalCompositeOperation = 'lighter';
        ctx.globalAlpha = 0.85 * strike * hookFade;
        ctx.strokeStyle = primary;
        ctx.lineWidth = 5 * scale;
        ctx.stroke();
        ctx.globalAlpha = 0.95 * strike * hookFade;
        ctx.strokeStyle = bright;
        ctx.lineWidth = 2 * scale;
        ctx.stroke();

        // Tia tốc độ phía sau nắm đấm.
        ctx.globalAlpha = 0.4 * strike * hookFade;
        ctx.strokeStyle = bright;
        ctx.lineWidth = 1.6 * scale;
        for (let i = 0; i < 4; i++) {
          const off = (i - 1.5) * 5 * scale;
          ctx.beginPath();
          ctx.moveTo(fistX - dir * (14 + i * 6) * scale, fistY + off);
          ctx.lineTo(fistX - dir * (34 + i * 8) * scale, fistY + off * 1.3);
          ctx.stroke();
        }

        // Điểm va chạm ở hàm khi đòn bắt đầu ăn.
        if (t >= firstStart) {
          const burst = clamp((t - firstStart) / 170, 0, 1);
          const alpha = (1 - burst) * hookFade;
          ctx.globalAlpha = alpha;
          ctx.strokeStyle = core;
          ctx.lineWidth = 3 * scale;
          for (let i = 0; i < 8; i++) {
            const a = (i / 8) * Math.PI * 2 + 0.2;
            const r0 = 6 * scale;
            const r1 = (16 + burst * 22) * scale;
            ctx.beginPath();
            ctx.moveTo(fistX + Math.cos(a) * r0, fistY + Math.sin(a) * r0);
            ctx.lineTo(fistX + Math.cos(a) * r1, fistY + Math.sin(a) * r1);
            ctx.stroke();
          }
          const ig = ctx.createRadialGradient(fistX, fistY, 1, fistX, fistY, 22 * scale);
          ig.addColorStop(0, core);
          ig.addColorStop(0.4, bright);
          ig.addColorStop(1, 'rgba(0,0,0,0)');
          ctx.globalAlpha = alpha * 0.9;
          ctx.fillStyle = ig;
          ctx.beginPath();
          ctx.arc(fistX, fistY, 22 * scale, 0, Math.PI * 2);
          ctx.fill();
        }
      }

      ctx.restore();
      return;
    }

    // --- Nhịp 2: đẩy lùi gây sát thương ---
    const push = clamp((t - secondStart) / Math.max(1, secondEnd - secondStart), 0, 1);
    const ease = push * push * (3 - 2 * push);
    const pushFade = t > secondEnd
      ? clamp(1 - (t - secondEnd) / Math.max(1, m.duration - secondEnd), 0, 1)
      : 1;
    const cy = hb.y + hb.h / 2;
    const waveX = hb.x + (dir === 1 ? hb.w * 0.22 : hb.w * 0.78);

    // Vùng tối phía sau lực đẩy.
    ctx.globalCompositeOperation = 'source-over';
    ctx.globalAlpha = 0.32 * (1 - push * 0.25) * pushFade;
    const back = ctx.createRadialGradient(waveX, cy, 2, waveX, cy, 62 * scale);
    back.addColorStop(0, shadow);
    back.addColorStop(0.6, dark);
    back.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = back;
    ctx.beginPath();
    ctx.ellipse(waveX, cy, 62 * scale, 44 * scale, 0, 0, Math.PI * 2);
    ctx.fill();

    // Sóng xung kích hình quạt hướng ra trước.
    ctx.save();
    ctx.translate(waveX, cy);
    ctx.scale(dir, 1);
    ctx.globalCompositeOperation = 'lighter';
    for (let i = 0; i < 3; i++) {
      const wp = clamp(ease * 1.45 - i * 0.18, 0, 1);
      if (wp <= 0) continue;
      const r = (16 + wp * 56) * scale;
      ctx.globalAlpha = (1 - wp) * 0.85 * pushFade;
      ctx.strokeStyle = i === 0 ? core : (i === 1 ? bright : primary);
      ctx.lineWidth = (i === 0 ? 5 : 3) * (1 - wp * 0.35) * scale;
      ctx.beginPath();
      ctx.arc(0, 0, r, -0.95, 0.95);
      ctx.stroke();
    }

    // Lõi lực đẩy.
    ctx.globalAlpha = 0.8 * (1 - push * 0.45) * pushFade;
    const pushGrad = ctx.createRadialGradient(0, 0, 1, 0, 0, 34 * scale);
    pushGrad.addColorStop(0, core);
    pushGrad.addColorStop(0.32, bright);
    pushGrad.addColorStop(0.75, primary);
    pushGrad.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = pushGrad;
    ctx.beginPath();
    ctx.arc(0, 0, 34 * scale, 0, Math.PI * 2);
    ctx.fill();

    // Tia tốc độ.
    ctx.globalCompositeOperation = 'source-over';
    ctx.globalAlpha = 0.55 * (1 - push * 0.3) * pushFade;
    ctx.strokeStyle = bright;
    ctx.lineWidth = 1.7 * scale;
    for (let i = 0; i < 5; i++) {
      const oy = (i - 2) * 9 * scale;
      const len = (18 + i * 7) * scale;
      ctx.beginPath();
      ctx.moveTo(-6 * scale, oy);
      ctx.lineTo(6 * scale + len, oy * 1.1);
      ctx.stroke();
    }
    ctx.restore();

    // Nháy sáng lúc đẩy.
    if (t >= secondStart && t < secondStart + 180) {
      const f = 1 - (t - secondStart) / 180;
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = f * 0.7 * pushFade;
      const flash = ctx.createRadialGradient(waveX, cy, 1, waveX, cy, 50 * scale);
      flash.addColorStop(0, core);
      flash.addColorStop(0.35, bright);
      flash.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = flash;
      ctx.beginPath();
      ctx.arc(waveX, cy, 50 * scale, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.restore();
  }

  function getStormPose(p) {
    const m = p.action || {};
    const t = p.actionTime || 0;
    const activeStart = m.activeStart || 280;
    const activeEnd = m.activeEnd || 700;
    const smooth = function (v) {
      v = clamp(v, 0, 1);
      return v * v * (3 - 2 * v);
    };
    const raise = smooth(t / Math.max(1, activeStart));
    const cast = smooth((t - activeStart) / Math.max(1, activeEnd - activeStart));
    return {
      raise: raise,
      cast: cast,
      handX: 18 + cast * 20,
      handY: 36 - raise * 22 + cast * 20
    };
  }

  // S+O: nhan vat cam quyen truong, gom nang luong roi gieo no
  function drawStormScepter(ctx, p, now) {
    const scale = p.h / 86;
    const dir = p.facing || 1;
    const pose = getStormPose(p);
    const isP1 = p.id === 'p1';
    const dark = isP1 ? '#0d0114' : '#120103';
    const shadow = isP1 ? '#240638' : '#26050a';
    const primary = isP1 ? '#7c3aed' : '#df1932';
    const bright = isP1 ? '#d8b4fe' : '#ff9aa5';
    const core = isP1 ? '#f7edff' : '#fff0ed';
    const gripX = p.x + p.w / 2 + dir * pose.handX * scale;
    const gripY = p.y + pose.handY * scale;
    const angle = -1.18 + pose.raise * 0.16 + pose.cast * 1.2;
    const len = 62 * scale;
    const charge = clamp(p.actionTime / Math.max(1, p.action.activeStart), 0, 1);
    const burstAge = p.actionTime - p.action.activeStart;
    const pulse = 0.82 + 0.18 * Math.sin(now * 0.02);

    ctx.save();
    ctx.translate(gripX, gripY);
    ctx.scale(dir, 1);
    ctx.rotate(angle);
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    // than quyen truong
    ctx.strokeStyle = dark;
    ctx.lineWidth = 7 * scale;
    ctx.beginPath();
    ctx.moveTo(-20 * scale, 0);
    ctx.lineTo(len * 0.74, 0);
    ctx.stroke();
    ctx.strokeStyle = shadow;
    ctx.lineWidth = 4.5 * scale;
    ctx.beginPath();
    ctx.moveTo(-18 * scale, 0);
    ctx.lineTo(len * 0.72, 0);
    ctx.stroke();
    ctx.strokeStyle = primary;
    ctx.lineWidth = 2.4 * scale;
    ctx.beginPath();
    ctx.moveTo(-16 * scale, -1 * scale);
    ctx.lineTo(len * 0.7, -1 * scale);
    ctx.stroke();
    ctx.globalAlpha = 0.85;
    ctx.strokeStyle = bright;
    ctx.lineWidth = 1 * scale;
    ctx.beginPath();
    ctx.moveTo(-12 * scale, -1.7 * scale);
    ctx.lineTo(len * 0.66, -1.7 * scale);
    ctx.stroke();
    ctx.globalAlpha = 1;

    // quai nam
    for (let i = 0; i < 3; i++) {
      const gx = (-12 + i * 7) * scale;
      ctx.strokeStyle = i % 2 ? bright : dark;
      ctx.lineWidth = 2.2 * scale;
      ctx.beginPath();
      ctx.moveTo(gx, -4 * scale);
      ctx.lineTo(gx, 4 * scale);
      ctx.stroke();
    }

    // dau quyen truong: hai nhanh cong + vien da
    ctx.strokeStyle = dark;
    ctx.lineWidth = 6 * scale;
    ctx.beginPath();
    ctx.moveTo(len * 0.62, 0);
    ctx.quadraticCurveTo(len * 0.82, -16 * scale, len * 1.02, -6 * scale);
    ctx.moveTo(len * 0.62, 0);
    ctx.quadraticCurveTo(len * 0.82, 16 * scale, len * 1.02, 6 * scale);
    ctx.stroke();
    ctx.strokeStyle = primary;
    ctx.lineWidth = 3.2 * scale;
    ctx.beginPath();
    ctx.moveTo(len * 0.62, 0);
    ctx.quadraticCurveTo(len * 0.82, -16 * scale, len * 1.02, -6 * scale);
    ctx.moveTo(len * 0.62, 0);
    ctx.quadraticCurveTo(len * 0.82, 16 * scale, len * 1.02, 6 * scale);
    ctx.stroke();
    ctx.globalAlpha = 0.8;
    ctx.strokeStyle = bright;
    ctx.lineWidth = 1 * scale;
    ctx.beginPath();
    ctx.moveTo(len * 0.66, -1 * scale);
    ctx.quadraticCurveTo(len * 0.84, -15 * scale, len * 1.01, -6 * scale);
    ctx.moveTo(len * 0.66, 1 * scale);
    ctx.quadraticCurveTo(len * 0.84, 15 * scale, len * 1.01, 6 * scale);
    ctx.stroke();
    ctx.globalAlpha = 1;

    // vien nang luong o dau truong
    const gemX = len * 0.78;
    const gemR = 9 * scale * pulse;
    const gemGlow = ctx.createRadialGradient(gemX, 0, 0, gemX, 0, gemR * 2.6);
    gemGlow.addColorStop(0, core);
    gemGlow.addColorStop(0.22, bright);
    gemGlow.addColorStop(0.56, primary);
    gemGlow.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = gemGlow;
    ctx.beginPath();
    ctx.arc(gemX, 0, gemR * 2.6, 0, Math.PI * 2);
    ctx.fill();
    const gem = ctx.createRadialGradient(gemX - gemR * 0.25, -gemR * 0.3, 0, gemX, 0, gemR);
    gem.addColorStop(0, core);
    gem.addColorStop(0.45, bright);
    gem.addColorStop(1, primary);
    ctx.fillStyle = gem;
    ctx.beginPath();
    ctx.arc(gemX, 0, gemR, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = dark;
    ctx.lineWidth = 1.6 * scale;
    ctx.stroke();

    // gom nang luong truoc khi no
    if (p.actionTime < p.action.activeStart) {
      const tipX = len * 0.86;
      const orbR = (5 + charge * 16) * scale;
      const orbGlow = ctx.createRadialGradient(tipX, 0, 0, tipX, 0, orbR * 2.2);
      orbGlow.addColorStop(0, core);
      orbGlow.addColorStop(0.35, bright);
      orbGlow.addColorStop(0.7, primary);
      orbGlow.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = 0.85;
      ctx.fillStyle = orbGlow;
      ctx.beginPath();
      ctx.arc(tipX, 0, orbR * 2.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.save();
      ctx.translate(tipX, 0);
      ctx.rotate(now * 0.004);
      ctx.strokeStyle = bright;
      ctx.globalAlpha = 0.6;
      ctx.lineWidth = 1.6 * scale;
      for (let i = 0; i < 3; i++) {
        ctx.beginPath();
        ctx.ellipse(0, 0, orbR * (1.2 + i * 0.22), orbR * 0.32, i * 1.1, 0, Math.PI * 2);
        ctx.stroke();
      }
      ctx.restore();
    }

    // anh sang con lai ngay sau vu no
    if (burstAge >= 0 && burstAge < 220) {
      const fade = 1 - burstAge / 220;
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = fade * 0.9;
      const flash = ctx.createRadialGradient(len * 0.86, 0, 0, len * 0.86, 0, 40 * scale);
      flash.addColorStop(0, core);
      flash.addColorStop(0.4, bright);
      flash.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = flash;
      ctx.beginPath();
      ctx.arc(len * 0.86, 0, 40 * scale, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  // Vu no phu kin vung hitbox, mau theo nhan vat (P1 den tim / P2 do den)
  function drawScepterNukeExplosion(ctx, p, hb, now) {
    const m = p.action;
    const t = p.actionTime;
    const start = m.activeStart || 280;
    const end = m.activeEnd || 700;
    const isP1 = p.id === 'p1';
    const dark = isP1 ? '#0b0112' : '#120104';
    const shadow = isP1 ? '#2a0a44' : '#32050c';
    const primary = isP1 ? '#7c3aed' : '#df1932';
    const bright = isP1 ? '#d8b4fe' : '#ff9aa5';
    const core = isP1 ? '#f7edff' : '#fff0ed';
    const cx = hb.x + hb.w / 2;
    const cy = hb.y + hb.h / 2;
    const baseR = Math.max(hb.w, hb.h) * 0.5;

    ctx.save();
    if (t < start) {
      // bao truoc: nang luong tu tu hoi tu tai vung no
      const f = clamp(t / Math.max(1, start), 0, 1);
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = 0.18 + f * 0.4;
      const glow = ctx.createRadialGradient(cx, cy, 2, cx, cy, baseR * (0.35 + f * 0.7));
      glow.addColorStop(0, core);
      glow.addColorStop(0.4, primary);
      glow.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(cx, cy, baseR * (0.35 + f * 0.7), 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
      return;
    }

    const duration = Math.max(1, (m.visualEnd || m.duration) - start);
    const age = t - start;
    const active = end - start;
    const burst = clamp(age / 260, 0, 1);
    const grow = burst * burst * (3 - 2 * burst);
    const fade = age > active ? clamp((age - active) / Math.max(1, duration - active), 0, 1) : 0;
    const alpha = 1 - fade;
    const rx = baseR * (0.5 + grow * 0.85);
    const ry = baseR * (0.42 + grow * 0.72);
    const spin = now * 0.002;

    // quang mau toi phia sau vu no
    ctx.globalCompositeOperation = 'source-over';
    ctx.globalAlpha = alpha * 0.75;
    const aura = ctx.createRadialGradient(cx, cy, 2, cx, cy, rx * 1.05);
    aura.addColorStop(0, shadow);
    aura.addColorStop(0.55, dark);
    aura.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = aura;
    ctx.beginPath();
    ctx.ellipse(cx, cy, rx * 1.05, ry * 1.1, 0, 0, Math.PI * 2);
    ctx.fill();

    // loi no phu kin hitbox
    ctx.globalCompositeOperation = 'lighter';
    ctx.globalAlpha = alpha * 0.95;
    const blast = ctx.createRadialGradient(cx - rx * 0.15, cy - ry * 0.18, 2, cx, cy, rx);
    blast.addColorStop(0, core);
    blast.addColorStop(0.2, bright);
    blast.addColorStop(0.5, primary);
    blast.addColorStop(0.78, shadow);
    blast.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = blast;
    ctx.beginPath();
    ctx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2);
    ctx.fill();

    // song xung kich lan rong
    for (let i = 0; i < 3; i++) {
      const wave = clamp((age - i * 70) / 420, 0, 1);
      if (wave <= 0) continue;
      ctx.globalAlpha = alpha * (1 - wave) * 0.85;
      ctx.strokeStyle = i === 0 ? core : (i === 1 ? bright : primary);
      ctx.lineWidth = (i === 0 ? 4 : 2.5) * (1 - wave * 0.5);
      ctx.beginPath();
      ctx.ellipse(cx, cy, baseR * (0.5 + wave * 1.1), baseR * (0.4 + wave * 0.9), 0, 0, Math.PI * 2);
      ctx.stroke();
    }

    // cac loi lua / nang luong nhon tua ra
    const spikes = 16;
    for (let i = 0; i < spikes; i++) {
      const angle = (i / spikes) * Math.PI * 2 + spin;
      const wobble = 0.72 + 0.28 * Math.sin(now * 0.012 + i * 1.7);
      const inner = baseR * (0.34 + grow * 0.48);
      const outer = baseR * (0.52 + grow * 0.95) * wobble;
      const spread = 0.22;
      const ox = cx + Math.cos(angle) * outer;
      const oy = cy + Math.sin(angle) * outer * 0.9;
      const grad = ctx.createLinearGradient(cx, cy, ox, oy);
      grad.addColorStop(0, shadow);
      grad.addColorStop(0.45, primary);
      grad.addColorStop(1, bright);
      ctx.globalAlpha = alpha * 0.75;
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(angle - spread) * inner, cy + Math.sin(angle - spread) * inner * 0.9);
      ctx.lineTo(ox, oy);
      ctx.lineTo(cx + Math.cos(angle + spread) * inner, cy + Math.sin(angle + spread) * inner * 0.9);
      ctx.closePath();
      ctx.fill();
    }

    // khoi den cuon quanh
    ctx.globalCompositeOperation = 'source-over';
    for (let i = 0; i < 9; i++) {
      const angle = i * Math.PI * 2 / 9 + spin * 0.6;
      const dist = baseR * (0.25 + grow * 0.7);
      const sx = cx + Math.cos(angle) * dist;
      const sy = cy + Math.sin(angle) * dist * 0.65 - age * 0.02;
      const sr = baseR * (0.16 + 0.12 * Math.sin(i * 2.1 + now * 0.004));
      ctx.globalAlpha = alpha * 0.3;
      ctx.fillStyle = dark;
      ctx.beginPath();
      ctx.arc(sx, sy, Math.max(2, sr), 0, Math.PI * 2);
      ctx.fill();
    }

    // chop sang manh luc vua no
    if (age < 200) {
      const flash = 1 - age / 200;
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = flash * 0.9;
      ctx.fillStyle = core;
      ctx.beginPath();
      ctx.arc(cx, cy, baseR * (0.6 + flash * 0.5), 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  function drawBlockShield(ctx, p, now) {
    const scale = p.h / 86;
    const dir = p.facing || 1;
    const centerX = p.x + p.w / 2 + dir * 25 * scale;
    const centerY = p.y + 40 * scale;
    const isP1 = p.id === 'p1';
    const primary = isP1 ? '#8b5cf6' : '#ef3325';
    const bright = isP1 ? '#d8b4fe' : '#ff9b78';
    const dark = isP1 ? '#160625' : '#1a0305';
    const pulse = 0.82 + 0.18 * Math.sin(now * 0.014);

    ctx.save();
    ctx.translate(centerX, centerY);
    ctx.scale(dir * scale, scale);
    ctx.lineJoin = 'round';

    const fill = ctx.createLinearGradient(-18, 0, 20, 0);
    fill.addColorStop(0, isP1 ? 'rgba(20,5,36,0.94)' : 'rgba(24,3,5,0.94)');
    fill.addColorStop(0.55, isP1 ? 'rgba(91,33,182,0.74)' : 'rgba(153,17,24,0.76)');
    fill.addColorStop(1, isP1 ? 'rgba(18,4,32,0.9)' : 'rgba(25,3,5,0.9)');
    ctx.globalAlpha = 0.78 * pulse;
    ctx.fillStyle = fill;
    ctx.beginPath();
    ctx.moveTo(-12, -25);
    ctx.quadraticCurveTo(5, -33, 17, -23);
    ctx.quadraticCurveTo(25, 0, 17, 23);
    ctx.quadraticCurveTo(4, 33, -12, 25);
    ctx.quadraticCurveTo(-20, 0, -12, -25);
    ctx.closePath();
    ctx.fill();

    ctx.globalAlpha = 0.9 * pulse;
    ctx.shadowColor = primary;
    ctx.shadowBlur = 12;
    ctx.strokeStyle = dark;
    ctx.lineWidth = 7;
    ctx.stroke();
    ctx.shadowBlur = 5;
    ctx.strokeStyle = primary;
    ctx.lineWidth = 2.5;
    ctx.stroke();

    ctx.globalAlpha = 0.82 * pulse;
    ctx.strokeStyle = bright;
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.moveTo(-8, -16);
    ctx.quadraticCurveTo(7, -21, 12, -13);
    ctx.lineTo(14, 2);
    ctx.quadraticCurveTo(7, 16, -5, 18);
    ctx.stroke();
    ctx.restore();
  }

  function drawAirShotSpears(ctx, p, actionTime) {
    const move = p.action;
    const radius = move.arcRadius || 140;
    const activeSpan = Math.max(1, move.activeEnd - move.activeStart);
    const progress = clamp((actionTime - move.activeStart) / activeSpan, 0, 1);
    const length = radius * (0.78 + 0.22 * progress);
    const originX = p.x + p.w / 2;
    const originY = p.y + p.h;
    const isP1 = p.id === 'p1';
    const dark = isP1 ? '#170526' : '#1a0305';
    const primary = isP1 ? '#6d28d9' : '#d7192d';
    const bright = isP1 ? '#e9d5ff' : '#ffc1b4';
    const spearCount = 7;

    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    for (let i = 0; i < spearCount; i++) {
      const angle = Math.PI + i * Math.PI / (spearCount - 1);
      const dx = Math.cos(angle);
      const dy = Math.sin(angle);
      const nx = -dy;
      const ny = dx;
      const tipX = originX + dx * length;
      const tipY = originY + dy * length;
      const headLength = 22;
      const headBaseX = tipX - dx * headLength;
      const headBaseY = tipY - dy * headLength;
      const shaftEndX = headBaseX - dx * 3;
      const shaftEndY = headBaseY - dy * 3;

      ctx.globalAlpha = 0.88;
      ctx.shadowColor = primary;
      ctx.shadowBlur = 10;
      ctx.strokeStyle = dark;
      ctx.lineWidth = 7;
      ctx.beginPath();
      ctx.moveTo(originX, originY);
      ctx.lineTo(shaftEndX, shaftEndY);
      ctx.stroke();
      ctx.strokeStyle = primary;
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(originX, originY);
      ctx.lineTo(shaftEndX, shaftEndY);
      ctx.stroke();
      ctx.shadowBlur = 0;
      ctx.strokeStyle = bright;
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(originX + nx * 0.8, originY + ny * 0.8);
      ctx.lineTo(shaftEndX + nx * 0.8, shaftEndY + ny * 0.8);
      ctx.stroke();

      const headFill = ctx.createLinearGradient(headBaseX, headBaseY, tipX, tipY);
      headFill.addColorStop(0, dark);
      headFill.addColorStop(0.55, primary);
      headFill.addColorStop(1, bright);
      ctx.globalAlpha = 0.96;
      ctx.fillStyle = headFill;
      ctx.beginPath();
      ctx.moveTo(tipX, tipY);
      ctx.lineTo(headBaseX + nx * 8, headBaseY + ny * 8);
      ctx.lineTo(headBaseX - dx * 7, headBaseY - dy * 7);
      ctx.lineTo(headBaseX - nx * 8, headBaseY - ny * 8);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = bright;
      ctx.lineWidth = 1.3;
      ctx.stroke();

      const guardX = headBaseX - dx * 8;
      const guardY = headBaseY - dy * 8;
      ctx.strokeStyle = dark;
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(guardX - nx * 9, guardY - ny * 9);
      ctx.lineTo(guardX + nx * 9, guardY + ny * 9);
      ctx.stroke();
      ctx.strokeStyle = bright;
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(guardX - nx * 7, guardY - ny * 7);
      ctx.lineTo(guardX + nx * 7, guardY + ny * 7);
      ctx.stroke();
    }
    ctx.restore();
  }

  function drawFirePunchLaser(ctx, p, hitbox, progress) {
    const dir = p.facing;
    const originX = dir === 1 ? hitbox.x : hitbox.x + hitbox.w;
    const endX = dir === 1 ? hitbox.x + hitbox.w : hitbox.x;
    const centerY = hitbox.y + hitbox.h / 2;
    const isP1 = p.id === 'p1';
    const dark = isP1 ? '#160522' : '#100308';
    const primary = isP1 ? '#7c3aed' : '#df1932';
    const bright = isP1 ? '#ead5ff' : '#ff9aa5';
    const pulse = 0.82 + Math.sin(progress * Math.PI) * 0.18;
    const gradient = ctx.createLinearGradient(originX, centerY, endX, centerY);
    gradient.addColorStop(0, dark);
    gradient.addColorStop(0.35, primary);
    gradient.addColorStop(0.82, primary);
    gradient.addColorStop(1, bright);

    ctx.save();
    ctx.lineCap = 'round';
    ctx.globalCompositeOperation = 'lighter';
    ctx.globalAlpha = 0.72;
    ctx.shadowColor = primary;
    ctx.shadowBlur = 20 * pulse;
    ctx.strokeStyle = primary;
    ctx.lineWidth = 34;
    ctx.beginPath();
    ctx.moveTo(originX, centerY);
    ctx.lineTo(endX, centerY);
    ctx.stroke();

    ctx.globalCompositeOperation = 'source-over';
    ctx.globalAlpha = 0.96;
    ctx.shadowBlur = 0;
    ctx.strokeStyle = dark;
    ctx.lineWidth = 25;
    ctx.beginPath();
    ctx.moveTo(originX, centerY);
    ctx.lineTo(endX, centerY);
    ctx.stroke();
    ctx.strokeStyle = gradient;
    ctx.lineWidth = 15;
    ctx.beginPath();
    ctx.moveTo(originX, centerY);
    ctx.lineTo(endX, centerY);
    ctx.stroke();
    ctx.strokeStyle = bright;
    ctx.lineWidth = 3.5;
    ctx.beginPath();
    ctx.moveTo(originX, centerY);
    ctx.lineTo(endX, centerY);
    ctx.stroke();

    const ringCount = 10;
    for (let i = 0; i < ringCount; i++) {
      const travel = (i / ringCount + progress * 0.08) % 1;
      const ringX = originX + (endX - originX) * (0.04 + travel * 0.92);
      const radiusX = 8 + (i % 3) * 2;
      const radiusY = 14 + (i % 2) * 4 + Math.sin(progress * Math.PI * 2 + i) * 2;

      ctx.globalAlpha = 0.95;
      ctx.strokeStyle = dark;
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.ellipse(ringX, centerY, radiusX + 2, radiusY + 2, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.strokeStyle = primary;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.ellipse(ringX, centerY, radiusX, radiusY, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.globalAlpha = 0.92;
      ctx.strokeStyle = bright;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.ellipse(ringX, centerY, radiusX - 2, radiusY - 2, 0, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.restore();
  }

  // Vẽ cung năng lượng + mũi tên đang lắp trong tay nhân vật.
  // Hàm chạy trong hệ toạ độ local của nhân vật (đã translate/scale theo hướng mặt).
  function drawEnergyBow(ctx, p, bowHand, drawHand) {
    const isP1 = p.id === 'p1';
    const primary = isP1 ? '#7c3aed' : '#df1932';
    const bright = isP1 ? '#d8b4fe' : '#ff9aa5';
    const core = '#ffffff';
    const action = p.action || {};
    const chargeEnd = (typeof action.activeStart === 'number') ? action.activeStart : 600;
    const t = p.actionTime;
    const charging = t < chargeEnd;
    const draw = clamp(t / Math.max(1, chargeEnd), 0, 1);
    const release = clamp((t - chargeEnd) / 110, 0, 1);

    const bx = bowHand.x;
    const by = bowHand.y;
    const bowH = 48;
    const tipTop = { x: bx - 6, y: by - bowH / 2 };
    const tipBottom = { x: bx - 6, y: by + bowH / 2 };
    const bellyX = bx + 15;

    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    // Thân cung: nền tối + viền phát sáng.
    ctx.globalCompositeOperation = 'source-over';
    ctx.strokeStyle = isP1 ? '#0b0212' : '#120104';
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.moveTo(tipTop.x, tipTop.y);
    ctx.quadraticCurveTo(bellyX, by, tipBottom.x, tipBottom.y);
    ctx.stroke();
    ctx.strokeStyle = primary;
    ctx.lineWidth = 3.6;
    ctx.beginPath();
    ctx.moveTo(tipTop.x, tipTop.y);
    ctx.quadraticCurveTo(bellyX, by, tipBottom.x, tipBottom.y);
    ctx.stroke();
    ctx.strokeStyle = bright;
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(tipTop.x, tipTop.y);
    ctx.quadraticCurveTo(bellyX, by, tipBottom.x, tipBottom.y);
    ctx.stroke();

    // Dây cung: kéo về tay sau khi tụ lực, bật thẳng khi thả.
    let stringX, stringY;
    if (charging) {
      stringX = drawHand.x;
      stringY = drawHand.y;
    } else {
      stringX = (bx - 6) + (8 * release);
      stringY = by;
    }
    ctx.strokeStyle = 'rgba(255,255,255,0.9)';
    ctx.lineWidth = 1.1;
    ctx.beginPath();
    ctx.moveTo(tipTop.x, tipTop.y);
    ctx.lineTo(stringX, stringY);
    ctx.lineTo(tipBottom.x, tipBottom.y);
    ctx.stroke();

    if (charging) {
      // Các mũi tên đã lắp (1-3) chĩa ra trước; đầu tên phát sáng theo mức kéo.
      const volleyCount = Math.max(1, Math.min(3, p.bowVolleyCount || 1));
      const spread = volleyCount === 2 ? 5 : 6;
      const offsets = volleyCount === 1 ? [0]
        : volleyCount === 2 ? [-spread, spread]
        : [-spread, 0, spread];
      const nockX = drawHand.x;
      const tipX = bx + 24;
      for (let idx = 0; idx < offsets.length; idx++) {
        const off = offsets[idx];
        const nockY = drawHand.y + off * 0.8;
        const tipY = by + off;
        ctx.globalCompositeOperation = 'source-over';
        ctx.strokeStyle = bright;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(nockX, nockY);
        ctx.lineTo(tipX, tipY);
        ctx.stroke();
        const hs = 7;
        ctx.fillStyle = core;
        ctx.strokeStyle = primary;
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.moveTo(tipX, tipY);
        ctx.lineTo(tipX - hs, tipY - hs * 0.6);
        ctx.lineTo(tipX - hs * 0.6, tipY);
        ctx.lineTo(tipX - hs, tipY + hs * 0.6);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        ctx.strokeStyle = bright;
        ctx.lineWidth = 1.6;
        for (const s of [-1, 1]) {
          ctx.beginPath();
          ctx.moveTo(nockX + 2, nockY);
          ctx.lineTo(nockX + 9, nockY + s * 5);
          ctx.stroke();
        }
      }
      // Quầng sáng chung ở đầu cung.
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = 0.35 + draw * 0.5;
      const glow = ctx.createRadialGradient(tipX, by, 1, tipX, by, 12 + draw * 10);
      glow.addColorStop(0, core);
      glow.addColorStop(0.4, bright);
      glow.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(tipX, by, 12 + draw * 10, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalCompositeOperation = 'source-over';
      ctx.globalAlpha = 1;
    } else {
      // Vừa thả: lóe sáng ngắn ở đầu cung.
      const flash = clamp(1 - (t - chargeEnd) / 180, 0, 1);
      if (flash > 0) {
        const tipX = bx + 26;
        ctx.globalCompositeOperation = 'lighter';
        ctx.globalAlpha = flash * 0.8;
        const glow = ctx.createRadialGradient(tipX, by, 1, tipX, by, 22);
        glow.addColorStop(0, core);
        glow.addColorStop(0.4, bright);
        glow.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = glow;
        ctx.beginPath();
        ctx.arc(tipX, by, 22, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    ctx.restore();
  }

  function drawChargedShotEffect(ctx, p, hitbox, now) {
    const move = p.action;
    const dir = p.facing;
    const isP1 = p.id === 'p1';
    const dark = isP1 ? '#100318' : '#100308';
    const primary = isP1 ? '#7c3aed' : '#df1932';
    const bright = isP1 ? '#d8b4fe' : '#ff8997';
    const core = isP1 ? '#f5eaff' : '#fff0ed';
    const scale = p.h / 86;
    const originX = p.x + p.w / 2 + dir * 48 * scale;
    const centerY = p.y + 32 * scale;

    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    if (p.actionTime < move.activeStart) {
      const charge = clamp(p.actionTime / Math.max(1, move.activeStart), 0, 1);
      const pulse = 0.8 + Math.sin(now * 0.02) * 0.2;
      const radius = (4 + charge * 11) * pulse;
      const glow = ctx.createRadialGradient(originX, centerY, 1, originX, centerY, radius * 2.4);
      glow.addColorStop(0, isP1 ? 'rgba(216,180,254,0.75)' : 'rgba(255,137,151,0.75)');
      glow.addColorStop(0.35, isP1 ? 'rgba(124,58,237,0.52)' : 'rgba(223,25,50,0.52)');
      glow.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.globalCompositeOperation = 'lighter';
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(originX, centerY, radius * 2.4, 0, Math.PI * 2);
      ctx.fill();

      ctx.globalCompositeOperation = 'source-over';
      ctx.globalAlpha = 0.95;
      const orb = ctx.createRadialGradient(
        originX - dir * radius * 0.25, centerY - radius * 0.25, 1,
        originX, centerY, radius
      );
      orb.addColorStop(0, core);
      orb.addColorStop(0.42, bright);
      orb.addColorStop(0.76, primary);
      orb.addColorStop(1, dark);
      ctx.fillStyle = orb;
      ctx.beginPath();
      ctx.arc(originX, centerY, radius, 0, Math.PI * 2);
      ctx.fill();

      ctx.globalAlpha = 0.5 + charge * 0.45;
      ctx.strokeStyle = bright;
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.ellipse(originX, centerY, radius * 1.35, radius * 0.52, now * 0.008, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
      return;
    }

    const headX = dir === 1 ? hitbox.x + hitbox.w : hitbox.x;
    const centerBeamY = hitbox.y + hitbox.h / 2;
    const beamGradient = ctx.createLinearGradient(
      dir === 1 ? hitbox.x : hitbox.x + hitbox.w,
      centerBeamY,
      headX,
      centerBeamY
    );
    beamGradient.addColorStop(0, dark);
    beamGradient.addColorStop(0.45, primary);
    beamGradient.addColorStop(0.86, bright);
    beamGradient.addColorStop(1, core);

    ctx.globalCompositeOperation = 'lighter';
    ctx.globalAlpha = 0.7;
    ctx.strokeStyle = primary;
    ctx.shadowColor = primary;
    ctx.shadowBlur = 22;
    ctx.lineWidth = 28;
    ctx.beginPath();
    ctx.moveTo(originX, centerBeamY);
    ctx.lineTo(headX, centerBeamY);
    ctx.stroke();

    ctx.globalCompositeOperation = 'source-over';
    ctx.globalAlpha = 0.98;
    ctx.shadowBlur = 0;
    ctx.strokeStyle = dark;
    ctx.lineWidth = 21;
    ctx.beginPath();
    ctx.moveTo(originX, centerBeamY);
    ctx.lineTo(headX, centerBeamY);
    ctx.stroke();
    ctx.strokeStyle = beamGradient;
    ctx.lineWidth = 14;
    ctx.beginPath();
    ctx.moveTo(originX, centerBeamY);
    ctx.lineTo(headX, centerBeamY);
    ctx.stroke();
    ctx.strokeStyle = core;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(originX, centerBeamY);
    ctx.lineTo(headX, centerBeamY);
    ctx.stroke();

    const headRadius = 9 + Math.sin(now * 0.03) * 1.5;
    ctx.globalCompositeOperation = 'lighter';
    ctx.globalAlpha = 0.85;
    ctx.fillStyle = bright;
    ctx.shadowColor = primary;
    ctx.shadowBlur = 18;
    ctx.beginPath();
    ctx.arc(headX, centerBeamY, headRadius, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalCompositeOperation = 'source-over';
    ctx.globalAlpha = 1;
    ctx.shadowBlur = 0;
    const head = ctx.createRadialGradient(
      headX - dir * 3, centerBeamY - 2, 1, headX, centerBeamY, headRadius
    );
    head.addColorStop(0, core);
    head.addColorStop(0.5, bright);
    head.addColorStop(1, primary);
    ctx.fillStyle = head;
    ctx.beginPath();
    ctx.arc(headX, centerBeamY, headRadius, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  function drawGuardBreakHammer(ctx, p, hitbox, progress, now) {
    const dir = p.facing;
    const scale = p.h / 86;
    const swing = Math.max(0, Math.min(1, (progress - 0.18) / 0.16));
    const slam = swing * swing * (3 - 2 * swing);
    const impactBlend = Math.max(0, Math.min(1, (progress - 0.34) / 0.06));
    const impactPose = impactBlend * impactBlend * (3 - 2 * impactBlend);
    const impact = Math.exp(-Math.pow((progress - 0.36) / 0.065, 2));
    const recovery = Math.max(0, Math.min(1, (progress - 0.74) / 0.26));
    const appear = Math.max(0, Math.min(1, progress / 0.07));
    const alpha = appear * (1 - recovery * 0.62);
    const headW = Math.min(hitbox.w * 0.58, 58 * scale);
    const headH = Math.min(hitbox.h * 0.66, 70 * scale);
    const targetX = hitbox.x + hitbox.w / 2;
    const startX = p.x + p.w / 2 - dir * 18 * scale;
    const centerX = startX + (targetX - startX) * slam;
    const targetY = hitbox.y + hitbox.h - headH / 2;
    const startY = p.y - 30 * scale;
    const headY = startY + (targetY - startY) * slam - 18 * scale * impactPose;
    const headX = centerX - headW / 2;
    const headTop = headY - headH / 2;
    const gripStartX = p.x + p.w / 2 - dir * 44 * scale;
    const overheadGripX = gripStartX + (centerX - gripStartX) * slam;
    const impactGripX = p.x + p.w / 2 + dir * p.w / 2;
    const gripX = overheadGripX + (impactGripX - overheadGripX) * impactPose;
    const overheadAttachX = centerX - dir * headW * 0.26 * (1 - slam);
    const shaftAttachX = overheadAttachX - dir * headW * 0.5 * impactPose;
    const overheadAttachY = headTop + headH * (1 - slam);
    const shaftAttachY = overheadAttachY + (headY - overheadAttachY) * impactPose;
    const gripStartY = p.y + 28 * scale;
    const overheadGripY = headTop - 18 * scale;
    const overheadGripYAtSwing = gripStartY + (overheadGripY - gripStartY) * slam;
    const gripY = overheadGripYAtSwing + (headY - overheadGripYAtSwing) * impactPose;
    const shaftTipStartY = p.y + 50 * scale;
    const shaftTipEndY = headTop - 36 * scale;
    const overheadTipY = shaftTipStartY + (shaftTipEndY - shaftTipStartY) * slam;
    const shaftTipX = gripX;
    const shaftTipY = overheadTipY + (headY - overheadTipY) * impactPose;
    const isP1 = p.id === 'p1';
    const dark = isP1 ? '#100318' : '#100308';
    const shadow = isP1 ? '#26083a' : '#30060d';
    const primary = isP1 ? '#7c3aed' : '#df1932';
    const bright = isP1 ? '#ead5ff' : '#ff9aa5';
    const centerBright = isP1 ? '#c084fc' : '#ff5269';

    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';

    if (slam > 0.02 && slam < 0.98) {
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = alpha * 0.24 * (1 - slam);
      ctx.strokeStyle = primary;
      ctx.lineWidth = 5;
      for (let i = 0; i < 3; i++) {
        const trailX = i % 2 ? headX + headW - 8 : headX + 8;
        ctx.beginPath();
        ctx.moveTo(trailX, headTop - 8 - i * 5);
        ctx.lineTo(trailX, headTop - 22 - i * 7);
        ctx.stroke();
      }
      ctx.globalCompositeOperation = 'source-over';
      ctx.globalAlpha = alpha;
    }

    ctx.globalCompositeOperation = 'lighter';
    ctx.globalAlpha = alpha * (0.18 + impact * 0.38);
    ctx.shadowColor = primary;
    ctx.shadowBlur = 18 + impact * 24;
    ctx.fillStyle = primary;
    roundRect(ctx, headX - 4, headTop - 4, headW + 8, headH + 8, 12);
    ctx.fill();
    ctx.shadowBlur = 0;
    ctx.globalCompositeOperation = 'source-over';
    ctx.globalAlpha = alpha;

    const handleGradient = ctx.createLinearGradient(shaftTipX, shaftTipY, shaftAttachX, shaftAttachY);
    handleGradient.addColorStop(0, dark);
    handleGradient.addColorStop(0.35, shadow);
    handleGradient.addColorStop(0.72, primary);
    handleGradient.addColorStop(1, dark);
    ctx.strokeStyle = dark;
    ctx.lineWidth = 16 * scale;
    ctx.beginPath();
    ctx.moveTo(shaftTipX, shaftTipY);
    ctx.lineTo(shaftAttachX, shaftAttachY);
    ctx.stroke();
    ctx.strokeStyle = handleGradient;
    ctx.lineWidth = 10 * scale;
    ctx.beginPath();
    ctx.moveTo(shaftTipX, shaftTipY);
    ctx.lineTo(shaftAttachX, shaftAttachY);
    ctx.stroke();
    ctx.strokeStyle = bright;
    ctx.globalAlpha = alpha * 0.82;
    ctx.lineWidth = 2 * scale;
    ctx.beginPath();
    ctx.moveTo(shaftTipX - dir * 2, shaftTipY);
    ctx.lineTo(shaftAttachX - dir * 2, shaftAttachY);
    ctx.stroke();
    ctx.globalAlpha = alpha;

    const handleDx = shaftAttachX - shaftTipX;
    const handleDy = shaftAttachY - shaftTipY;
    const handleLength = Math.max(1, Math.hypot(handleDx, handleDy));
    const normalX = -handleDy / handleLength * 5 * scale;
    const normalY = handleDx / handleLength * 5 * scale;
    for (let i = 0; i < 4; i++) {
      const along = 0.2 + i * 0.12;
      const wrapX = shaftTipX + handleDx * along;
      const wrapY = shaftTipY + handleDy * along;
      ctx.strokeStyle = i % 2 ? dark : bright;
      ctx.lineWidth = 2.5 * scale;
      ctx.beginPath();
      ctx.moveTo(wrapX - normalX, wrapY - normalY);
      ctx.lineTo(wrapX + normalX, wrapY + normalY);
      ctx.stroke();
    }

    ctx.fillStyle = dark;
    ctx.strokeStyle = '#050207';
    ctx.lineWidth = 4;
    roundRect(ctx, headX - 3, headTop - 3, headW + 6, headH + 6, 11);
    ctx.fill();
    ctx.stroke();

    const metalGradient = ctx.createLinearGradient(headX, headTop, headX, headTop + headH);
    metalGradient.addColorStop(0, bright);
    metalGradient.addColorStop(0.16, primary);
    metalGradient.addColorStop(0.58, shadow);
    metalGradient.addColorStop(1, dark);
    ctx.fillStyle = metalGradient;
    roundRect(ctx, headX, headTop, headW, headH, 9);
    ctx.fill();

    const plateGradient = ctx.createLinearGradient(headX, headTop, headX + headW, headTop + headH);
    plateGradient.addColorStop(0, shadow);
    plateGradient.addColorStop(0.3, primary);
    plateGradient.addColorStop(0.52, dark);
    plateGradient.addColorStop(0.76, primary);
    plateGradient.addColorStop(1, dark);
    ctx.fillStyle = plateGradient;
    roundRect(ctx, headX + 5, headTop + 5, headW - 10, headH - 10, 6);
    ctx.fill();
    ctx.strokeStyle = bright;
    ctx.globalAlpha = alpha * 0.82;
    ctx.lineWidth = 1.5;
    ctx.stroke();
    ctx.globalAlpha = alpha;

    const sideX = dir === 1 ? headX + headW - 14 : headX + 5;
    ctx.fillStyle = dark;
    roundRect(ctx, sideX, headTop + 7, 9, headH - 14, 3);
    ctx.fill();
    ctx.strokeStyle = centerBright;
    ctx.lineWidth = 1.5;
    ctx.stroke();

    const insetW = headW * 0.26;
    const insetH = headH * 0.58;
    ctx.fillStyle = dark;
    roundRect(ctx, centerX - insetW / 2, headY - insetH / 2, insetW, insetH, 5);
    ctx.fill();
    ctx.strokeStyle = primary;
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.strokeStyle = bright;
    ctx.globalAlpha = alpha * 0.9;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(centerX, headY - insetH * 0.34);
    ctx.lineTo(centerX - insetW * 0.22, headY);
    ctx.lineTo(centerX, headY + insetH * 0.34);
    ctx.lineTo(centerX + insetW * 0.22, headY);
    ctx.closePath();
    ctx.stroke();
    ctx.globalAlpha = alpha;

    ctx.strokeStyle = bright;
    ctx.globalAlpha = alpha * 0.75;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(headX + 10, headTop + 3);
    ctx.lineTo(headX + headW - 10, headTop + 3);
    ctx.moveTo(headX + 9, headTop + headH - 4);
    ctx.lineTo(headX + headW - 9, headTop + headH - 4);
    ctx.stroke();
    ctx.globalAlpha = alpha;

    for (let i = 0; i < 4; i++) {
      const boltX = headX + (i % 2 ? headW - 9 : 9);
      const boltY = headTop + (i < 2 ? 9 : headH - 9);
      ctx.fillStyle = dark;
      ctx.beginPath();
      ctx.arc(boltX, boltY, 3.3, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = bright;
      ctx.beginPath();
      ctx.arc(boltX - 0.7, boltY - 0.7, 1.2, 0, Math.PI * 2);
      ctx.fill();
    }

    const visibleHandle = ctx.createLinearGradient(shaftTipX, shaftTipY, shaftAttachX, shaftAttachY);
    visibleHandle.addColorStop(0, dark);
    visibleHandle.addColorStop(0.55, primary);
    visibleHandle.addColorStop(1, shadow);
    ctx.strokeStyle = dark;
    ctx.lineWidth = 12 * scale;
    ctx.beginPath();
    ctx.moveTo(shaftTipX, shaftTipY);
    ctx.lineTo(shaftAttachX, shaftAttachY);
    ctx.stroke();
    ctx.strokeStyle = visibleHandle;
    ctx.lineWidth = 7 * scale;
    ctx.beginPath();
    ctx.moveTo(shaftTipX, shaftTipY);
    ctx.lineTo(shaftAttachX, shaftAttachY);
    ctx.stroke();
    ctx.strokeStyle = bright;
    ctx.globalAlpha = alpha * 0.86;
    ctx.lineWidth = 1.5 * scale;
    ctx.beginPath();
    ctx.moveTo(shaftTipX - dir * 1.5, shaftTipY);
    ctx.lineTo(shaftAttachX - dir * 1.5, shaftAttachY);
    ctx.stroke();
    ctx.globalAlpha = alpha;
    ctx.fillStyle = primary;
    roundRect(ctx, shaftAttachX - 6 * scale, shaftAttachY - 4 * scale, 12 * scale, 8 * scale, 3 * scale);
    ctx.fill();
    ctx.strokeStyle = bright;
    ctx.lineWidth = 1 * scale;
    ctx.stroke();

    for (let i = 0; i < 2; i++) {
      const handY = gripY + (i ? 5 : -5) * scale;
      ctx.fillStyle = dark;
      roundRect(ctx, gripX - 6 * scale, handY - 3 * scale, 12 * scale, 6 * scale, 3 * scale);
      ctx.fill();
      ctx.strokeStyle = i ? primary : bright;
      ctx.lineWidth = 1.5 * scale;
      ctx.stroke();
      ctx.strokeStyle = bright;
      ctx.lineWidth = 1 * scale;
      ctx.beginPath();
      ctx.moveTo(gripX - 3 * scale, handY);
      ctx.lineTo(gripX + 3 * scale, handY);
      ctx.stroke();
    }

    if (impact > 0.03) {
      const groundY = hitbox.y + hitbox.h;
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = alpha * impact * 0.82;
      ctx.strokeStyle = bright;
      ctx.lineWidth = 2 + impact * 2;
      for (let i = 0; i < 2; i++) {
        const radiusX = headW * (0.18 + impact * 0.48) + i * 8;
        ctx.beginPath();
        ctx.ellipse(centerX, groundY, radiusX, 4 + impact * 5 + i * 2, 0, 0, Math.PI * 2);
        ctx.stroke();
      }
      for (let i = 0; i < 8; i++) {
        const angle = Math.PI + (Math.PI * i) / 7;
        const length = 12 + (i % 3) * 7 + Math.sin(now * 0.04 + i) * 2;
        ctx.strokeStyle = i % 2 ? primary : bright;
        ctx.lineWidth = i % 2 ? 3 : 1.5;
        ctx.beginPath();
        ctx.moveTo(centerX, groundY);
        ctx.lineTo(centerX + Math.cos(angle) * length, groundY + Math.sin(angle) * length);
        ctx.stroke();
      }
    }
    ctx.restore();
  }

  function drawAirLightFireball(ctx, p, hitbox, progress, now) {
    const dir = p.facing;
    const scale = p.h / 86;
    const mouthX = p.x + p.w / 2 + dir * 16 * scale;
    const mouthY = p.y + 16 * scale;
    const centerX = hitbox.x + hitbox.w / 2;
    const centerY = hitbox.y + hitbox.h / 2;
    const radius = Math.min(hitbox.w, hitbox.h) * 0.48;
    const isP1 = p.id === 'p1';
    const dark = isP1 ? '#160522' : '#100308';
    const primary = isP1 ? '#7c3aed' : '#df1932';
    const bright = isP1 ? '#ead5ff' : '#ff9aa5';
    const core = isP1 ? '#f5eaff' : '#fff0ed';
    const phase = now * 0.018 + progress * Math.PI * 2;
    const pulse = 0.92 + Math.sin(phase * 1.4) * 0.08;
    const streamEndX = centerX - dir * radius * 0.72;

    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    const traceStream = function () {
      ctx.beginPath();
      ctx.moveTo(mouthX, mouthY);
      ctx.bezierCurveTo(
        mouthX + dir * 14, mouthY + Math.sin(phase) * 4,
        streamEndX - dir * 13, centerY + Math.cos(phase * 0.8) * 5,
        streamEndX, centerY
      );
    };

    ctx.globalCompositeOperation = 'lighter';
    ctx.globalAlpha = 0.48;
    ctx.strokeStyle = primary;
    ctx.shadowColor = primary;
    ctx.shadowBlur = 20;
    ctx.lineWidth = 22;
    traceStream();
    ctx.stroke();

    ctx.globalCompositeOperation = 'source-over';
    ctx.globalAlpha = 0.92;
    ctx.shadowBlur = 0;
    ctx.strokeStyle = dark;
    ctx.lineWidth = 16;
    traceStream();
    ctx.stroke();
    ctx.strokeStyle = primary;
    ctx.lineWidth = 10;
    traceStream();
    ctx.stroke();
    ctx.strokeStyle = bright;
    ctx.globalAlpha = 0.82;
    ctx.lineWidth = 3;
    traceStream();
    ctx.stroke();

    for (let i = 0; i < 7; i++) {
      const along = (i + 1) / 8;
      const x = mouthX + (streamEndX - mouthX) * along;
      const y = mouthY + (centerY - mouthY) * along + Math.sin(phase + i * 1.7) * 5;
      const length = 7 + (i % 3) * 3;
      ctx.globalAlpha = 0.7;
      ctx.fillStyle = i % 2 ? bright : primary;
      ctx.beginPath();
      ctx.moveTo(x, y - 2);
      ctx.quadraticCurveTo(x + dir * length * 0.45, y - 7, x + dir * length, y + Math.sin(phase * 1.3 + i) * 3);
      ctx.quadraticCurveTo(x + dir * length * 0.45, y + 3, x, y + 2);
      ctx.closePath();
      ctx.fill();
    }

    for (let i = 0; i < 12; i++) {
      const angle = (Math.PI * 2 * i) / 12 + phase * 0.16;
      const tongueLength = radius * (0.18 + (0.5 + 0.5 * Math.sin(phase + i * 2.1)) * 0.2);
      const baseX = centerX + Math.cos(angle) * radius * 0.78;
      const baseY = centerY + Math.sin(angle) * radius * 0.78;
      const tipX = centerX + Math.cos(angle) * (radius + tongueLength);
      const tipY = centerY + Math.sin(angle) * (radius + tongueLength);
      const tangentX = -Math.sin(angle) * radius * 0.12;
      const tangentY = Math.cos(angle) * radius * 0.12;
      const tongueGradient = ctx.createLinearGradient(baseX, baseY, tipX, tipY);
      tongueGradient.addColorStop(0, dark);
      tongueGradient.addColorStop(0.55, primary);
      tongueGradient.addColorStop(1, bright);

      ctx.globalAlpha = 0.88;
      ctx.fillStyle = tongueGradient;
      ctx.beginPath();
      ctx.moveTo(baseX + tangentX, baseY + tangentY);
      ctx.quadraticCurveTo(
        centerX + Math.cos(angle + 0.28) * radius * 1.05,
        centerY + Math.sin(angle + 0.28) * radius * 1.05,
        tipX, tipY
      );
      ctx.quadraticCurveTo(
        centerX + Math.cos(angle - 0.28) * radius * 1.05,
        centerY + Math.sin(angle - 0.28) * radius * 1.05,
        baseX - tangentX, baseY - tangentY
      );
      ctx.closePath();
      ctx.fill();
    }

    ctx.globalCompositeOperation = 'lighter';
    ctx.globalAlpha = 0.28;
    ctx.fillStyle = primary;
    ctx.shadowColor = primary;
    ctx.shadowBlur = 30 * pulse;
    ctx.beginPath();
    ctx.arc(centerX, centerY, radius * 1.08, 0, Math.PI * 2);
    ctx.fill();

    ctx.globalCompositeOperation = 'source-over';
    ctx.globalAlpha = 0.98;
    ctx.shadowBlur = 0;
    const orbGradient = ctx.createRadialGradient(
      centerX - dir * radius * 0.18, centerY - radius * 0.2, radius * 0.04,
      centerX, centerY, radius
    );
    orbGradient.addColorStop(0, core);
    orbGradient.addColorStop(0.2, bright);
    orbGradient.addColorStop(0.48, primary);
    orbGradient.addColorStop(0.82, dark);
    orbGradient.addColorStop(1, 'rgba(8, 3, 14, 0.95)');
    ctx.fillStyle = orbGradient;
    ctx.beginPath();
    ctx.arc(centerX, centerY, radius, 0, Math.PI * 2);
    ctx.fill();

    for (let i = 0; i < 3; i++) {
      ctx.globalAlpha = 0.68 - i * 0.12;
      ctx.strokeStyle = i === 0 ? bright : primary;
      ctx.lineWidth = i === 0 ? 2 : 3;
      ctx.beginPath();
      ctx.ellipse(
        centerX, centerY, radius * (0.52 + i * 0.1), radius * (0.2 + i * 0.04),
        phase * (i % 2 ? -0.28 : 0.28) + i, 0.2, Math.PI * 1.75
      );
      ctx.stroke();
    }
    ctx.restore();
  }

  function drawChargeFlame(ctx, p, now) {
    const centerX = p.x + p.w / 2;
    const groundY = window.ArenaBackground.GROUND_Y;
    const flameBaseY = Math.min(groundY, p.y + p.h);
    const centerY = flameBaseY - 62;
    const pulse = 0.7 + 0.3 * Math.sin(now * 0.009);
    const isP1 = p.id === 'p1';
    const glowColors = isP1
      ? ['rgba(76,29,149,0)', 'rgba(91,33,182,0.2)', 'rgba(124,58,237,0.42)', 'rgba(30,5,55,0)']
      : ['rgba(60,4,12,0)', 'rgba(100,8,18,0.2)', 'rgba(190,20,36,0.42)', 'rgba(25,2,6,0)'];
    const flameColors = isP1
      ? ['rgba(76,29,149,0.12)', 'rgba(109,40,217,0.68)', 'rgba(168,85,247,0.88)', 'rgba(237,213,255,0.12)']
      : ['rgba(55,3,10,0.12)', 'rgba(145,10,25,0.68)', 'rgba(223,25,50,0.88)', 'rgba(255,137,151,0.12)'];
    const boltColors = isP1 ? ['#d8b4fe', '#f3e8ff'] : ['#ff7385', '#ffd7dc'];

    ctx.save();
    ctx.beginPath();
    ctx.rect(p.x - 180, 0, p.w + 360, groundY);
    ctx.clip();
    ctx.globalCompositeOperation = 'lighter';
    const glow = ctx.createRadialGradient(centerX, centerY, 16, centerX, centerY, 112);
    glow.addColorStop(0, glowColors[0]);
    glow.addColorStop(0.48, glowColors[1]);
    glow.addColorStop(0.76, glowColors[2]);
    glow.addColorStop(1, glowColors[3]);
    ctx.globalAlpha = 0.9;
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.ellipse(centerX, centerY, 70, 105, 0, 0, Math.PI * 2);
    ctx.fill();

    for (let i = 0; i < 18; i++) {
      const spread = (i / 17 - 0.5) * 128;
      const baseX = centerX + spread;
      const baseY = flameBaseY;
      const flicker = Math.sin(now * 0.013 + i * 1.7);
      const flameLength = 88 + pulse * 18 + (0.5 + 0.5 * flicker) * 30;
      const flameWidth = 12 + pulse * 5;
      const direction = spread / 128 * 0.3;
      const flameSway = Math.sin(now * 0.014 + i * 2.1) * flameWidth * 0.22;
      ctx.save();
      ctx.translate(baseX, baseY);
      ctx.rotate(direction);
      const flame = ctx.createLinearGradient(0, 0, 0, -flameLength);
      flame.addColorStop(0, flameColors[0]);
      flame.addColorStop(0.38, flameColors[1]);
      flame.addColorStop(0.75, flameColors[2]);
      flame.addColorStop(1, flameColors[3]);
      ctx.globalAlpha = 0.78;
      ctx.fillStyle = flame;
      ctx.beginPath();
      ctx.moveTo(-flameWidth / 2, 0);
      ctx.quadraticCurveTo(-flameWidth * 0.95, -flameLength * 0.28, flameSway - flameWidth * 0.12, -flameLength * 0.58);
      ctx.quadraticCurveTo(flameSway + flameWidth * 0.24, -flameLength * 0.78, flameSway, -flameLength);
      ctx.quadraticCurveTo(flameSway + flameWidth * 1.05, -flameLength * 0.4, flameWidth / 2, 0);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }

    const bolts = [
      [centerX - 48, flameBaseY - 112, centerX - 27, flameBaseY - 50],
      [centerX + 48, flameBaseY - 118, centerX + 26, flameBaseY - 54],
      [centerX - 40, flameBaseY - 78, centerX - 22, flameBaseY - 28],
      [centerX + 40, flameBaseY - 82, centerX + 22, flameBaseY - 30]
    ];
    for (let i = 0; i < bolts.length; i++) {
      const bolt = bolts[i];
      drawBolt(ctx, bolt[0], bolt[1], bolt[2], bolt[3], boltColors[i % 2], 2.5);
    }
    ctx.restore();
  }

  function drawAirHeavyMagneticWave(ctx, p, hitbox, progress, now) {
    const centerX = p.x + p.w / 2;
    const centerY = p.y + p.h / 2;
    const radius = hitbox.w / 2;
    const isP1 = p.id === 'p1';
    const dark = isP1 ? '#100318' : '#100308';
    const primary = isP1 ? '#7c3aed' : '#df1932';
    const edge = isP1 ? '#38bdf8' : '#fb923c';
    const rotation = progress * Math.PI * 1.6 + now * 0.0007;

    ctx.save();
    const field = ctx.createRadialGradient(centerX, centerY, 12, centerX, centerY, radius);
    field.addColorStop(0, isP1 ? 'rgba(8,2,14,0.16)' : 'rgba(10,2,5,0.16)');
    field.addColorStop(0.35, isP1 ? 'rgba(24,5,39,0.34)' : 'rgba(30,4,10,0.34)');
    field.addColorStop(0.62, isP1 ? 'rgba(92,35,180,0.34)' : 'rgba(190,25,48,0.34)');
    field.addColorStop(0.86, isP1 ? 'rgba(18,3,30,0.48)' : 'rgba(22,3,8,0.48)');
    field.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.globalAlpha = 1;
    ctx.fillStyle = field;
    ctx.beginPath();
    ctx.arc(centerX, centerY, radius, 0, Math.PI * 2);
    ctx.fill();

    ctx.globalAlpha = 0.68;
    ctx.strokeStyle = dark;
    ctx.lineWidth = 14;
    ctx.beginPath();
    ctx.ellipse(centerX, centerY, radius * 0.73, radius * 0.62, rotation * 0.18, 0, Math.PI * 2);
    ctx.stroke();

    ctx.globalAlpha = 0.78;
    ctx.strokeStyle = primary;
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.ellipse(centerX, centerY, radius * 0.48, radius * 0.4, rotation * 0.18, 0, Math.PI * 2);
    ctx.stroke();

    ctx.globalCompositeOperation = 'lighter';
    for (let i = 0; i < 4; i++) {
      const phase = (progress * 1.6 + i * 0.27) % 1;
      const waveRadius = 22 + phase * (radius - 14);
      ctx.globalAlpha = (1 - phase) * 0.96;
      ctx.strokeStyle = i === 3 ? edge : primary;
      ctx.shadowColor = i === 3 ? edge : primary;
      ctx.shadowBlur = 14 + (1 - phase) * 16;
      ctx.lineWidth = 2.5 + (1 - phase) * 3;
      ctx.beginPath();
      ctx.ellipse(
        centerX,
        centerY,
        waveRadius,
        waveRadius * 0.76,
        rotation * 0.12,
        0,
        Math.PI * 2
      );
      ctx.stroke();
    }

    ctx.shadowBlur = 0;
    ctx.globalAlpha = 0.38;
    ctx.strokeStyle = edge;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.ellipse(centerX, centerY, radius * 0.94, radius * 0.72, rotation * 0.1, 0, Math.PI * 2);
    ctx.stroke();

    for (let i = 0; i < 8; i++) {
      const angle = rotation + i * Math.PI / 4;
      const innerX = centerX + Math.cos(angle) * 18;
      const innerY = centerY + Math.sin(angle) * 14;
      const outerX = centerX + Math.cos(angle + 0.18) * radius * 0.86;
      const outerY = centerY + Math.sin(angle + 0.18) * radius * 0.68;
      const bendX = centerX + Math.cos(angle + 0.48) * radius * 0.52;
      const bendY = centerY + Math.sin(angle + 0.48) * radius * 0.42;
      ctx.globalAlpha = 0.36 + 0.18 * Math.sin(now * 0.006 + i);
      ctx.strokeStyle = i === 0 || i === 4 ? edge : primary;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(innerX, innerY);
      ctx.quadraticCurveTo(bendX, bendY, outerX, outerY);
      ctx.stroke();
    }

    ctx.globalAlpha = 1;
    for (let i = 0; i < 10; i++) {
      const angle = rotation * 1.4 + i * Math.PI * 2 / 10;
      const orbit = radius * (0.68 + 0.12 * Math.sin(now * 0.004 + i));
      ctx.fillStyle = i % 5 === 0 ? edge : primary;
      ctx.beginPath();
      ctx.arc(centerX + Math.cos(angle) * orbit, centerY + Math.sin(angle) * orbit * 0.78, i % 3 === 0 ? 3 : 2.2, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  function drawThunderSlashWaves(ctx, p, hitbox, now) {
    const move = p.action;
    const interval = move.hitInterval || 500;
    const slashIndex = Math.min(3, Math.floor(p.actionTime / interval));
    const waveProgress = Math.max(0, Math.min(1, (p.actionTime - slashIndex * interval) / interval));
    const flash = Math.exp(-waveProgress * 4);
    const dir = p.facing;
    const isP1 = p.id === 'p1';
    const dark = isP1 ? '#100318' : '#100308';
    const primary = isP1 ? '#7c3aed' : '#df1932';
    const bright = isP1 ? '#a855f7' : '#fb3655';
    const edge = isP1 ? '#38bdf8' : '#fb923c';
    const nearX = dir === 1 ? hitbox.x : hitbox.x + hitbox.w;
    const farX = dir === 1 ? hitbox.x + hitbox.w : hitbox.x;
    const frontX = nearX + (farX - nearX) * (0.12 + waveProgress * 0.88);

    ctx.save();
    ctx.beginPath();
    ctx.rect(hitbox.x, hitbox.y, hitbox.w, hitbox.h);
    ctx.clip();
    const field = ctx.createLinearGradient(nearX, hitbox.y, farX, hitbox.y);
    field.addColorStop(0, isP1 ? 'rgba(16,3,24,0.28)' : 'rgba(16,3,8,0.3)');
    field.addColorStop(0.38, isP1 ? 'rgba(76,29,149,0.3)' : 'rgba(127,29,29,0.32)');
    field.addColorStop(0.76, isP1 ? 'rgba(30,8,52,0.17)' : 'rgba(40,5,12,0.19)');
    field.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.globalAlpha = 0.62 + flash * 0.2;
    ctx.fillStyle = field;
    ctx.fillRect(hitbox.x, hitbox.y, hitbox.w, hitbox.h);

    ctx.globalCompositeOperation = 'lighter';
    const glow = ctx.createLinearGradient(nearX, hitbox.y, frontX, hitbox.y);
    glow.addColorStop(0, 'rgba(0,0,0,0)');
    glow.addColorStop(0.6, isP1 ? 'rgba(124,58,237,0.04)' : 'rgba(223,25,50,0.05)');
    glow.addColorStop(1, isP1 ? 'rgba(124,58,237,0.22)' : 'rgba(223,25,50,0.24)');
    ctx.globalAlpha = 0.85;
    ctx.fillStyle = glow;
    ctx.fillRect(hitbox.x, hitbox.y, hitbox.w, hitbox.h);

    if (slashIndex === 3) {
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      const crossWidth = Math.min(hitbox.h * 1.05, hitbox.w * 0.16);
      for (let trail = 3; trail >= 0; trail--) {
        const x = frontX - dir * trail * crossWidth * 0.14;
        const curveTowardPlayer = -dir * crossWidth * 0.14;
        const alpha = (0.62 + flash * 0.25) * (1 - trail * 0.18);
        ctx.beginPath();
        ctx.moveTo(x - crossWidth / 2, hitbox.y);
        ctx.quadraticCurveTo(
          x + curveTowardPlayer,
          hitbox.y + hitbox.h / 2,
          x + crossWidth / 2,
          hitbox.y + hitbox.h
        );
        ctx.moveTo(x + crossWidth / 2, hitbox.y);
        ctx.quadraticCurveTo(
          x + curveTowardPlayer,
          hitbox.y + hitbox.h / 2,
          x - crossWidth / 2,
          hitbox.y + hitbox.h
        );
        ctx.globalCompositeOperation = 'source-over';
        ctx.globalAlpha = alpha;
        ctx.strokeStyle = primary;
        ctx.shadowColor = primary;
        ctx.shadowBlur = 14;
        ctx.lineWidth = Math.min(24, hitbox.h * 0.18);
        ctx.stroke();
        ctx.globalAlpha = alpha * 0.48;
        ctx.strokeStyle = edge;
        ctx.shadowColor = edge;
        ctx.shadowBlur = 8;
        ctx.lineWidth = 2.5;
        ctx.stroke();
        ctx.shadowBlur = 0;
      }
    } else {
      const strokeSlash = function (x, offset, color, width, alpha, composite) {
        ctx.globalCompositeOperation = composite;
        ctx.globalAlpha = alpha;
        ctx.strokeStyle = color;
        ctx.lineWidth = width;
        ctx.beginPath();
        ctx.moveTo(x - dir * offset, hitbox.y);
        ctx.bezierCurveTo(
          x + dir * (offset + 18), hitbox.y + hitbox.h * 0.28,
          x - dir * (offset + 22), hitbox.y + hitbox.h * 0.68,
          x + dir * (offset + 5), hitbox.y + hitbox.h
        );
        ctx.stroke();
      };
      for (let i = 2; i >= 0; i--) {
        const x = frontX - dir * i * 18;
        const trailAlpha = (0.2 + flash * 0.55) * (1 - i * 0.2);
        strokeSlash(x, 0, primary, Math.min(28, hitbox.h * 0.23), trailAlpha + 0.15, 'source-over');
        strokeSlash(x, 0, bright, 4, trailAlpha + 0.1, 'source-over');
      }
      ctx.globalCompositeOperation = 'source-over';
      ctx.globalAlpha = 0.5 + flash * 0.25;
      ctx.strokeStyle = edge;
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.moveTo(frontX - dir * 28, hitbox.y);
      ctx.lineTo(frontX + dir * 28, hitbox.y + hitbox.h);
      ctx.stroke();
    }
    ctx.restore();

    const scale = p.h / 86;
    const swing = Math.max(0, Math.min(1, waveProgress / 0.38));
    const swordFade = Math.max(0, 1 - waveProgress / 0.58);
    const angle = slashIndex === 3 ? -0.8 + swing * 1.6 : -1.12 + swing * 2.24;
    ctx.save();
    ctx.translate(p.x + p.w / 2 + dir * (p.w / 2 - 2) * scale, p.y + 32 * scale);
    ctx.scale(dir * scale, scale);
    ctx.rotate(angle);
    ctx.globalAlpha = swordFade;
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    ctx.fillStyle = dark;
    ctx.strokeStyle = dark;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(6, -6);
    ctx.lineTo(66, -4);
    ctx.lineTo(82, 0);
    ctx.lineTo(66, 4);
    ctx.lineTo(6, 6);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    const blade = ctx.createLinearGradient(8, 0, 80, 0);
    blade.addColorStop(0, dark);
    blade.addColorStop(0.52, primary);
    blade.addColorStop(1, bright);
    ctx.fillStyle = blade;
    ctx.beginPath();
    ctx.moveTo(10, -3.5);
    ctx.lineTo(67, -2.2);
    ctx.lineTo(80, 0);
    ctx.lineTo(67, 2.2);
    ctx.lineTo(10, 3.5);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = edge;
    ctx.globalAlpha = swordFade * 0.7;
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(14, -1);
    ctx.lineTo(75, 0);
    ctx.stroke();
    ctx.globalAlpha = swordFade;
    ctx.strokeStyle = dark;
    ctx.lineWidth = 7;
    ctx.beginPath();
    ctx.moveTo(-8, 0);
    ctx.lineTo(12, 0);
    ctx.stroke();
    ctx.strokeStyle = primary;
    ctx.lineWidth = 4;
    ctx.stroke();
    ctx.strokeStyle = bright;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(10, -10);
    ctx.lineTo(10, 10);
    ctx.stroke();
    ctx.restore();
  }

  function drawAttackEffect(ctx, p, now) {
    if (!p.action) return;
    const m = p.action;
    const t = p.actionTime;
    const extendedVisual = m.ringedBeam || m.fireball || m.hammer || m.chargedShot || m.scepter || m.dragonCombo || m.bowShot;
    const visualStart = extendedVisual && typeof m.visualStart === 'number' ? m.visualStart : m.activeStart;
    const visualEnd = extendedVisual && typeof m.visualEnd === 'number' ? m.visualEnd : m.activeEnd;
    if (t < visualStart || t > visualEnd) return;

    const hb = getHitbox(p, m);
    const dir = p.facing;
    const progress = (t - visualStart) / Math.max(1, visualEnd - visualStart);
    const cx = p.x + p.w / 2 + dir * (hb.w * 0.35);
    const cy = hb.y + hb.h / 2;
    const fx = m.effect || 'slash';

    ctx.save();

    if (m.hammer) {
      ctx.restore();
      return;
    }

    if (m.scepter) {
      drawScepterNukeExplosion(ctx, p, hb, now);
      ctx.restore();
      return;
    }

    if (m.dragonCombo) {
      drawDragonComboEffect(ctx, p, hb, now);
      ctx.restore();
      return;
    }

    // Cung năng lượng: cung + mũi tên đã được vẽ trong drawStickFigure,
    // ở đây không vẽ tia laze nữa.
    if (m.bowShot) {
      ctx.restore();
      return;
    }

    if (m.fireball) {
      drawAirLightFireball(ctx, p, hb, progress, now);
      ctx.restore();
      return;
    }

    if (m.chargedShot) {
      drawChargedShotEffect(ctx, p, hb, now);
      ctx.restore();
      return;
    }

    if (m.ringedBeam) {
      drawFirePunchLaser(ctx, p, hb, progress);
      ctx.restore();
      return;
    }

    if (m.aura) {
      drawAirHeavyMagneticWave(ctx, p, hb, progress, now);
      ctx.restore();
      return;
    }

    if (m.swordWaves) {
      drawThunderSlashWaves(ctx, p, hb, now);
      ctx.restore();
      return;
    }

    // W+U: glowing arc from the ground
    if (m.arc) {
      const arcX = p.x + p.w / 2;
      const feetY = p.y + p.h;
      const radius = m.arcRadius || hb.w / 2;
      const isP1 = p.id === 'p1';
      const primary = isP1 ? '#a855f7' : '#f52236';
      ctx.beginPath();
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = 0.62;
      ctx.strokeStyle = primary;
      ctx.shadowColor = primary;
      ctx.shadowBlur = 12;
      ctx.lineWidth = 2.5;
      ctx.arc(arcX, feetY, radius, Math.PI, 0);
      ctx.stroke();

      ctx.shadowBlur = 0;
      ctx.globalAlpha = 0.9;
      ctx.strokeStyle = isP1 ? '#e9d5ff' : '#ffb3a3';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(arcX, feetY, 6 + progress * 5, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
      return;
    }

    if (fx === 'punch') {
      const uppercut = p.lightAttackCount >= 4;
      const flowLength = uppercut ? hb.h * (1.15 + progress * 0.85) : hb.w * (0.55 + progress * 0.45);
      const bodyProgress = Math.max(0, Math.min(1, t / Math.max(1, m.duration)));
      const rawExtension = Math.max(0, 1 - Math.abs(bodyProgress - 0.42) / 0.38);
      const extension = rawExtension * rawExtension * (3 - 2 * rawExtension);
      const figureScale = p.h / 86;
      const armX = p.x + p.w / 2 + dir * (10 + 22 * extension) * figureScale;
      const armY = p.y + (40 - 5 * extension) * figureScale;
      const flowCenterY = armY;
      ctx.save();
      ctx.beginPath();
      const clipPaddingX = uppercut ? 18 : 0;
      const clipTop = uppercut ? Math.min(hb.y, flowCenterY - flowLength - 14) : Math.min(hb.y, flowCenterY - 12);
      const clipBottom = Math.max(hb.y + hb.h, flowCenterY + 12);
      ctx.rect(hb.x - clipPaddingX, clipTop, hb.w + clipPaddingX * 2, clipBottom - clipTop);
      ctx.clip();

      const p1Wind = p.id === 'p1';
      const flowPulse = 0.7 + 0.3 * Math.sin(progress * Math.PI);
      ctx.globalAlpha = 0.16 + flowPulse * 0.1;
      ctx.fillStyle = p1Wind ? 'rgba(38,8,66,0.72)' : 'rgba(48,4,10,0.82)';
      roundRect(ctx, hb.x, flowCenterY - 9, hb.w, 18, 8);
      ctx.fill();

      ctx.globalCompositeOperation = 'source-over';
      ctx.lineCap = 'round';
      ctx.shadowColor = p1Wind ? '#7c3aed' : '#df1932';
      ctx.shadowBlur = 9;
      const flowColor = p1Wind
        ? ['rgba(28,6,48,0.96)', 'rgba(139,92,246,0.96)', 'rgba(55,16,86,0.9)']
        : ['rgba(35,3,8,0.98)', 'rgba(223,25,50,0.96)', 'rgba(90,6,18,0.92)'];
      for (let i = 0; i < 3; i++) {
        const lane = (i - 1) * (uppercut ? 8 : 7);
        const wave = Math.sin(t * 0.025 + i * 1.7) * 2.5;
        ctx.globalAlpha = (0.72 - i * 0.12) * flowPulse;
        ctx.strokeStyle = flowColor[i];
        ctx.lineWidth = 3.2 - i * 0.65;
        ctx.beginPath();
        if (uppercut) {
          const sourceX = armX + lane * 0.45 + wave;
          const tipX = armX + dir * (10 + lane * 0.35);
          const tipY = flowCenterY - flowLength;
          ctx.moveTo(sourceX, flowCenterY + 4);
          ctx.bezierCurveTo(
            sourceX + dir * (12 + lane * 0.35), flowCenterY - flowLength * 0.24,
            tipX - dir * 12, flowCenterY - flowLength * 0.72,
            tipX, tipY
          );
        } else {
          const sourceX = dir === 1 ? hb.x : hb.x + hb.w;
          const tipX = sourceX + dir * flowLength;
          ctx.moveTo(sourceX - dir * 10, flowCenterY + lane + wave);
          ctx.bezierCurveTo(
            sourceX + dir * flowLength * 0.28, flowCenterY + lane - 5 + wave,
            sourceX + dir * flowLength * 0.68, flowCenterY + lane + 5 - wave,
            tipX, flowCenterY + lane + wave * 0.3
          );
        }
        ctx.stroke();
      }

      const wrapX = armX;
      const wrapY = armY;
      ctx.globalAlpha = 0.72 * flowPulse;
      ctx.strokeStyle = p1Wind ? '#a78bfa' : '#fb7185';
      ctx.lineWidth = 2;
      for (let i = 0; i < 2; i++) {
        ctx.beginPath();
        ctx.ellipse(wrapX, wrapY, 8 + i * 2, 3.2 + i, dir * 0.18, progress * Math.PI + i, progress * Math.PI + Math.PI + i);
        ctx.stroke();
      }

      ctx.shadowBlur = 0;
      const ix = uppercut ? armX + dir * 10 : (dir === 1 ? hb.x + hb.w - 6 : hb.x + 6);
      const impactY = uppercut ? flowCenterY - flowLength : flowCenterY;
      ctx.globalAlpha = 0.9;
      ctx.strokeStyle = p1Wind ? '#ffffff' : '#ffb0bb';
      ctx.lineWidth = 2.5;
      for (let i = 0; i < 5; i++) {
        const a = (Math.PI * 2 / 5) * i - Math.PI / 2;
        ctx.beginPath();
        ctx.moveTo(ix + Math.cos(a) * 6, impactY + Math.sin(a) * 6);
        ctx.lineTo(ix + Math.cos(a) * 20, impactY + Math.sin(a) * 20);
        ctx.stroke();
      }
      ctx.fillStyle = p1Wind ? '#fff9c4' : '#ff7b8e';
      ctx.globalAlpha = 0.7;
      ctx.beginPath();
      ctx.arc(ix, impactY, 10, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();

    } else if (fx === 'slash' || fx === 'wave') {
      // clear arc slash
      ctx.globalAlpha = 0.18;
      ctx.fillStyle = m.color || '#ffd166';
      roundRect(ctx, hb.x, hb.y, hb.w, hb.h, 8);
      ctx.fill();

      const r = Math.max(28, hb.h * 0.95);
      const start = dir === 1 ? -1.1 : Math.PI - 1.1;
      const end = dir === 1 ? 1.1 : Math.PI + 1.1;
      // outer glow
      ctx.globalAlpha = 0.35;
      ctx.strokeStyle = m.color || '#ffd166';
      ctx.lineWidth = 10;
      ctx.beginPath();
      ctx.arc(cx, cy, r, start, end);
      ctx.stroke();
      // main arc
      ctx.globalAlpha = 0.95;
      ctx.strokeStyle = '#fff3b0';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.arc(cx, cy, r, start, end);
      ctx.stroke();
      // inner arc
      ctx.globalAlpha = 0.7;
      ctx.strokeStyle = m.color || '#ffd166';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(cx, cy, r - 10, start + 0.15, end - 0.15);
      ctx.stroke();
      // trail
      ctx.globalAlpha = 0.4;
      ctx.lineWidth = 6;
      ctx.beginPath();
      ctx.arc(cx - dir * 10, cy, r + 4, start + 0.2, end - 0.2);
      ctx.stroke();

    } else if (fx === 'kick') {
      ctx.globalAlpha = 0.18;
      ctx.fillStyle = '#7dffcf';
      roundRect(ctx, hb.x, hb.y, hb.w, hb.h, 8);
      ctx.fill();

      // upward kick swoosh
      ctx.globalAlpha = 0.85;
      ctx.strokeStyle = '#b8ffe6';
      ctx.lineWidth = 4;
      ctx.beginPath();
      const kx = cx + dir * 10;
      const ky = cy + 10;
      ctx.moveTo(kx - dir * 30, ky + 25);
      ctx.quadraticCurveTo(kx + dir * 10, ky, kx - dir * 5, ky - 35);
      ctx.stroke();
      ctx.globalAlpha = 0.5;
      ctx.strokeStyle = '#7dffcf';
      ctx.lineWidth = 8;
      ctx.stroke();

      // motion lines
      ctx.globalAlpha = 0.7;
      ctx.strokeStyle = '#cffff0';
      ctx.lineWidth = 2;
      for (let i = 0; i < 4; i++) {
        ctx.beginPath();
        ctx.moveTo(kx - dir * (10 + i * 8), ky + 18 - i * 14);
        ctx.lineTo(kx - dir * (28 + i * 8), ky + 24 - i * 14);
        ctx.stroke();
      }

    } else if (fx === 'dash') {
      // speed blur trail
      ctx.globalAlpha = 0.2;
      ctx.fillStyle = '#7df9ff';
      roundRect(ctx, hb.x, hb.y, hb.w, hb.h, 8);
      ctx.fill();
      for (let i = 1; i <= 5; i++) {
        ctx.globalAlpha = 0.25 - i * 0.04;
        ctx.fillStyle = '#9ad7ff';
        const tx = dir === 1 ? hb.x - i * 22 : hb.x + i * 22;
        roundRect(ctx, tx, hb.y + 4, hb.w * 0.7, hb.h - 8, 6);
        ctx.fill();
      }
      ctx.globalAlpha = 0.8;
      ctx.strokeStyle = '#d7fbff';
      ctx.lineWidth = 2;
      ctx.strokeRect(hb.x, hb.y, hb.w, hb.h);

    } else if (fx === 'fire') {
      // fire punch aura
      ctx.globalAlpha = 0.2;
      ctx.fillStyle = '#ff7a2f';
      roundRect(ctx, hb.x - 6, hb.y - 6, hb.w + 12, hb.h + 12, 10);
      ctx.fill();

      // flames
      for (let i = 0; i < 7; i++) {
        const fxp = hb.x + (i / 6) * hb.w;
        const fyp = hb.y + hb.h - (Math.sin(progress * Math.PI + i) * 18 + 10);
        const fr = 10 + Math.sin(progress * Math.PI * 2 + i * 0.8) * 5;
        const fg = ctx.createRadialGradient(fxp, fyp, 0, fxp, fyp, fr);
        fg.addColorStop(0, 'rgba(255,255,210,0.95)');
        fg.addColorStop(0.4, 'rgba(255,150,40,0.85)');
        fg.addColorStop(1, 'rgba(255,60,0,0)');
        ctx.globalAlpha = 0.85;
        ctx.fillStyle = fg;
        ctx.beginPath();
        ctx.arc(fxp, fyp, fr, 0, Math.PI * 2);
        ctx.fill();
      }

      // fire trail behind
      for (let i = 0; i < 5; i++) {
        const tx = cx - dir * (20 + i * 18);
        const ty = cy + Math.sin(progress * 8 + i) * 10;
        const tr = 12 - i * 1.5;
        const tg = ctx.createRadialGradient(tx, ty, 0, tx, ty, tr);
        tg.addColorStop(0, 'rgba(255,220,120,0.9)');
        tg.addColorStop(0.5, 'rgba(255,100,20,0.6)');
        tg.addColorStop(1, 'rgba(255,40,0,0)');
        ctx.globalAlpha = 0.7 - i * 0.1;
        ctx.fillStyle = tg;
        ctx.beginPath();
        ctx.arc(tx, ty, tr, 0, Math.PI * 2);
        ctx.fill();
      }

      // hot core
      ctx.globalAlpha = 0.9;
      ctx.strokeStyle = '#fff0a0';
      ctx.lineWidth = 3;
      ctx.strokeRect(hb.x, hb.y, hb.w, hb.h);

    } else if (fx === 'lightning') {
      // electric aura
      ctx.globalAlpha = 0.18;
      ctx.fillStyle = '#ffe95a';
      roundRect(ctx, hb.x - 6, hb.y - 10, hb.w + 12, hb.h + 20, 10);
      ctx.fill();

      // main bolt through hitbox
      const bx1 = dir === 1 ? hb.x - 10 : hb.x + hb.w + 10;
      const bx2 = dir === 1 ? hb.x + hb.w + 20 : hb.x - 20;
      drawBolt(ctx, bx1, cy, bx2, cy, '#ffe95a', 3);
      drawBolt(ctx, bx1, cy - 14, bx2 - dir * 10, cy - 8, '#fff8b0', 2);
      drawBolt(ctx, bx1, cy + 14, bx2 - dir * 10, cy + 10, '#9ad7ff', 2);

      // sparks
      ctx.globalAlpha = 0.9;
      ctx.fillStyle = '#ffffff';
      for (let i = 0; i < 6; i++) {
        const sx = hb.x + Math.random() * hb.w;
        const sy = hb.y + Math.random() * hb.h;
        ctx.fillRect(sx, sy, 2, 8);
        ctx.fillRect(sx - 3, sy + 3, 8, 2);
      }

      ctx.globalAlpha = 0.9;
      ctx.strokeStyle = '#fff9b0';
      ctx.lineWidth = 2;
      ctx.strokeRect(hb.x, hb.y, hb.w, hb.h);

    } else if (fx === 'storm') {
      // mixed fire + lightning
      ctx.globalAlpha = 0.2;
      ctx.fillStyle = '#ff9a3a';
      roundRect(ctx, hb.x - 8, hb.y - 10, hb.w + 16, hb.h + 20, 12);
      ctx.fill();

      // fire core
      for (let i = 0; i < 6; i++) {
        const fxp = hb.x + 10 + (i / 5) * (hb.w - 20);
        const fyp = cy + Math.sin(progress * 10 + i) * 12;
        const fr = 14 + Math.sin(progress * Math.PI * 2 + i) * 4;
        const fg = ctx.createRadialGradient(fxp, fyp, 0, fxp, fyp, fr);
        fg.addColorStop(0, 'rgba(255,255,220,0.9)');
        fg.addColorStop(0.4, 'rgba(255,130,30,0.8)');
        fg.addColorStop(1, 'rgba(255,40,0,0)');
        ctx.globalAlpha = 0.75;
        ctx.fillStyle = fg;
        ctx.beginPath();
        ctx.arc(fxp, fyp, fr, 0, Math.PI * 2);
        ctx.fill();
      }

      // lightning bolts
      const bx1 = dir === 1 ? hb.x : hb.x + hb.w;
      const bx2 = dir === 1 ? hb.x + hb.w : hb.x;
      drawBolt(ctx, bx1, cy - 18, bx2, cy - 10, '#ffe95a', 2.5);
      drawBolt(ctx, bx1, cy + 18, bx2, cy + 10, '#9ad7ff', 2.5);
      drawBolt(ctx, cx - 20, hb.y - 10, cx + 20, hb.y + hb.h + 10, '#fff8b0', 2);

      ctx.globalAlpha = 0.95;
      ctx.strokeStyle = '#ffe0a0';
      ctx.lineWidth = 3;
      ctx.strokeRect(hb.x, hb.y, hb.w, hb.h);

    } else if (fx === 'dragon') {
      // dragon combo finisher: big fiery spiral punch
      ctx.globalAlpha = 0.22;
      ctx.fillStyle = '#ff8a3a';
      roundRect(ctx, hb.x - 10, hb.y - 10, hb.w + 20, hb.h + 20, 12);
      ctx.fill();
      // flame trail
      for (let i = 0; i < 8; i++) {
        const tx = cx - dir * i * 18;
        const ty = cy + Math.sin(progress * 10 + i) * 14;
        const tr = 16 - i * 1.2;
        const tg = ctx.createRadialGradient(tx, ty, 0, tx, ty, tr);
        tg.addColorStop(0, 'rgba(255,245,200,0.95)');
        tg.addColorStop(0.4, 'rgba(255,140,40,0.75)');
        tg.addColorStop(1, 'rgba(255,50,0,0)');
        ctx.globalAlpha = 0.8 - i * 0.07;
        ctx.fillStyle = tg;
        ctx.beginPath(); ctx.arc(tx, ty, tr, 0, Math.PI * 2); ctx.fill();
      }
      // dragon head-ish arc
      ctx.globalAlpha = 0.9;
      ctx.strokeStyle = '#ffd27a';
      ctx.lineWidth = 4;
      ctx.beginPath();
      const dxh = dir === 1 ? hb.x + hb.w : hb.x;
      ctx.moveTo(dxh - dir * 30, cy - 26);
      ctx.quadraticCurveTo(dxh + dir * 18, cy, dxh - dir * 30, cy + 26);
      ctx.stroke();
      ctx.globalAlpha = 0.6;
      ctx.strokeStyle = '#ff6a2a';
      ctx.lineWidth = 8;
      ctx.stroke();

    } else if (fx === 'thunder_combo') {
      // thunder combo finisher: fast lightning dash strike
      ctx.globalAlpha = 0.2;
      ctx.fillStyle = '#9ad7ff';
      roundRect(ctx, hb.x - 10, hb.y - 10, hb.w + 20, hb.h + 20, 12);
      ctx.fill();
      // speed streaks
      for (let i = 0; i < 5; i++) {
        ctx.globalAlpha = 0.3 - i * 0.04;
        ctx.fillStyle = '#bdefff';
        const tx = dir === 1 ? hb.x - i * 28 : hb.x + i * 28;
        roundRect(ctx, tx, hb.y + 6, hb.w * 0.6, hb.h - 12, 6);
        ctx.fill();
      }
      // bolts
      const bx1 = dir === 1 ? hb.x - 20 : hb.x + hb.w + 20;
      const bx2 = dir === 1 ? hb.x + hb.w + 25 : hb.x - 25;
      drawBolt(ctx, bx1, cy, bx2, cy, '#ffe95a', 3.2);
      drawBolt(ctx, bx1, cy - 18, bx2 - dir * 15, cy - 10, '#fff8b0', 2);
      drawBolt(ctx, bx1, cy + 18, bx2 - dir * 15, cy + 10, '#9ad7ff', 2);
      ctx.globalAlpha = 0.9;
      ctx.strokeStyle = '#fffbd0';
      ctx.lineWidth = 2;
      ctx.strokeRect(hb.x, hb.y, hb.w, hb.h);

    } else if (fx === 'heavy_skill') {
      // big slash / smash
      ctx.globalAlpha = 0.2;
      ctx.fillStyle = '#ffb36b';
      roundRect(ctx, hb.x - 8, hb.y - 8, hb.w + 16, hb.h + 16, 10);
      ctx.fill();
      const r = Math.max(38, hb.h);
      const start = dir === 1 ? -1.2 : Math.PI - 1.2;
      const end = dir === 1 ? 1.2 : Math.PI + 1.2;
      ctx.globalAlpha = 0.35;
      ctx.strokeStyle = '#ffb36b';
      ctx.lineWidth = 14;
      ctx.beginPath(); ctx.arc(cx, cy, r, start, end); ctx.stroke();
      ctx.globalAlpha = 0.95;
      ctx.strokeStyle = '#fff0c0';
      ctx.lineWidth = 5;
      ctx.beginPath(); ctx.arc(cx, cy, r, start, end); ctx.stroke();
      ctx.globalAlpha = 0.7;
      ctx.strokeStyle = '#ff8a3a';
      ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(cx, cy, r - 12, start + 0.1, end - 0.1); ctx.stroke();
      // impact lines
      ctx.globalAlpha = 0.7;
      ctx.strokeStyle = '#ffd9a0';
      ctx.lineWidth = 2;
      for (let i = 0; i < 4; i++) {
        const a = (start + (end-start) * (i/3));
        ctx.beginPath();
        ctx.moveTo(cx + Math.cos(a) * (r + 4), cy + Math.sin(a) * (r + 4));
        ctx.lineTo(cx + Math.cos(a) * (r + 18), cy + Math.sin(a) * (r + 18));
        ctx.stroke();
      }

    } else if (fx === 'shot_cast') {
      const fireShot = p.id === 'p2';
      const castProgress = Math.max(0, Math.min(1, p.actionTime / Math.max(1, m.duration)));
      const sx = p.x + p.w / 2 + dir * (24 + castProgress * 18);
      const sy = p.y + p.h * 0.46;
      const radius = 10 + Math.sin(progress * Math.PI) * 4;
      const sg = ctx.createRadialGradient(sx, sy, 0, sx, sy, radius * 2.4);
      sg.addColorStop(0, fireShot ? 'rgba(255,230,202,0.98)' : 'rgba(242,226,255,0.98)');
      sg.addColorStop(0.3, fireShot ? 'rgba(255,81,48,0.94)' : 'rgba(168,85,247,0.92)');
      sg.addColorStop(0.68, fireShot ? 'rgba(83,7,11,0.82)' : 'rgba(48,12,82,0.74)');
      sg.addColorStop(1, fireShot ? 'rgba(15,1,3,0)' : 'rgba(10,1,20,0)');
      ctx.globalAlpha = 0.9;
      ctx.fillStyle = sg;
      ctx.beginPath();
      ctx.arc(sx, sy, radius * 2.4, 0, Math.PI * 2);
      ctx.fill();
      const orb = ctx.createRadialGradient(sx - radius * 0.25, sy - radius * 0.3, 0, sx, sy, radius);
      orb.addColorStop(0, fireShot ? '#fff0dc' : '#f3e8ff');
      orb.addColorStop(0.3, fireShot ? '#ff9561' : '#c084fc');
      orb.addColorStop(0.72, fireShot ? '#ef3325' : '#7c3aed');
      orb.addColorStop(1, fireShot ? '#180307' : '#180626');
      ctx.globalAlpha = 0.95;
      ctx.fillStyle = orb;
      ctx.beginPath();
      ctx.arc(sx, sy, radius * 0.72, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalAlpha = 0.85;
      ctx.strokeStyle = fireShot ? '#ff6242' : '#c084fc';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(sx, sy, radius, progress * Math.PI, progress * Math.PI + Math.PI * 1.3);
      ctx.stroke();
      ctx.strokeStyle = fireShot ? '#5f0a12' : '#2e1065';
      ctx.beginPath();
      ctx.arc(sx, sy, radius + 3, -progress * Math.PI, -progress * Math.PI + Math.PI * 1.2);
      ctx.stroke();

    } else {
      // default fallback
      ctx.globalAlpha = 0.18;
      ctx.fillStyle = m.color || '#fff';
      roundRect(ctx, hb.x, hb.y, hb.w, hb.h, 6);
      ctx.fill();
      ctx.globalAlpha = 0.9;
      ctx.strokeStyle = m.color || '#fff';
      ctx.lineWidth = 2;
      ctx.stroke();
    }

    ctx.restore();
  }

  function drawBolt(ctx, x1, y1, x2, y2, color, width) {
    const segments = 5;
    const dx = (x2 - x1) / segments;
    const dy = (y2 - y1) / segments;
    ctx.save();
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.shadowColor = color;
    ctx.shadowBlur = 10;
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    for (let i = 1; i < segments; i++) {
      const jx = (Math.random() - 0.5) * 10;
      const jy = (Math.random() - 0.5) * 18;
      ctx.lineTo(x1 + dx * i + jx, y1 + dy * i + jy);
    }
    ctx.lineTo(x2, y2);
    ctx.stroke();
    ctx.strokeStyle = '#fff';
    ctx.lineWidth = Math.max(1, width * 0.35);
    ctx.shadowBlur = 0;
    ctx.stroke();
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

  window.ArenaCharacter = {
    createCharacter: createCharacter,
    resetRound: resetRound,
    update: update,
    draw: draw,
    startMove: startMove,
    applyHit: applyHit,
    getHitbox: getHitbox,
    rectsOverlap: rectsOverlap,
    canAct: canAct,
    MAX_ENERGY: MAX_ENERGY
  };
})();

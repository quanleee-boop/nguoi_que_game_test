// skills.js - dinh nghia don danh, ky nang, combo
(function () {
  const AIR_HEAVY_RADIUS = 140;
  const MOVES = {
    light: {
      id: 'light', name: 'Đánh thường', type: 'light',
      damage: 15, damageMin: 10, damageMax: 20,
      range: 64, width: 64, height: 36, yOffset: -52,
      duration: 260, activeStart: 60, activeEnd: 160,
      cooldown: 200, hitstun: 220, knockbackX: 230, knockbackY: -70,
      lunge: 90, energyCost: 0, energyGain: 10, color: '#ffe68a',
      effect: 'punch', blockable: true
    },

    // K = gồng (charge) - handled specially, but keep def for reference
    charge: {
      id: 'charge', name: 'Gồng năng lượng', type: 'utility',
      damage: 0, range: 0, width: 0, height: 0, yOffset: 0,
      duration: 0, activeStart: 0, activeEnd: 0,
      cooldown: 0, hitstun: 0, knockbackX: 0, knockbackY: 0,
      lunge: 0, energyCost: 0, energyGain: 0, color: '#7dffcf',
      effect: 'charge'
    },

    // L = lướt (không sát thương, không tốn năng lượng, không hồi chiêu)
    dash: {
      id: 'dash', name: 'Lướt', type: 'skill',
      damage: 0, range: 0, width: 0, height: 0, yOffset: -56,
      duration: 260, activeStart: 0, activeEnd: 0,
      cooldown: 0, hitstun: 0, knockbackX: 0, knockbackY: 0,
      lunge: 720, energyCost: 0, energyGain: 0, color: '#7df9ff',
      dash: true, effect: 'dash', blockable: false
    },

    // U = đánh xa, không tốn năng lượng
    shot: {
      id: 'shot', name: 'Cau nang luong', type: 'skill',
      damage: 30, range: 60, width: 60, height: 40, yOffset: -54,
      duration: 380, activeStart: 140, activeEnd: 220,
      cooldown: 1200, hitstun: 260, knockbackX: 220, knockbackY: -100,
      lunge: 20, energyCost: 0, energyGain: 6, color: '#8b5cf6',
      projectile: { speed: 950, width: 36, height: 36, life: 5000, color: '#7c3aed', effect: 'shot', yOffset: -74 },
      effect: 'shot_cast', blockable: true
    },

    // I = chiêu lớn: đứng chuẩn bị 0.2s rồi nhả cung bắn. Bấm I thêm trong
    // lúc chuẩn bị để nạp thêm mũi tên (tối đa 3 mũi). Sát thương cộng dồn
    // theo số mũi trúng cùng loạt: 1 mũi = 77, 2 mũi = 85, 3 mũi = 98.
    heavy_skill: {
      id: 'heavy_skill', name: 'CUNG NĂNG LƯỢNG', type: 'skill',
      damage: 77, range: 60, width: 60, height: 40, yOffset: -54,
      arrowVolleyDamage: [77, 85, 98],
      duration: 520, activeStart: 200, activeEnd: 520,
      visualStart: 0, visualEnd: 520,
      cooldown: 2500, hitstun: 700, knockbackX: 520, knockbackY: -260,
      lunge: 0, energyCost: 100, energyGain: 0, color: '#7c3aed',
      super: true, effect: 'bow_arrow', blockable: true, bowShot: true, projectileOnly: true,
      projectile: {
        speed: 1400, width: 46, height: 12, life: 3000,
        color: '#7c3aed', effect: 'arrow', yOffset: -72
      }
    },

    // O = combo-only finisher (standalone blocked in game logic)
    combo_finisher: {
      id: 'combo_finisher', name: 'Tuyệt kỹ combo', type: 'ult',
      damage: 34, range: 150, width: 150, height: 90, yOffset: -82,
      duration: 850, activeStart: 260, activeEnd: 620,
      cooldown: 2000, hitstun: 700, knockbackX: 680, knockbackY: -380,
      lunge: 260, energyCost: 35, energyGain: 0, color: '#ff7adf',
      super: true, effect: 'storm'
    },

    // --- Biến thể giữ S + U/I/O (tuyệt kỹ bí mật) ---
    // S+U: chiêu phá giáp tầm xa, hitbox đường thẳng dài
    fire_punch: {
      id: 'fire_punch', name: 'XUYEN GIAP TAM XA', type: 'ult',
      damage: 18, firePunchDamage: [18, 19, 20, 21], firstHitDelay: 0, hitInterval: 700,
      range: 1200, width: 1200, height: 26, yOffset: -58,
      duration: 4000, activeStart: 0, activeEnd: 4000,
      cooldown: 2000, hitstun: 500, knockbackX: 260, knockbackY: -120,
      lunge: 0, energyCost: 35, energyGain: 0, color: '#ff7a2f', cancelAfter: 500,
      super: true, effect: 'beam', breaksGuard: true, blockable: true,
      ringedBeam: true, visualStart: 0, visualEnd: 4000
    },
    // S+I: four sword waves, tầm bằng S+U (1200)
    thunder_slash: {
      id: 'thunder_slash', name: 'KIẾM TRẢM LIÊN HOÀN', type: 'ult',
      damage: 15, thunderSlashDamage: [15, 25, 35, 65],
      thunderSlashGuardDamage: [10, 20, 30, 50], hitInterval: 500,
      cancelAfter: 500,
      range: 1200, width: 1200, height: 120, yOffset: -145,
      duration: 2000, activeStart: 0, activeEnd: 1999,
      cooldown: 3000, hitstun: 900, knockbackX: 520, knockbackY: -260,
      lunge: 0, energyCost: 175, energyGain: 0, color: '#7c3aed',
      super: true, effect: 'sword_waves', blockable: true,
      beamTop: 290, swordWaves: true
    },
    // S+O: phai day du 3 thanh noi tai (300) moi dung duoc, tieu hao toan bo
    storm_ult: {
      id: 'storm_ult', name: 'BAO LUA SAT', type: 'ult',
      damage: 375, range: 170, width: 170, height: 100, yOffset: -86,
      duration: 980, activeStart: 280, activeEnd: 700,
      visualStart: 0, visualEnd: 980,
      cooldown: 2000, hitstun: 820, knockbackX: 700, knockbackY: -460,
      lunge: 320, energyCost: 0, energyGain: 0, color: '#ffb347',
      super: true, effect: 'scepter_nuke', consumeAllEnergy: true,
      requireFullEnergy: true, scepter: true
    },

    // combo-specific finishers (triggered by O in combo context)
    // J+J+O: nhịp 1 đấm móc hàm gây choáng (không sát thương),
    // nhịp 2 đẩy lùi gây sát thương. Màu hiệu ứng theo P1/P2.
    dragon_combo: {
      id: 'dragon_combo', name: 'LONG QUYỀN LIÊN HOÀN', type: 'ult',
      damage: 40, secondDamage: 40, range: 150, width: 150, height: 92, yOffset: -82,
      duration: 1080, activeStart: 180, activeEnd: 900,
      visualStart: 0, visualEnd: 1080,
      firstHitStart: 360, firstHitEnd: 470,
      secondHitStart: 560, secondHitEnd: 900,
      firstStun: 900, firstHitstun: 220,
      firstKnockbackX: 0, firstKnockbackY: -30,
      cooldown: 2000, hitstun: 780, knockbackX: 700, knockbackY: -420,
      lunge: 320, energyCost: 30, energyGain: 0, color: '#8b5cf6',
      super: true, effect: 'dragon_combo', breaksGuard: true, dragonCombo: true
    },
    thunder_combo: {
      id: 'thunder_combo', name: 'SẤM LONG TRUY SÁT', type: 'ult',
      damage: 34, range: 160, width: 160, height: 80, yOffset: -74,
      duration: 860, activeStart: 200, activeEnd: 620,
      cooldown: 2000, hitstun: 700, knockbackX: 560, knockbackY: -300,
      lunge: 420, energyCost: 30, energyGain: 0, color: '#ffe95a',
      super: true, effect: 'thunder_combo', breaksGuard: true
    },

    // --- Kỹ năng mới ---
    // S + J: búa nặng phá đỡ
    guard_break: {
      id: 'guard_break', name: 'Phá Đỡ', type: 'skill',
      damage: 30, range: 100, width: 100, height: 106, yOffset: -106,
      duration: 520, activeStart: 180, activeEnd: 340,
      cooldown: 1500, hitstun: 420, knockbackX: 360, knockbackY: -140,
      lunge: 180, energyCost: 20, energyGain: 0, color: '#ff9b6a',
      effect: 'guard_break', guardBreak: true, breaksGuard: true,
      hammer: true, visualStart: 0, visualEnd: 520
    },

    // W + J: thổi cầu lửa từ miệng, màu theo người chơi
    air_light: {
      id: 'air_light', name: 'Đánh Trời', type: 'skill',
      damage: 20, range: 96, width: 96, height: 78, yOffset: -96,
      duration: 430, activeStart: 110, activeEnd: 260,
      cooldown: 1200, hitstun: 360, knockbackX: 120, knockbackY: -760,
      lunge: 120, energyCost: 10, energyGain: 4, color: '#fff0a8',
      effect: 'uppercut', launcher: true, fireball: true, visualStart: 0, visualEnd: 430
    },
    // W + U: nửa vòng tròn hướng lên, bắt đầu từ chân; cùng bán kính W + I
    air_shot: {
      id: 'air_shot', name: 'Cầu Năng Lượng Trời', type: 'skill',
      damage: 50, range: AIR_HEAVY_RADIUS * 2, width: AIR_HEAVY_RADIUS * 2, height: AIR_HEAVY_RADIUS, yOffset: -156,
      duration: 420, activeStart: 120, activeEnd: 260,
      cooldown: 1500, hitstun: 320, knockbackX: 100, knockbackY: -620,
      lunge: 0, energyCost: 15, energyGain: 0, color: '#9fe8ff',
      effect: 'air_shot_cast', launcher: true, blockable: true, arc: true, arcRadius: AIR_HEAVY_RADIUS
    },
    // W + I: chiêu lớn nổ quanh thân (vòng tròn bao quanh bản thân)
    air_heavy: {
      id: 'air_heavy', name: 'Long Kích Thăng Thiên', type: 'skill',
      damage: 67, range: AIR_HEAVY_RADIUS * 2, width: AIR_HEAVY_RADIUS * 2, height: AIR_HEAVY_RADIUS * 2, yOffset: -205,
      duration: 700, activeStart: 220, activeEnd: 470,
      cooldown: 2000, hitstun: 620, knockbackX: 160, knockbackY: -980,
      lunge: 0, energyCost: 55, energyGain: 0, color: '#ffd27a',
      super: true, effect: 'air_heavy', launcher: true, aura: true
    }
  };

  // Combo definitions (checked in order, longer first)
  // sequence uses action ids as logged in buffer: light, dash, shot, heavy_skill, combo_finisher, fire_punch, thunder_slash, storm_ult
  const COMBOS = [
    {
      id: 'storm_chain',
      name: 'BÃO LIÊN HOÀN',
      sequence: ['light', 'heavy_skill', 'storm_ult'],
      window: 1200,
      bonusDamageMul: 1.35,
      bonusKnockbackY: -180,
      bonusHitstun: 200,
      color: '#ffb347'
    },
    {
      id: 'dragon_chain',
      name: 'LONG QUYỀN LIÊN HOÀN',
      sequence: ['light', 'light', 'dragon_combo'],
      window: 1000,
      bonusDamageMul: 1.4,
      bonusKnockbackY: -180,
      bonusHitstun: 200,
      color: '#ff8a3a'
    },
    {
      id: 'thunder_chain',
      name: 'SẤM LONG TRUY SÁT',
      sequence: ['dash', 'shot', 'thunder_combo'],
      window: 1100,
      bonusDamageMul: 1.35,
      bonusKnockbackY: -140,
      bonusHitstun: 180,
      color: '#ffe95a'
    },
    {
      id: 'fire_chain',
      name: 'HỎA LONG LIÊN KÍCH',
      sequence: ['light', 'light', 'fire_punch'],
      window: 1000,
      bonusDamageMul: 1.3,
      bonusKnockbackY: -120,
      bonusHitstun: 140,
      color: '#ff7a2f'
    },
    {
      id: 'thunder_secret_chain',
      name: 'LÔI ĐÌNH TRUY KÍCH',
      sequence: ['light', 'thunder_slash'],
      window: 950,
      bonusDamageMul: 1.25,
      bonusKnockbackY: -100,
      bonusHitstun: 120,
      color: '#ffe95a'
    },
    {
      id: 'dash_shot',
      name: 'LƯỚT BẮN',
      sequence: ['dash', 'shot'],
      window: 800,
      bonusDamageMul: 1.2,
      bonusKnockbackY: -60,
      bonusHitstun: 80,
      color: '#9ad7ff'
    },
    {
      id: 'air_launcher',
      name: 'HẤT TUNG LIÊN KÍCH',
      sequence: ['light', 'light', 'heavy_skill'],
      window: 900,
      bonusDamageMul: 1.25,
      bonusKnockbackY: -220,
      bonusHitstun: 140,
      color: '#ffd166'
    },
    {
      id: 'double_tap',
      name: 'LIÊN ĐÒN NHANH',
      sequence: ['light', 'light'],
      window: 500,
      bonusDamageMul: 1.1,
      bonusKnockbackY: 0,
      bonusHitstun: 40,
      color: '#fff2a0'
    }
  ];

  function getMove(id) {
    return MOVES[id] || null;
  }

  function matchCombo(buffer) {
    if (!buffer.length) return null;
    const now = buffer[buffer.length - 1].time;
    for (let c = 0; c < COMBOS.length; c++) {
      const combo = COMBOS[c];
      const seq = combo.sequence;
      if (buffer.length < seq.length) continue;
      const slice = buffer.slice(buffer.length - seq.length);
      if (now - slice[0].time > combo.window) continue;
      let ok = true;
      for (let i = 0; i < seq.length; i++) {
        if (slice[i].moveId !== seq[i]) { ok = false; break; }
      }
      if (ok) return combo;
    }
    return null;
  }

  window.ArenaSkills = {
    MOVES: MOVES,
    COMBOS: COMBOS,
    getMove: getMove,
    matchCombo: matchCombo
  };
})();

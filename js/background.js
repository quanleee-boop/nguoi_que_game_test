// background.js - nền arena + theme. Map rộng hơn nhưng view gốc 960x540 ở giữa.
(function () {
  const VIEW_W = 960;
  const VIEW_H = 540;
  const SIDE = 320; // kéo dài mỗi bên
  const W = VIEW_W + SIDE * 2; // world width
  const H = VIEW_H;
  const GROUND_Y = 450;

  const THEMES = {
    forest: { name:'Rừng', skyTop:'#6fb7ff', skyBot:'#d7efff', sun:'#ffe28a', sunGlow:'rgba(255,240,150,0.35)', mountainFar:'#7a8fa8', mountainNear:'#5f7a63', groundTop:'#5a8a4a', groundMid:'#4a7a3f', groundBot:'#3a5e32', grass:'#6db35a', deco:'trees' },
    volcano: { name:'Núi lửa', skyTop:'#5a1a12', skyBot:'#f0a060', sun:'#ffb05a', sunGlow:'rgba(255,120,50,0.35)', mountainFar:'#5a3a3a', mountainNear:'#3f2a2a', groundTop:'#5a4a3a', groundMid:'#4a3a2f', groundBot:'#2f241f', grass:'#7a5a44', deco:'rocks', lava:true },
    ice: { name:'Băng giá', skyTop:'#7fb6e8', skyBot:'#e8f6ff', sun:'#e8fbff', sunGlow:'rgba(200,240,255,0.35)', mountainFar:'#9fb6cc', mountainNear:'#7f9fb3', groundTop:'#d7eef8', groundMid:'#b8d8ea', groundBot:'#8fb6cc', grass:'#eefaff', deco:'ice' },
    night: { name:'Đêm sét', skyTop:'#141a2e', skyBot:'#3a2a4a', sun:'#d8d0ff', sunGlow:'rgba(180,170,255,0.18)', mountainFar:'#2a3348', mountainNear:'#1f2a3a', groundTop:'#3e4a3e', groundMid:'#2f3a2f', groundBot:'#1f281f', grass:'#5a7a5a', deco:'trees', night:true }
  };

  let current = 'forest';
  function setTheme(id){ if (THEMES[id]) current = id; }
  function getTheme(){ return current; }
  function getThemeName(id){ return (THEMES[id]||THEMES.forest).name; }

  // Platforms (lá/cành cây) - đứng được
  const PLATFORMS = [
    { x: SIDE + 70,  y: 300, w: 150, h: 16 },
    { x: SIDE + 405, y: 215, w: 150, h: 16 },
    { x: SIDE + 740, y: 300, w: 150, h: 16 }
  ];
  function getPlatforms(){ return PLATFORMS.map(p => ({...p})); }

  function drawSky(ctx, t) {
    const g = ctx.createLinearGradient(0, 0, 0, GROUND_Y);
    g.addColorStop(0, t.skyTop);
    g.addColorStop(1, t.skyBot);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, GROUND_Y);
    // sun/moon near center of original view
    const sunX = SIDE + 760;
    ctx.fillStyle = t.sunGlow;
    ctx.beginPath(); ctx.arc(sunX, 110, 60, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = t.sun;
    ctx.beginPath(); ctx.arc(sunX, 110, 28, 0, Math.PI * 2); ctx.fill();

    if (t.night) {
      ctx.fillStyle = 'rgba(255,255,255,0.8)';
      const stars = [[60,60],[160,90],[260,50],[420,70],[560,40],[680,85],[800,55],[920,100],[1040,70],[1160,50],[1280,90],[1400,60],[1500,110],[300,140],[900,130]];
      for (const s of stars){ ctx.fillRect(s[0], s[1], 2, 2); }
    }

    ctx.fillStyle = t.night ? 'rgba(120,120,150,0.25)' : (t.lava ? 'rgba(90,60,55,0.35)' : 'rgba(255,255,255,0.75)');
    [120, 420, 700, 980, 1260, 1480].forEach((x,i)=> drawCloud(ctx, x, 70 + (i%3)*20, 0.75 + (i%2)*0.25));
  }

  function drawCloud(ctx, x, y, s) {
    ctx.beginPath();
    ctx.ellipse(x, y, 46 * s, 20 * s, 0, 0, Math.PI * 2);
    ctx.ellipse(x + 38 * s, y + 4 * s, 36 * s, 18 * s, 0, 0, Math.PI * 2);
    ctx.ellipse(x - 34 * s, y + 6 * s, 30 * s, 16 * s, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  function drawMountains(ctx, t) {
    ctx.fillStyle = t.mountainFar;
    ctx.beginPath();
    ctx.moveTo(0, GROUND_Y);
    ctx.lineTo(0, 270); ctx.lineTo(120, 170); ctx.lineTo(260, 260); ctx.lineTo(420, 150);
    ctx.lineTo(560, 240); ctx.lineTo(720, 150); ctx.lineTo(860, 230); ctx.lineTo(980, 160);
    ctx.lineTo(1120, 250); ctx.lineTo(1260, 150); ctx.lineTo(1400, 240); ctx.lineTo(W, 190);
    ctx.lineTo(W, GROUND_Y);
    ctx.closePath(); ctx.fill();

    ctx.fillStyle = t.mountainNear;
    ctx.beginPath();
    ctx.moveTo(0, GROUND_Y);
    ctx.lineTo(0, 340); ctx.lineTo(100, 270); ctx.lineTo(220, 330); ctx.lineTo(360, 250);
    ctx.lineTo(500, 340); ctx.lineTo(660, 270); ctx.lineTo(800, 340); ctx.lineTo(940, 260);
    ctx.lineTo(1080, 330); ctx.lineTo(1220, 270); ctx.lineTo(1360, 330); ctx.lineTo(1500, 280);
    ctx.lineTo(W, 320); ctx.lineTo(W, GROUND_Y);
    ctx.closePath(); ctx.fill();

    if (t.lava) {
      ctx.strokeStyle = 'rgba(255,120,40,0.7)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(SIDE+470, 170); ctx.lineTo(SIDE+490, 200); ctx.lineTo(SIDE+480, 235);
      ctx.moveTo(SIDE+490, 200); ctx.lineTo(SIDE+515, 225);
      ctx.stroke();
      ctx.fillStyle = 'rgba(255,170,70,0.25)';
      ctx.beginPath(); ctx.ellipse(SIDE+490, 210, 26, 40, 0, 0, Math.PI*2); ctx.fill();
    }
  }

  function drawTree(ctx, x, y, scale, t) {
    const trunkH = 70 * scale;
    const trunkW = 14 * scale;
    ctx.fillStyle = t.lava ? '#4a2f28' : (t.night ? '#3a2f2a' : '#6b4a2f');
    ctx.fillRect(x - trunkW / 2, y - trunkH, trunkW, trunkH);
    ctx.fillStyle = t.night ? '#244a34' : (t.lava ? '#5a4a3a' : '#2f7a3a');
    drawLeafBlob(ctx, x, y - trunkH - 18 * scale, 34 * scale);
    ctx.fillStyle = t.night ? '#2f6245' : (t.lava ? '#6a5a46' : '#3f9a4a');
    drawLeafBlob(ctx, x - 18 * scale, y - trunkH + 2 * scale, 26 * scale);
    drawLeafBlob(ctx, x + 18 * scale, y - trunkH + 2 * scale, 26 * scale);
  }
  function drawLeafBlob(ctx, x, y, r) {
    ctx.beginPath(); ctx.ellipse(x, y, r, r * 0.78, 0, 0, Math.PI * 2); ctx.fill();
  }
  function drawIceCrystal(ctx, x, y, s) {
    ctx.fillStyle = '#bfefff';
    ctx.beginPath();
    ctx.moveTo(x, y - 60*s); ctx.lineTo(x + 14*s, y - 10*s); ctx.lineTo(x + 6*s, y); ctx.lineTo(x - 6*s, y); ctx.lineTo(x - 14*s, y - 10*s);
    ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#e8fbff';
    ctx.fillRect(x-2*s, y-52*s, 4*s, 50*s);
  }

  function drawBackDecor(ctx, t) {
    // Side extensions (left/right) + original center composition
    if (t.deco === 'trees') {
      const xs = [80, 220, 380, SIDE+90, SIDE+260, SIDE+520, SIDE+760, SIDE+900, W-260, W-120];
      const ss = [0.8, 0.65, 0.9, 1.0, 0.8, 0.9, 1.05, 0.75, 0.85, 0.7];
      xs.forEach((x,i)=> drawTree(ctx, x, GROUND_Y, ss[i], t));
    } else if (t.deco === 'ice') {
      const xs = [120, 280, SIDE+120, SIDE+360, SIDE+640, SIDE+860, W-260, W-120];
      const ss = [0.8, 0.6, 1.0, 0.7, 0.9, 0.75, 1.0, 0.7];
      xs.forEach((x,i)=> drawIceCrystal(ctx, x, GROUND_Y, ss[i]));
    } else if (t.deco === 'rocks') {
      ctx.fillStyle = '#4a3a36';
      [[120,GROUND_Y,90,35],[300,GROUND_Y,70,28],[SIDE+120,GROUND_Y,90,35],[SIDE+420,GROUND_Y,70,28],[SIDE+700,GROUND_Y,110,40],[SIDE+860,GROUND_Y,80,30],[W-260,GROUND_Y,90,34],[W-120,GROUND_Y,70,26]].forEach(r=>{
        ctx.beginPath(); ctx.ellipse(r[0], r[1], r[2], r[3], 0, Math.PI, 0); ctx.fill();
      });
    }

    ctx.fillStyle = t.deco === 'ice' ? '#a9d3e6' : (t.lava ? '#4a3a34' : '#3f6a3a');
    for (let i = 0; i < 20; i++) {
      const bx = i * 90 - 20;
      ctx.beginPath(); ctx.ellipse(bx, GROUND_Y - 2, 60, 18, 0, Math.PI, 0); ctx.fill();
    }
  }

  function drawGround(ctx, t) {
    const g = ctx.createLinearGradient(0, GROUND_Y, 0, H);
    g.addColorStop(0, t.groundTop);
    g.addColorStop(0.35, t.groundMid);
    g.addColorStop(1, t.groundBot);
    ctx.fillStyle = g;
    ctx.fillRect(0, GROUND_Y, W, H - GROUND_Y);

    ctx.fillStyle = t.grass;
    ctx.fillRect(0, GROUND_Y - 4, W, 8);

    if (t.lava) {
      ctx.strokeStyle = 'rgba(255,120,40,0.65)';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(160, H-30); ctx.lineTo(260, H-55); ctx.lineTo(420, H-25); ctx.lineTo(560, H-60);
      ctx.lineTo(760, H-28); ctx.lineTo(980, H-58); ctx.lineTo(1180, H-28); ctx.lineTo(1400, H-52);
      ctx.stroke();
      ctx.strokeStyle = 'rgba(255,200,90,0.35)';
      ctx.lineWidth = 6;
      ctx.stroke();
    }
    if (t.deco === 'ice') {
      ctx.strokeStyle = 'rgba(255,255,255,0.35)';
      ctx.lineWidth = 1.5;
      for(let i=0;i<16;i++){ ctx.beginPath(); ctx.moveTo(60+i*110,GROUND_Y+18); ctx.lineTo(100+i*110,GROUND_Y+58); ctx.stroke(); }
    }

    // subtle center markers (original arena center)
    ctx.strokeStyle = 'rgba(255,255,255,0.06)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(SIDE, GROUND_Y); ctx.lineTo(SIDE, H);
    ctx.moveTo(SIDE + VIEW_W, GROUND_Y); ctx.lineTo(SIDE + VIEW_W, H);
    ctx.stroke();
  }

  function blob(ctx, x, y, rx, ry){ ctx.beginPath(); ctx.ellipse(x,y,rx,ry,0,0,Math.PI*2); ctx.fill(); }

  function drawBigTree(ctx, x, groundY, t, opts) {
    const o = opts || {};
    const scale = o.scale || 1;
    const flip = o.flip ? -1 : 1;
    const trunkH = Math.round(230 * scale);
    const trunkW = Math.round(34 * scale);
    const trunkDark = t.lava ? '#4a2a20' : (t.night ? '#3f2d24' : '#6a3f22');
    const trunkMid  = t.lava ? '#6a3a2c' : (t.night ? '#5a3f30' : '#8a5732');
    const leafDark = t.night ? '#1f5a3a' : (t.lava ? '#5a5a3a' : '#1f7a3a');
    const leafMid  = t.night ? '#2f7a52' : (t.lava ? '#6f6a48' : '#3ea85a');
    const leafLight= t.night ? '#58b07a' : (t.lava ? '#8f8a62' : '#74d68a');

    // trunk
    ctx.fillStyle = trunkDark;
    ctx.fillRect(x - trunkW/2, groundY - trunkH, trunkW, trunkH);
    ctx.fillStyle = trunkMid;
    ctx.fillRect(x - trunkW/2 + 4, groundY - trunkH + 6, Math.max(6, trunkW*0.28), trunkH - 10);
    ctx.fillStyle = 'rgba(0,0,0,0.12)';
    ctx.fillRect(x + trunkW/2 - 8, groundY - trunkH + 8, 6, trunkH - 14);
    ctx.strokeStyle = 'rgba(0,0,0,0.18)';
    ctx.lineWidth = 2;
    for (let i=0;i<5;i++){
      const yy = groundY - trunkH + 35 + i*34;
      ctx.beginPath();
      ctx.moveTo(x - 8*scale, yy);
      ctx.quadraticCurveTo(x, yy + 6, x + 8*scale, yy + 2);
      ctx.stroke();
    }
    // roots
    ctx.fillStyle = trunkDark;
    ctx.beginPath();
    ctx.moveTo(x - trunkW/2 - 18*scale, groundY);
    ctx.quadraticCurveTo(x - trunkW/2, groundY - 18*scale, x - 4, groundY - 18*scale);
    ctx.lineTo(x - 4, groundY); ctx.closePath(); ctx.fill();
    ctx.beginPath();
    ctx.moveTo(x + trunkW/2 + 18*scale, groundY);
    ctx.quadraticCurveTo(x + trunkW/2, groundY - 18*scale, x + 4, groundY - 18*scale);
    ctx.lineTo(x + 4, groundY); ctx.closePath(); ctx.fill();

    // branches
    ctx.strokeStyle = trunkMid;
    ctx.lineCap = 'round';
    const branches = [
      { x1:0, y1:-trunkH*0.35, x2:-95*scale*flip, y2:-trunkH*0.62, w:9*scale },
      { x1:0, y1:-trunkH*0.50, x2: 95*scale*flip, y2:-trunkH*0.75, w:9*scale },
      { x1:0, y1:-trunkH*0.65, x2:-60*scale*flip, y2:-trunkH*0.88, w:7*scale },
      { x1:0, y1:-trunkH*0.72, x2: 55*scale*flip, y2:-trunkH*0.95, w:7*scale },
      { x1:0, y1:-trunkH*0.20, x2: 60*scale*flip, y2:-trunkH*0.38, w:7*scale }
    ];
    for (const b of branches){
      ctx.lineWidth = b.w;
      ctx.beginPath();
      ctx.moveTo(x + b.x1, groundY + b.y1);
      ctx.quadraticCurveTo(x + b.x1 + (b.x2-b.x1)*0.45, groundY + b.y1 + (b.y2-b.y1)*0.2, x + b.x2, groundY + b.y2);
      ctx.stroke();
    }

    // many canopies (nhiều tán lá)
    const canopies = o.canopies || [
      { dx:-95, dy:-trunkH*0.68, rx:78, ry:40 },
      { dx: 95, dy:-trunkH*0.80, rx:82, ry:42 },
      { dx: -5, dy:-trunkH*0.98, rx:92, ry:50 },
      { dx:-55, dy:-trunkH*0.88, rx:62, ry:34 },
      { dx: 60, dy:-trunkH*0.58, rx:68, ry:36 }
    ];
    ctx.fillStyle = leafDark;
    for (const c of canopies){ blob(ctx, x + c.dx*scale*flip, groundY + c.dy, c.rx*scale, c.ry*scale); }
    ctx.fillStyle = leafMid;
    for (const c of canopies){ blob(ctx, x + (c.dx - 8)*scale*flip, groundY + c.dy - 6*scale, c.rx*scale*0.82, c.ry*scale*0.78); }
    ctx.fillStyle = leafLight;
    for (const c of canopies){ blob(ctx, x + (c.dx - 18)*scale*flip, groundY + c.dy - 12*scale, c.rx*scale*0.45, c.ry*scale*0.40); }

    ctx.strokeStyle = t.night ? '#2f6a4a' : (t.lava ? '#6b6a4a' : '#4f9a52');
    ctx.lineWidth = 2;
    for (let i=0;i<6;i++){
      const sx = x + (-70 + i*28) * scale * flip;
      const sy = groundY - trunkH*0.55 + (i%2)*18;
      ctx.beginPath(); ctx.moveTo(sx, sy); ctx.quadraticCurveTo(sx+4, sy+10, sx+1, sy+18); ctx.stroke();
    }
  }

  function drawLeafPlatforms(ctx, t) {
    const leafDark = t.night ? '#1f5a3a' : (t.lava ? '#6a5a3a' : '#2e7d3f');
    const leafMid  = t.night ? '#3a8f5f' : (t.lava ? '#8a7650' : '#58b868');
    const leafLight= t.night ? '#62c08a' : (t.lava ? '#a89468' : '#8be08a');
    for (const p of PLATFORMS) {
      const cx = p.x + p.w/2;
      const cy = p.y + p.h/2;
      ctx.fillStyle = leafDark;
      blob(ctx, cx, cy + 2, p.w/2 + 12, 18);
      blob(ctx, cx - p.w*0.22, cy + 6, 26, 12);
      blob(ctx, cx + p.w*0.22, cy + 6, 26, 12);
      ctx.fillStyle = leafMid;
      blob(ctx, cx - 18, cy - 2, p.w/2 - 10, 13);
      blob(ctx, cx + 22, cy - 1, p.w/2 - 16, 12);
      blob(ctx, cx, cy - 4, p.w/2 - 28, 10);
      ctx.fillStyle = leafLight;
      blob(ctx, cx - 12, cy - 7, p.w/2 - 30, 8);
      blob(ctx, cx + 26, cy - 6, p.w/2 - 36, 7);
      ctx.strokeStyle = t.lava ? '#6a4a30' : '#6f5530';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(cx - p.w/2 + 10, cy + 10);
      ctx.quadraticCurveTo(cx - p.w/2 - 8, cy + 22, cx - p.w/2 - 16, cy + 34);
      ctx.stroke();
    }
  }

  function draw(ctx) {
    const t = THEMES[current] || THEMES.forest;
    ctx.clearRect(0, 0, W, H);
    drawSky(ctx, t);
    drawMountains(ctx, t);
    drawBackDecor(ctx, t);
    // big trees (tách xa nhau, nhiều tán lá)
    drawBigTree(ctx, SIDE + 90,  GROUND_Y, t, { scale: 1.0, flip:false, canopies:[
      { dx:-90, dy:-160, rx:74, ry:38 }, { dx:10, dy:-225, rx:96, ry:52 }, { dx:95, dy:-185, rx:78, ry:40 },
      { dx:-45, dy:-205, rx:60, ry:34 }, { dx:55, dy:-140, rx:62, ry:34 }, { dx:-10, dy:-250, rx:54, ry:30 }
    ]});
    drawBigTree(ctx, SIDE + 500, GROUND_Y, t, { scale: 1.08, flip:true, canopies:[
      { dx:-95, dy:-170, rx:80, ry:42 }, { dx:0, dy:-238, rx:100, ry:54 }, { dx:100, dy:-190, rx:82, ry:42 },
      { dx:-50, dy:-212, rx:64, ry:36 }, { dx:58, dy:-145, rx:66, ry:36 }, { dx:20, dy:-258, rx:56, ry:30 }
    ]});
    drawBigTree(ctx, SIDE + 950, GROUND_Y, t, { scale: 0.98, flip:false, canopies:[
      { dx:-90, dy:-165, rx:76, ry:40 }, { dx:5, dy:-228, rx:94, ry:50 }, { dx:92, dy:-182, rx:78, ry:40 },
      { dx:-48, dy:-205, rx:60, ry:34 }, { dx:60, dy:-142, rx:62, ry:34 }, { dx:-15, dy:-248, rx:52, ry:28 }
    ]});
    drawLeafPlatforms(ctx, t);
    drawGround(ctx, t);
  }

  // --- Lobby animated background (fire / lightning / ice) ---
  const fx = { t: 0, particles: [], bolts: [] };
  function initLobbyFx(w, h){
    fx.particles = [];
    for(let i=0;i<90;i++) fx.particles.push(spawnFxParticle(w,h,true));
  }
  function spawnFxParticle(w,h,randomY){
    const r = Math.random();
    const type = r < 0.55 ? 'fire' : (r < 0.75 ? 'ember' : (r < 0.9 ? 'ice' : 'smoke'));
    return {
      type,
      x: Math.random()*w,
      y: randomY ? Math.random()*h : h + Math.random()*60,
      vx: (Math.random()-0.5) * (type==='ice'?30:40),
      vy: type==='ice' ? (20+Math.random()*40) : -(30+Math.random()*90),
      life: 1+Math.random()*2,
      maxLife: 1+Math.random()*2,
      size: type==='smoke' ? (10+Math.random()*22) : (2+Math.random()*4)
    };
  }
  function drawLobbyBg(canvas, dt){
    if(!canvas) return;
    const ctx = canvas.getContext('2d');
    const w = canvas.width, h = canvas.height;
    if (fx.particles.length === 0) initLobbyFx(w,h);
    fx.t += dt;

    const g = ctx.createLinearGradient(0,0,0,h);
    g.addColorStop(0,'#2a0a10');
    g.addColorStop(0.35,'#7a1a10');
    g.addColorStop(0.7,'#d04a18');
    g.addColorStop(1,'#2a0d08');
    ctx.fillStyle = g;
    ctx.fillRect(0,0,w,h);

    const g1 = ctx.createRadialGradient(w*0.18,h*0.25,10,w*0.18,h*0.25,w*0.35);
    g1.addColorStop(0,'rgba(120,220,255,0.25)'); g1.addColorStop(1,'rgba(120,220,255,0)');
    ctx.fillStyle=g1; ctx.fillRect(0,0,w,h);
    const g2 = ctx.createRadialGradient(w*0.82,h*0.3,10,w*0.82,h*0.3,w*0.35);
    g2.addColorStop(0,'rgba(180,140,255,0.22)'); g2.addColorStop(1,'rgba(180,140,255,0)');
    ctx.fillStyle=g2; ctx.fillRect(0,0,w,h);

    ctx.fillStyle = '#140808';
    ctx.fillRect(0,h*0.78,w,h*0.22);
    ctx.fillStyle = 'rgba(30,8,6,0.9)';
    ctx.beginPath();
    ctx.moveTo(0,h*0.78);
    for(let x=0;x<=w;x+=40){
      const yy = h*0.78 - (10 + Math.sin(x*0.03 + fx.t*0.002)*10 + (x%80===0?26:0));
      ctx.lineTo(x, yy);
    }
    ctx.lineTo(w,h); ctx.lineTo(0,h); ctx.closePath(); ctx.fill();

    for(let i=fx.particles.length-1;i>=0;i--){
      const p = fx.particles[i];
      p.life -= dt/1000;
      p.x += p.vx * dt/1000;
      p.y += p.vy * dt/1000;
      if(p.type==='fire' || p.type==='ember'){ p.vx += Math.sin(fx.t*0.003 + i)*2*dt/1000; }
      if(p.type==='smoke'){ p.vx *= 0.99; p.size += dt*0.01; }
      if(p.life <= 0 || p.y < -60 || p.y > h+80 || p.x < -60 || p.x > w+60){
        fx.particles[i] = spawnFxParticle(w,h,false);
        continue;
      }
      const a = Math.max(0, Math.min(1, p.life / p.maxLife));
      ctx.globalAlpha = a * (p.type==='smoke'?0.25:0.8);
      if(p.type==='fire'){
        ctx.fillStyle = 'rgb(255,' + (120 + Math.floor(100*a)) + ',40)';
        ctx.beginPath(); ctx.arc(p.x,p.y,p.size,0,Math.PI*2); ctx.fill();
      } else if(p.type==='ember'){
        ctx.fillStyle = '#ffd38a';
        ctx.fillRect(p.x,p.y,p.size,p.size);
      } else if(p.type==='ice'){
        ctx.fillStyle = '#bff2ff';
        ctx.fillRect(p.x,p.y,p.size, p.size*2.2);
        ctx.globalAlpha = a*0.3;
        ctx.fillStyle = '#eaffff';
        ctx.fillRect(p.x-1,p.y-1,p.size+2, p.size*2.2+2);
      } else {
        ctx.fillStyle = '#9a8a88';
        ctx.beginPath(); ctx.arc(p.x,p.y,p.size,0,Math.PI*2); ctx.fill();
      }
      ctx.globalAlpha = 1;
    }

    if (Math.random() < 0.02) {
      fx.bolts.push({x: w*0.2 + Math.random()*w*0.6, life: 120, max:120});
    }
    for(let i=fx.bolts.length-1;i>=0;i--){
      const b = fx.bolts[i]; b.life -= dt;
      if(b.life<=0){ fx.bolts.splice(i,1); continue; }
      const a = b.life/b.max;
      ctx.globalAlpha = a*0.8;
      ctx.strokeStyle = '#d7f3ff';
      ctx.lineWidth = 2;
      ctx.beginPath();
      let x=b.x, y=0;
      ctx.moveTo(x,y);
      while(y<h*0.75){ const nx=x+(Math.random()-0.5)*50; const ny=y+20+Math.random()*35; ctx.lineTo(nx,ny); x=nx; y=ny; }
      ctx.stroke();
      ctx.globalAlpha = a*0.2;
      ctx.strokeStyle = '#8fd8ff';
      ctx.lineWidth = 8;
      ctx.stroke();
      ctx.globalAlpha = 1;
    }

    const vg = ctx.createRadialGradient(w*0.5,h*0.45, h*0.2, w*0.5,h*0.5, h*0.85);
    vg.addColorStop(0,'rgba(0,0,0,0)');
    vg.addColorStop(1,'rgba(0,0,0,0.55)');
    ctx.fillStyle = vg; ctx.fillRect(0,0,w,h);
  }

  window.ArenaBackground = {
    W: W,
    H: H,
    GROUND_Y: GROUND_Y,
    VIEW_W: VIEW_W,
    VIEW_H: VIEW_H,
    SIDE_PAD: SIDE,
    draw: draw,
    setTheme: setTheme,
    getTheme: getTheme,
    getThemeName: getThemeName,
    THEMES: THEMES,
    drawLobbyBg: drawLobbyBg,
    getPlatforms: getPlatforms
  };
})();

const fs=require('fs');
const p='D:/lienquanmobile/chay thu/js/character.js';
let t=fs.readFileSync(p,'utf8');
const old = `      if (charge && p.onGround) {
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
        // friction
        p.vx *= FRICTION;
        if (Math.abs(p.vx) < 10) p.vx = 0;
      }

      // block (hold down on ground)
      if (down && p.onGround && !charge) {
        p.blocking = true;
      }

      // jump
      if (up && p.onGround && !down && !charge) {
        p.vy = JUMP_VEL;
        p.onGround = false;
        p.blocking = false;
      }`;
if(!t.includes(old)){ console.log('NOT FOUND'); process.exit(1); }
const neu = `      if (charge && p.onGround) {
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
        // friction
        p.vx *= FRICTION;
        if (Math.abs(p.vx) < 10) p.vx = 0;
      }

      // block (hold down on ground)
      if (down && p.onGround && !charge) {
        p.blocking = true;
      }

      // fast fall: bam W roi bam S khi dang tren khong -> roi nhanh xuong dat
      if (!p.onGround && down && p.vy < 900) {
        p.vy = 900;
      }

      // jump
      if (up && p.onGround && !down && !charge) {
        p.vy = JUMP_VEL;
        p.onGround = false;
        p.blocking = false;
      }`;
t=t.replace(old,neu);
fs.writeFileSync(p,t,'utf8'); console.log('ok');

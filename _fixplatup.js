const fs=require('fs');
const p='D:/lienquanmobile/chay thu/js/background.js';
let t=fs.readFileSync(p,'utf8');
const old = `  // Platforms (lA�/cA�nh cA�y) - �\`��cng �\`�����c
  const PLATFORMS = [
    { x: SIDE + 70,  y: 365, w: 150, h: 16 },
    { x: SIDE + 405, y: 310, w: 150, h: 16 },
    { x: SIDE + 740, y: 365, w: 150, h: 16 }
  ];`;
if(!t.includes(old)){
  // fallback by index
  const start=t.indexOf('  const PLATFORMS = [');
  const end=t.indexOf('  ];', start);
  if(start<0||end<0){ console.log('NOT FOUND'); process.exit(1); }
  const neu = `  const PLATFORMS = [
    { x: SIDE + 70,  y: 320, w: 150, h: 16 },
    { x: SIDE + 405, y: 255, w: 150, h: 16 },
    { x: SIDE + 740, y: 320, w: 150, h: 16 }
  ];`;
  t=t.slice(0,start)+neu+t.slice(end+4);
  fs.writeFileSync(p,t,'utf8'); console.log('ok fallback'); process.exit(0);
}
const neu = `  // Platforms (la/canh cay) - dung duoc (da nang cao)
  const PLATFORMS = [
    { x: SIDE + 70,  y: 320, w: 150, h: 16 },
    { x: SIDE + 405, y: 255, w: 150, h: 16 },
    { x: SIDE + 740, y: 320, w: 150, h: 16 }
  ];`;
t=t.replace(old, neu);
fs.writeFileSync(p,t,'utf8'); console.log('ok');

const fs=require('fs');
const p='D:/lienquanmobile/chay thu/js/skills.js';
let t=fs.readFileSync(p,'utf8');
const start=t.indexOf("thunder_slash: {");
const end=t.indexOf("    // S+O: ton het nang luong tich tru, tru 200 mau");
if(start<0||end<0){ console.log('NOT FOUND',start,end); process.exit(1); }
const neu = `thunder_slash: {
      id: 'thunder_slash', name: 'DAI CHUONG', type: 'ult',
      damage: 100, range: 2000, width: 2000, height: 120, yOffset: -145,
      duration: 900, activeStart: 220, activeEnd: 520,
      cooldown: 3000, hitstun: 900, knockbackX: 520, knockbackY: -260,
      lunge: 0, energyCost: 100, energyGain: 0, color: '#ffe95a',
      super: true, effect: 'beam', blockable: true, pierceGuard: true,
      fullMapBeam: true, beamTop: 260, consumeTier: 1
    },
`;
t=t.slice(0,start)+neu+t.slice(end);
fs.writeFileSync(p,t,'utf8'); console.log('ok');

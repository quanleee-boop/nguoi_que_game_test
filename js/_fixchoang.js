const fs=require('fs');
const p='D:/lienquanmobile/chay thu/js/character.js';
let t=fs.readFileSync(p,'utf8');
t = t.replace("ctx.fillText('CHOÁNG', x + w / 2, y - 14);", "ctx.fillText('CHOÁNG', x + w / 2, y - 14);");
// brute force: replace the line containing CHO and NG in that spot
t = t.replace(/ctx\.fillText\('CHO[^']*NG', x \+ w \/ 2, y - 14\);/, "ctx.fillText('CHOÁNG', x + w / 2, y - 14);");
fs.writeFileSync(p,t,'utf8'); console.log('ok');

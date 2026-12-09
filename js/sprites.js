// sprites.js - sprite nhan vat (nguon: hinh_anh/villager_variants.json)
(function () {
  const VILLAGER_MASON = {"grid":{"width":26,"height":47},"name":"Dân làng (gốc)","palette":{".":"transparent","O":"#2B241E","W":"#ECE9DE","L":"#B9C5C3","C":"#62A3A8","T":"#45777D","G":"#7C8381","S":"#E39B7B","H":"#F2B699","D":"#B86E52","E":"#2B6B2E","B":"#593722","K":"#3B2416","F":"#1E1612"},"pixels":[".BBBBBBBBBBBBBBBBBBBBB....","BLLLLLLLLLLLLWWWWWWWWWB...","BLGGGGGGGGGGLWWWWWWWWWB...","BGTTTTTTTTTTGCCCCCCCCCB...","BGTTTTTTTTTTGCCGGGGGCCB...","BGTTEETTTTEEGGWWWWWWWGB...","BTEEGGEEEEGLTWWWWWWWWWB...","BLGGGGGGGGGGLWWWWWWWWWB...","KKKKBBBBOOOOOOKKKKKOKOO...",".BDBGGGGKDDDDDDDDDDDDB....",".BHBLLLLODDSSSFKKKKKSB....",".BHBLLLLODDSHHFKKKKKHB....",".BHBGLLGKDSSHHWGSSGWHB....",".BHBOOKKDDSSHHWTHHGWHB....",".BHDDDDDDSSSSHHSBBBBBB....",".BHSSSSSSSSSSSHSBDDDSSB...",".BHSSSSSSSSSSDHBBDDSSSB...",".BHSSSSSSSSSSDHBBDDSSSB...",".BSSSSSSSSSSSDHDBDDSSSB...",".BDSSSSSSSSSSDDDBDDDSSB...","..KBBBBBBBBBBBBBBDDSSSB...","...CKBBBBBFFFKOKBBBBKKB...","...OEGCCCGEEOBBBBBBFE.....","...OEGGCCCCGEEEEEEEECOE...","...ECGGGGCCCGTCLGGTGTCGO..","...ECGGGGCCCCCTLWWGTCCCCE.","...KFGGGGGGCCGCTGWWLTCCGGB","...KGFTGGGGGTTTETGGGETTTTE","...OGGFEGGGTTTEGGGTETTTTE.","....FOOFFGGTTTETGGGETTTTE.","....FFFFOFTTTEGGGTETTTTE..","...FTGBFFFFFFFFFFFFFFFFF..","...FBFBFOKKOOKKKKKOF......","...FBBBFFOOOTKBBBBBKF.....","...OFFFOOKKKBBBBBBBKO.....","...KGGGOKKKKKKKKKKKBO.....","...OGGGOKKOKBBBBBBBBBO....","..KGGGGOOKKKBBBBBBBBBO....","..OGGGGOKKKKBBBBBBBBBBO...","..FFFFFOOOOOBBBBBBBBBBO...",".FFFFFFFFFFFFFFFFFFFFFFF..",".FFFFFFKKKKF.FFFFFFKKKKF..","FKOFFFFFFFFO.FFFFFKKKKKKF.","FKKKKFKKKFF...FFKKKKKKKKF.","FFKKKKKKKKF...FOKKKFFFFF..","..FFOKKKKF.....FKFFFFF....","....FFFFFF.....FFFFF......"]};

  function makeImage(sprite, scale) {
    const w = sprite.grid.width;
    const h = sprite.grid.height;
    const c = document.createElement('canvas');
    c.width = w * scale;
    c.height = h * scale;
    const ctx = c.getContext('2d');
    ctx.imageSmoothingEnabled = false;
    const pal = sprite.palette;
    for (let y = 0; y < sprite.pixels.length; y++) {
      const row = sprite.pixels[y];
      for (let x = 0; x < row.length; x++) {
        const ch = row[x];
        const color = pal[ch];
        if (!color || color === 'transparent') continue;
        ctx.fillStyle = color;
        ctx.fillRect(x * scale, y * scale, scale, scale);
      }
    }
    return c;
  }

  function makeFlipped(img) {
    const c = document.createElement('canvas');
    c.width = img.width;
    c.height = img.height;
    const ctx = c.getContext('2d');
    ctx.imageSmoothingEnabled = false;
    ctx.translate(c.width, 0);
    ctx.scale(-1, 1);
    ctx.drawImage(img, 0, 0);
    return c;
  }

  function buildSprite(sprite, scale) {
    const right = makeImage(sprite, scale); // sprite goc
    const left = makeFlipped(right);
    return { right, left, width: right.width, height: right.height, scale };
  }

  window.ArenaSprites = {
    VILLAGER_MASON: VILLAGER_MASON,
    buildSprite: buildSprite
  };
})();

/* ============================================================
   scene.js — ヒーローの背景。低解像度の canvas に毎フレーム描く。
   空・雲・山を1枚（upper）に組み、それを水面に映してゆらす。
   ============================================================ */
(function (global) {
  'use strict';

  var BAYER = [[0, 8, 2, 10], [12, 4, 14, 6], [3, 11, 1, 9], [15, 7, 13, 5]];
  function dth(x, y) { return (BAYER[y & 3][x & 3] + .5) / 16; }
  function rng(seed) {
    return function () {
      seed |= 0; seed = (seed + 0x6D2B79F5) | 0;
      var t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  function hash(x, y) {
    var s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453;
    return s - Math.floor(s);
  }
  function vnoise(x, y) {
    var xi = Math.floor(x), yi = Math.floor(y), xf = x - xi, yf = y - yi;
    var u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf);
    var a = hash(xi, yi), b = hash(xi + 1, yi), c = hash(xi, yi + 1), d = hash(xi + 1, yi + 1);
    return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
  }
  function css(name) {
    return getComputedStyle(document.documentElement).getPropertyValue(name).trim();
  }
  /* 2色をディザで混ぜながら縦グラデーションを塗る */
  function ditherV(ctx, x0, y0, w, h, cA, cB, curve) {
    for (var y = 0; y < h; y++) {
      var r = h <= 1 ? 1 : y / (h - 1);
      if (curve) r = curve(r);
      for (var x = 0; x < w; x++) {
        ctx.fillStyle = r > dth(x, y) ? cB : cA;
        ctx.fillRect(x0 + x, y0 + y, 1, 1);
      }
    }
  }
  function mk(w, h) { var c = document.createElement('canvas'); c.width = Math.max(1, w); c.height = Math.max(1, h); return c; }
  /* 色の階段から1色えらぶ。段のあいだはディザでつなぐ */
  function ramp(cols, f, x, y) {
    var n = cols.length - 1;
    if (f <= 0) return cols[0];
    if (f >= n) return cols[n];
    var i = Math.floor(f), fr = (f - i - .32) / .36;         /* 境目の 1/3 だけディザ */
    return fr > dth(x, y) ? cols[i + 1] : cols[i];
  }

  var C = {
    sky: ['#a85a98', '#cf6798', '#f4718c', '#ff8f84', '#ffab7d', '#ffc98a', '#ffe3a6'],
    sun: '#ffe27a', sunCore: '#fff6d8',
    mtn: ['#c46a91', '#93497b'],
    sea: '#8a4478', deep: '#5e2b52',
    land: '#5e2b52', land2: '#7a3a5c', land3: '#93497b', ink: '#40203f',
    stone: ['#a55a86', '#7a3a5c', '#6a3152']
  };

  /* ---------- 部品 ---------- */

  function disc(g, cx, cy, rx, ry) {
    if (ry == null) ry = rx;
    cx = Math.round(cx); cy = Math.round(cy); ry = Math.max(1, Math.round(ry));
    for (var y = -ry; y <= ry; y++) {
      var w = Math.round(rx * Math.sqrt(1 - (y * y) / (ry * ry + .01)));
      if (w > 0) g.fillRect(cx - w, cy + y, w * 2, 1);
    }
  }

  /* 雲のかたち。[横, 縦, 半径]（雲の幅を1として）。底は y=0 */
  var SHAPES = [
    [[.22, -.10, .13], [.38, -.20, .19], [.56, -.26, .24], [.74, -.16, .17], [.88, -.07, .10], [.10, -.04, .07]],
    [[.16, -.07, .10], [.32, -.16, .16], [.50, -.18, .18], [.66, -.26, .22], [.84, -.11, .14]],
    [[.20, -.12, .15], [.40, -.28, .25], [.62, -.18, .20], [.80, -.10, .13], [.52, -.40, .13]]
  ];
  /* 遠い雲ほど空の色に溶ける：影の色から先に抜いていく */
  var CLOUD_FAR = [
    ['#a8588f', '#e8788f', '#ffb07e', '#ffe3a6'],
    ['#c46a91', '#f08a8c', '#ffbd84', '#ffe3a6'],
    ['#f08a8c', '#ffab7d', '#ffc98a', '#ffe9b8']
  ];

  /* 石垣：反りのある台形に、石の目地を入れる。夕日（左）側が明るい */
  function stoneBase(g, cx, by, topHalf, botHalf, h) {
    for (var r = 0; r < h; r++) {
      var u = r / Math.max(1, h - 1);
      var half = Math.round(topHalf + (botHalf - topHalf) * Math.pow(u, 1.7));
      var band = (r / 3) | 0, y = by - h + r;
      for (var x = -half; x < half; x++) {
        var joint = (r % 3 === 2) || (((x + 60) + (band % 2 ? 3 : 0)) % 6 === 0);
        var side = (x + half) / (half * 2);                    /* 0=夕日側 */
        var col = side < .30 ? C.stone[0] : (side < .72 ? C.stone[1] : C.stone[2]);
        if (joint) col = side < .30 ? C.stone[1] : C.land;
        if (x === -half || x === half - 1) col = (band % 2) ? C.stone[0] : C.stone[1];   /* 角の算木積み */
        g.fillStyle = col; g.fillRect(cx + x, y, 1, 1);
      }
    }
  }

  /* 天守。spec = { base:[上の半幅, 下の半幅, 高さ], tiers:[[幅, 壁の高さ]…], gables:破風をつける段の数 } */
  function castle(g, cx, by, spec) {
    var i, r, x;
    stoneBase(g, cx, by, spec.base[0], spec.base[1], spec.base[2]);
    var y = by - spec.base[2];
    for (i = 0; i < spec.tiers.length; i++) {
      var w = spec.tiers[i][0], h = spec.tiers[i][1], x0 = cx - (w >> 1), e = i === 0 ? 5 : 4;
      var plaster = Math.max(2, Math.round(h * .55));
      g.fillStyle = C.land; g.fillRect(x0, y - h, w, h);                       /* 下見板 */
      g.fillStyle = C.ink; g.fillRect(x0, y - 1, w, 1);
      for (x = 0; x < w; x++) {                                                /* 白壁 */
        g.fillStyle = x < w * .74 ? '#ffc98a' : '#e8788f';
        g.fillRect(x0 + x, y - h + 1, 1, plaster - 1);
      }
      g.fillStyle = '#c46a91'; g.fillRect(x0, y - h, w, 1);                    /* 軒下の影 */
      g.fillStyle = C.sun;                                                     /* 窓の灯 */
      for (x = 3; x < w - 3; x += 6) if ((x / 6 + i) % 3 !== 1) g.fillRect(x0 + x, y - h + plaster, 2, 2);
      g.fillStyle = C.ink;                                                     /* 屋根 */
      g.fillRect(x0 - e, y - h - 2, w + e * 2, 2);
      g.fillRect(x0 - e + 2, y - h - 3, w + e * 2 - 4, 1);
      g.fillRect(x0 - e - 1, y - h - 3, 2, 1); g.fillRect(x0 + w + e - 1, y - h - 3, 2, 1);
      g.fillRect(x0 - e - 2, y - h - 4, 1, 1); g.fillRect(x0 + w + e + 1, y - h - 4, 1, 1);
      g.fillStyle = C.land3; g.fillRect(x0 - e + 2, y - h - 3, Math.round((w + e * 2) * .42), 1);   /* 瓦に夕日 */
      if (i < spec.gables) {                                                   /* 千鳥破風 */
        var gw = i === 0 ? 12 : 10;
        g.fillStyle = C.ink;
        for (r = 0; r < gw / 2; r++) g.fillRect(cx - gw / 2 + r, y - h - 3 - r, gw - r * 2, 1);
        g.fillStyle = '#ffc98a'; g.fillRect(cx - 1, y - h - 4, 2, 2);
      }
      y -= h + 3;
    }
    var tw = spec.tiers[spec.tiers.length - 1][0] + 6;                         /* 入母屋としゃちほこ */
    g.fillStyle = C.ink;
    for (r = 0; r < 4; r++) g.fillRect(cx - (tw >> 1) + r * 2, y + 2 - r, tw - r * 4, 1);
    g.fillRect(cx - (tw >> 1) + 7, y - 2, tw - 14, 1);
    g.fillStyle = C.sun;
    g.fillRect(cx - (tw >> 1) + 6, y - 3, 1, 2); g.fillRect(cx + (tw >> 1) - 7, y - 3, 1, 2);
  }

  /* 丘と木立。まるい樹冠をならべ、夕日側の縁を明るくする */
  function hill(g, cx, hz, hw, hh, seed) {
    var rn = rng(seed), x, y, i, top = [], crown = [];
    function body(x) { return hz - Math.round(hh * Math.pow(Math.max(0, 1 - (x * x) / (hw * hw)), .62)); }
    for (x = -hw; x <= hw; x++) { top[x + hw] = body(x); crown[x + hw] = 0; }
    for (i = 0; i < hw * .55; i++) {
      var px = Math.round((rn() * 2 - 1) * hw * .94), r = 3 + ((rn() * 5) | 0);
      for (x = -r; x <= r; x++) {
        var k = px + x + hw;
        if (k < 0 || k > hw * 2) continue;
        var yy = body(px) - Math.round(Math.sqrt(r * r - x * x) * .75);
        if (yy < top[k]) { top[k] = yy; crown[k] = x / r; }     /* -1=樹冠の左端 */
      }
    }
    for (x = -hw; x <= hw; x++) {
      var t = top[x + hw];
      for (y = t; y < hz; y++) {
        var d = y - t, c = C.land;
        if (d < 2 && crown[x + hw] < -.15) c = C.land3;          /* 夕日が当たる縁 */
        else if (d < 4 && crown[x + hw] < .35 && dth(cx + x, y) > .4) c = C.land2;
        g.fillStyle = c; g.fillRect(cx + x, y, 1, 1);
      }
    }
  }

  var BIRD = [[[0, 0], [-1, -1], [-2, -1], [1, -1], [2, -1]], [[0, 0], [-1, 0], [-2, 1], [1, 0], [2, 1]]];

  /* ══════════════════════════════════════════════════ */
  function PixelScene(canvas, wrap) {
    this.cv = canvas; this.ctx = canvas.getContext('2d');
    this.wrap = wrap;
    this.t0 = performance.now(); this.visible = true;
    this.resize();
    var self = this;
    addEventListener('resize', function () { self.resize(); });
    if (global.IntersectionObserver) {
      new IntersectionObserver(function (e) { self.visible = e[0].isIntersecting; }, { threshold: 0 }).observe(wrap);
    }
    requestAnimationFrame(function loop(t) { self.frame(t); requestAnimationFrame(loop); });
  }

  PixelScene.prototype.resize = function () {
    var r = this.wrap.getBoundingClientRect();
    var cw = Math.max(320, Math.ceil(r.width)), ch = Math.max(300, Math.ceil(r.height));
    this.S = cw < 700 ? 3 : (cw > 1600 ? 5 : 4);
    this.W = Math.ceil(cw / this.S); this.H = Math.ceil(ch / this.S);
    this.cv.width = this.W; this.cv.height = this.H;
    this.cv.style.width = (this.W * this.S) + 'px'; this.cv.style.height = (this.H * this.S) + 'px';
    this.ctx.imageSmoothingEnabled = false;
    this.buildBG();
  };

  /* 動かない部分（空・山・城・手前の岸）を先に描いておく */
  PixelScene.prototype.buildBG = function () {
    var W = this.W, H = this.H, x, y, i;
    var hz = this.hz = Math.round(H * .60);
    var rn = rng(33);
    var hcx = Math.round(W * .83), hw = Math.round(W * .23), hh = Math.round(H * .095);
    var sx = this.sunX = hcx - Math.round(hw * .86), sy = this.sunY = hz - 6, R = 13;

    this.sky = mk(W, hz);
    var g = this.sky.getContext('2d'), n = C.sky.length - 1;
    for (y = 0; y < hz; y++) for (x = 0; x < W; x++) {
      var dx = x - sx, dy = (y - sy) * 1.35, d = Math.sqrt(dx * dx + dy * dy);
      var glow = Math.max(0, 1 - d / (W * .46));
      g.fillStyle = ramp(C.sky, (y / hz) * n * .80 + glow * glow * 2.6, x, y);
      g.fillRect(x, y, 1, 1);
    }
    g.fillStyle = C.sun; disc(g, sx, sy, R, R);
    g.fillStyle = C.sunCore; disc(g, sx, sy, R - 3, R - 3);

    this.mtn = mk(W, hz);
    g = this.mtn.getContext('2d');
    var L = [[.100, .0, .50], [.066, .06, .40]];
    for (i = 0; i < L.length; i++) {
      var amp = L[i][0] * H, x0 = L[i][1] * W, x1 = L[i][2] * W, ph = rn() * 9;
      g.fillStyle = C.mtn[i];
      for (x = 0; x < W; x++) {
        var u = (x - x0) / Math.max(1, x1 - x0);
        if (u < -.15 || u > 1.25) continue;
        var env = Math.max(0, Math.sin(Math.min(1, Math.max(0, (u + .15) / 1.4)) * Math.PI));
        var hgt = Math.round(amp * env * (.72 + .28 * Math.sin(x * .045 + ph) + .16 * Math.sin(x * .13 + ph * 2)));
        if (hgt >= 2) g.fillRect(x, hz - hgt, 1, hgt);
      }
    }
    hill(g, hcx, hz, hw, hh, 9);
    var mainX = hcx + 6, subX = hcx - Math.round(W * .092), topY = hz - hh + 4;
    /* 渡櫓（大小の天守をつなぐ） */
    stoneBase(g, (mainX + subX) >> 1, topY + 1, (mainX - subX) >> 1, (mainX - subX) >> 1, 7);
    g.fillStyle = '#ffc98a'; g.fillRect(subX, topY - 10, mainX - subX, 3);
    g.fillStyle = C.land; g.fillRect(subX, topY - 7, mainX - subX, 2);
    g.fillStyle = C.ink; g.fillRect(subX, topY - 12, mainX - subX, 2);
    castle(g, subX, topY + 2, { base: [12, 16, 9], tiers: [[20, 7], [14, 6], [9, 5]], gables: 1 });
    castle(g, mainX, topY, { base: [20, 27, 14], tiers: [[34, 9], [27, 8], [20, 7], [13, 6]], gables: 2 });

    /* 雲：遠さ d（0=手前 1=水平線ちかく）で、大きさ・厚み・速さ・色がきまる。
       遠い雲は小さくなるだけでなく、横から見るぶん薄くつぶれ、空の色に溶ける */
    this.clouds = [];
    for (i = 0; i < 8; i++) {
      var d = Math.min(1, Math.max(0, (i + rn() * .8) / 8)), w = Math.round(112 - 74 * d + rn() * 16);
      this.clouds.push({
        sh: SHAPES[i % 3], w: w, d: d, sq: .92 - .66 * d, ph: rn() * 6.28, spr: null, next: 0,
        x: rn() * (W + w), y: Math.round(hz * (.20 + .60 * Math.pow(d, .8))),
        sp: (3.0 - 2.7 * d) * (.8 + rn() * .4)
      });
    }
    this.clouds.sort(function (a, b) { return b.d - a.d; });

    this.fg = mk(W, H);
    g = this.fg.getContext('2d');
    g.fillStyle = C.ink;
    for (x = 0; x < W; x++) { var sh = this.shore(x); g.fillRect(x, sh, 1, H - sh); }
    this.blades = [];
    var rb = rng(4242);
    for (i = 0; i < W * .55; i++) this.blades.push({ x: (rb() * W) | 0, h: 2 + ((rb() * 6) | 0), p: rb() * 6.28, d: rb() < .25 });

    this.upper = mk(W, hz);
  };

  PixelScene.prototype.shore = function (x) {
    return this.H - 21 - Math.round(2.5 * Math.sin(x * .035 + 1) + 1.5 * Math.sin(x * .11));
  };

  /* 雲の絵を1枚つくる。
     玉の集まりで形を決め、太陽の方向へ進んで何ドットで外に出るかで明るさを決める。
     太陽に向いた縁ほど明るく、奥と上は影。玉の大きさは時間で少し変わる */
  PixelScene.prototype.cloudSprite = function (c, t, cx) {
    var w = c.w, sq = c.sq, pad = 6, h = Math.ceil(w * .58 * sq) + 2;
    var cv = c.spr || (c.spr = mk(w + pad * 2, h)), g = cv.getContext('2d');
    var n = c.sh.length, P = [], k, x, y, base = h - 1;
    for (k = 0; k < n; k++) {
      var p = c.sh[k], r = p[2] * w * (1 + .10 * Math.sin(t * .21 + c.ph + k * 1.9));
      P.push(pad + p[0] * w + Math.sin(t * .15 + c.ph + k) * 1.5, base + p[1] * w * sq, r, Math.max(1.5, r * sq));
    }
    function inside(x, y) {
      if (y >= base) return false;
      for (var i = 0; i < P.length; i += 4) {
        var dx = (x - P[i]) / P[i + 2], dy = (y - P[i + 1]) / P[i + 3];
        if (dx * dx + dy * dy <= 1) return true;
      }
      return false;
    }
    var lx = this.sunX - (cx + w / 2), ly = (this.sunY - c.y) + this.hz * .55, ll = Math.sqrt(lx * lx + ly * ly) || 1;
    lx /= ll; ly /= ll;
    var d1 = 1.2 + sq * .5, d2 = Math.max(2, w * .09 * sq), d3 = Math.max(4, w * .24 * sq);
    var pal = CLOUD_FAR[c.d > .66 ? 2 : c.d > .36 ? 1 : 0];
    g.clearRect(0, 0, cv.width, cv.height);
    for (y = 0; y < base; y++) for (x = 0; x < cv.width; x++) {
      if (!inside(x, y)) continue;
      var tone = !inside(x + lx * d1, y + ly * d1) ? 3
               : !inside(x + lx * d2, y + ly * d2) ? 2
               : !inside(x + lx * d3, y + ly * d3) ? 1 : 0;
      g.fillStyle = pal[tone];
      g.fillRect(x, y, 1, 1);
    }
    c.h = h; c.pad = pad;
  };

  PixelScene.prototype.frame = function (now) {
    if (!this.visible) return;
    var g = this.ctx, W = this.W, H = this.H, hz = this.hz, t = (now - this.t0) / 1000, i, x;
    var u = this.upper.getContext('2d');

    /* --- 水平線より上を1枚に組む --- */
    u.drawImage(this.sky, 0, 0);
    for (i = 0; i < this.clouds.length; i++) {
      var c = this.clouds[i], span = W + c.w + 16;
      var cx = ((c.x - t * c.sp) % span + span) % span - c.w - 8;
      if (!c.spr || t >= c.next) { this.cloudSprite(c, t, cx); c.next = t + .5 + (i % 4) * .13; }   /* 形はコマ送りで変える */
      u.drawImage(c.spr, Math.round(cx) - c.pad, c.y - c.h);
    }
    u.drawImage(this.mtn, 0, 0);

    /* 鳥の群れ：速さも高さもまちまち */
    u.fillStyle = C.ink;
    for (i = 0; i < 3; i++) {
      var per = 19 + i * 8.5, tt = t + i * 6.3 + 4, k = Math.floor(tt / per), ph = (tt % per) / per;
      var rn = rng(k * 131 + i * 17 + 3), dir = rn() < .5 ? 1 : -1, cnt = 2 + ((rn() * 4) | 0);
      var by = hz * (.14 + rn() * .42), dur = .45 + rn() * .4;
      if (ph > dur) continue;
      var bx = dir > 0 ? -12 + (ph / dur) * (W + 24) : W + 12 - (ph / dur) * (W + 24);
      for (var b = 0; b < cnt; b++) {
        var fx = Math.round(bx - dir * b * 7), fy = Math.round(by + (b % 2 ? 4 : 0) + b * 1.5 + Math.sin(t * 1.3 + b) * 1.5);
        var fr = BIRD[Math.sin(t * 9 + b * 1.7 + i) > 0 ? 0 : 1];
        for (var q = 0; q < fr.length; q++) u.fillRect(fx + fr[q][0], fy + fr[q][1], 1, 1);
      }
    }

    /* スクロールすると、奥の絵は手前の岸より遅れてついてくる */
    var sc = Math.max(0, Math.min(H, (global.scrollY || 0) / this.S)), dB = Math.round(sc * .22);

    g.fillStyle = C.sky[0]; g.fillRect(0, 0, W, H);
    g.drawImage(this.upper, 0, dB);

    /* --- 水面：上の絵をさかさに映して、行ごとに横へゆらす --- */
    var wz = hz + dB, depth = H - wz, j;
    for (j = 0; j < depth; j++) {
      var src = Math.max(0, hz - 1 - Math.floor(j * 1.25));
      var wob = Math.sin(j * .62 + t * 1.7) * (.5 + j * .045) + Math.sin(j * .23 - t * 1.1) * (j * .035);
      g.drawImage(this.upper, 0, src, W, 1, Math.round(wob), wz + j, W, 1);
    }
    g.fillStyle = C.sea;
    for (j = 0; j < depth; j += 2) {                             /* 深いほど海の色に沈める */
      g.globalAlpha = Math.min(.66, .18 + j / depth * .60);
      g.fillRect(0, wz + j, W, 2);
    }
    g.globalAlpha = 1;

    /* さざ波：流れるノイズのしきい値でハイライトを置く */
    for (j = 3; j < depth; j += 2) {
      var ns = .22 - j / depth * .12;
      for (x = 0; x < W; x += 2) {
        if (vnoise(x * ns + t * .55, j * .9 - t * .35) > .74) {
          g.fillStyle = Math.abs(x - this.sunX) < 10 + j * 1.3 ? '#ffe3a6' : '#e8788f';
          g.fillRect(x, wz + j, 2 + (j > depth * .5 ? 1 : 0), 1);
        }
      }
    }
    for (i = 0; i < 46; i++) {                                   /* 夕日の道 */
      var gy = 1 + Math.floor(hash(i, 1) * Math.max(1, depth - 4)), spread = 3 + gy * .9;
      if (Math.sin(t * (2.2 + hash(i, 3) * 3) + i * 1.9) > .15) {
        g.fillStyle = hash(i, 4) > .5 ? C.sunCore : C.sun;
        g.fillRect(this.sunX + Math.round((hash(i, 2) - .5) * 2 * spread), wz + gy, 1 + ((hash(i, 5) * 3) | 0), 1);
      }
    }
    g.fillStyle = '#ffe3a6';                                     /* 水平線 */
    for (x = 0; x < W; x++) if (hash(x, 9) > .25) g.fillRect(x, wz, 1, 1);

    /* --- 手前の岸と草 --- */
    g.drawImage(this.fg, 0, 0);
    for (i = 0; i < this.blades.length; i++) {
      var bl = this.blades[i], gy0 = this.shore(bl.x);
      var sw = Math.round(Math.sin(t * 1.5 + bl.p) * (bl.h > 5 ? 1.2 : .6));
      g.fillStyle = bl.d ? C.land : C.ink;
      g.fillRect(bl.x, gy0 - bl.h + 2, 1, bl.h);
      g.fillRect(bl.x + sw, gy0 - bl.h, 1, 2);
    }
  };

  /* ══════════════════════════════════════════════════
     作品サムネ
     data-art があれば、その作品の絵を描く。
     なければシードから風景を1枚つくる。
     ══════════════════════════════════════════════════ */
  var THUMB_PAL = [
    { s1: '#ffe9b8', s2: '#ffa9a0', s3: '#ff7d9c', a: '#5b3a68', b: '#2c1b3d', o: '#fff3d0' },
    { s1: '#d8f6ff', s2: '#7fd8f0', s3: '#3aa7d8', a: '#1d5c86', b: '#123a5c', o: '#fffbe8' },
    { s1: '#f3e0ff', s2: '#b79bf0', s3: '#7a6ad8', a: '#3b2f78', b: '#231c4d', o: '#ffe9a8' },
    { s1: '#e8ffe0', s2: '#9fe6a0', s3: '#4fb98a', a: '#22684f', b: '#123f33', o: '#fff6c8' },
    { s1: '#fff0d8', s2: '#ffc06a', s3: '#f0784a', a: '#8a3550', b: '#4d1f38', o: '#fff8e0' },
    { s1: '#0d1836', s2: '#22366e', s3: '#3d5a9e', a: '#0a1226', b: '#050a18', o: '#eaf2ff' }
  ];

  function R(g, c, x, y, w, h) { g.fillStyle = c; g.fillRect(Math.round(x), Math.round(y), w, h); }

  var ART = {
    /* kappalogic：ξ を小さくすると tanh が階段に近づく */
    kappa: function (g, w, h) {
      R(g, '#231c4d', 0, 0, w, h);
      var x, y;
      for (x = 0; x < w; x += 11) R(g, '#30286a', x, 0, 1, h);
      for (y = 0; y < h; y += 11) R(g, '#30286a', 0, y, w, 1);
      var cy = Math.round(h / 2), cx = Math.round(w / 2);
      for (x = 2; x < w - 2; x += 2) R(g, '#7a6ad8', x, cy, 1, 1);
      for (y = 4; y < h - 4; y += 2) R(g, '#7a6ad8', cx, y, 1, 1);
      var xi = [2.4, 1.0, .38, .02], col = ['#7a6ad8', '#ff7d9c', '#ffc06a', '#fff3d0'];
      for (var k = 0; k < xi.length; k++) {
        var prev = null;
        for (x = 6; x < w - 6; x++) {
          var u = (x - cx) / (w * .105);
          var v = Math.tanh(u / xi[k]);
          var yy = Math.round(cy - v * h * .36);
          var a = prev === null ? yy : Math.min(prev, yy), b = prev === null ? yy : Math.max(prev, yy);
          R(g, col[k], x, a, 1, b - a + 1);
          if (k === 3) R(g, col[k], x, a + 1, 1, b - a + 1);
          prev = yy;
        }
      }
      /* 0 と 1 のランプ */
      R(g, '#fff3d0', w - 22, cy - Math.round(h * .36) - 9, 9, 7); R(g, '#231c4d', w - 20, cy - Math.round(h * .36) - 7, 5, 3);
      R(g, '#fff3d0', 13, cy + Math.round(h * .36) + 4, 9, 7); R(g, '#231c4d', 15, cy + Math.round(h * .36) + 6, 5, 3);
      R(g, '#ffc06a', w - 19, cy - Math.round(h * .36) - 6, 3, 1);
    },

    /* PEAK-HLSL：左は素のまま、右はシェーダーを差したあと */
    peak: function (g, w, h) {
      var mid = Math.round(w * .5), hz = Math.round(h * .70), x, hh;
      function mount(x) {
        var a = Math.max(0, h * .56 - Math.abs(x - w * .46) * .78);
        var b = Math.max(0, h * .34 - Math.abs(x - w * .80) * .62);
        var c = Math.max(0, h * .26 - Math.abs(x - w * .14) * .55);
        return Math.round(Math.max(a, b, c));
      }
      R(g, '#a9b8c6', 0, 0, mid, h);
      ditherV(g, mid, 0, w - mid, Math.round(hz * .55), '#ffe9b8', '#ffa9a0');
      ditherV(g, mid, Math.round(hz * .55), w - mid, hz - Math.round(hz * .55), '#ffa9a0', '#ff7d9c');
      g.fillStyle = '#fff3d0'; disc(g, Math.round(w * .84), Math.round(h * .22), 8);
      for (x = 0; x < w; x++) {
        hh = mount(x); if (!hh) continue;
        if (x < mid) {
          R(g, '#72808e', x, hz - hh, 1, hh);
          if (hh > h * .40) R(g, '#dfe6ea', x, hz - hh, 1, Math.min(hh, Math.round((hh - h * .40) * 1.4) + 1));
        } else {
          var lit = x > w * .46;
          R(g, lit ? '#8a4478' : '#40203f', x, hz - hh, 1, hh);
          if (lit) for (var yy = 0; yy < hh; yy++) if (((x + yy * 2) % 5) === 0) R(g, '#cf6386', x, hz - hh + yy, 1, 1);
          if (hh > h * .40) R(g, '#fff3d0', x, hz - hh, 1, Math.min(hh, Math.round((hh - h * .40) * 1.4) + 1));
        }
      }
      R(g, '#5d6b58', 0, hz, mid, h - hz);
      ditherV(g, mid, hz, w - mid, h - hz, '#5e2b52', '#2c1b3d');
      for (x = mid + 3; x < w; x += 7) R(g, '#b8695f', x, hz + 3 + (x % 3) * 3, 2, 1);
      /* 光のすじ */
      g.globalAlpha = .45;
      for (var s = 0; s < 5; s++) for (var d = 0; d < 70; d += 2) { var lx = w * .84 - 12 - s * 9 - d * .9; if (lx > mid + 1) R(g, '#fff3d0', lx, h * .22 + 8 + d, 1, 1); }
      g.globalAlpha = 1;
      /* 頂上の旗 */
      var px = Math.round(w * .46), py = hz - mount(px);
      R(g, '#fff3d0', px, py - 9, 1, 9); R(g, '#ff5f92', px + 1, py - 9, 5, 3);
      /* 境目のつまみ */
      R(g, '#fff3d0', mid, 0, 1, h); R(g, '#40203f', mid - 4, Math.round(h / 2) - 5, 9, 10);
      R(g, '#fff3d0', mid - 3, Math.round(h / 2) - 4, 7, 8);
      R(g, '#40203f', mid - 2, Math.round(h / 2) - 1, 1, 2); R(g, '#40203f', mid + 2, Math.round(h / 2) - 1, 1, 2);
    },

    /* SKULL：ゾンビが家を囲む夜 */
    skull: function (g, w, h) {
      var gy = Math.round(h * .72), x, y, i;
      ditherV(g, 0, 0, w, gy, '#0d1836', '#2a3f7c');
      var rn = rng(66);
      for (i = 0; i < 34; i++) R(g, '#eaf2ff', rn() * w, rn() * gy * .7, 1, 1);
      g.fillStyle = '#eaf2ff'; g.fillRect(24, 14, 14, 14);
      R(g, '#b9c6e6', 27, 17, 3, 3); R(g, '#b9c6e6', 33, 22, 2, 2);
      /* 地面のブロック */
      for (x = 0; x < w; x += 12) {
        R(g, '#3f7a3a', x, gy, 12, 4); R(g, '#5a3d28', x, gy + 4, 12, h - gy - 4);
        R(g, '#2f5e2c', x + 11, gy, 1, 4); R(g, '#43301f', x + 11, gy + 4, 1, h);
        R(g, '#6e4c33', x + 3, gy + 8 + (x % 24 ? 4 : 0), 2, 2);
      }
      R(g, '#43301f', 0, gy + 16, w, 1);
      /* 家 */
      var hx = Math.round(w * .62), hw = 56, hh2 = 38;
      R(g, '#8a6a3a', hx, gy - hh2, hw, hh2);
      for (y = gy - hh2 + 6; y < gy; y += 6) R(g, '#6e5330', hx, y, hw, 1);
      for (i = 0; i < 5; i++) R(g, '#4d1f38', hx - 6 + i * 4, gy - hh2 - 4 - i * 4, hw + 12 - i * 8, 4);
      R(g, '#ffe27a', hx + 8, gy - 26, 12, 12); R(g, '#8a6a3a', hx + 13, gy - 26, 2, 12); R(g, '#8a6a3a', hx + 8, gy - 21, 12, 2);
      R(g, '#4d2f1c', hx + 34, gy - 22, 12, 22); R(g, '#ffe27a', hx + 43, gy - 12, 2, 2);
      g.globalAlpha = .25; R(g, '#ffe27a', hx + 4, gy - 30, 20, 20); g.globalAlpha = 1;
      /* ゾンビ */
      function zombie(zx, zy, climb) {
        R(g, '#3b3f8a', zx, zy - 10, 3, 10); R(g, '#3b3f8a', zx + 5, zy - 10, 3, 10);
        R(g, '#2f8f9a', zx, zy - 20, 8, 10);
        R(g, '#4f9a4a', zx, zy - 28, 8, 8);
        R(g, '#0a1226', zx + 4, zy - 25, 1, 2); R(g, '#0a1226', zx + 6, zy - 25, 1, 2);
        R(g, '#3a7a36', zx + 4, zy - 22, 3, 1);
        if (climb) { R(g, '#4f9a4a', zx + 6, zy - 30, 3, 9); R(g, '#4f9a4a', zx + 1, zy - 30, 3, 6); }
        else R(g, '#4f9a4a', zx + 8, zy - 19, 8, 3);
      }
      zombie(Math.round(w * .10), gy, false);
      zombie(Math.round(w * .30), gy, false);
      zombie(hx - 10, gy - 6, true);
      /* 回り込みの経路 */
      for (i = 0; i < 26; i++) {
        var a = i / 25;
        var qx = w * .16 + a * (w * .80), qy = gy + 12 + Math.sin(a * Math.PI) * 10;
        if (i % 2 === 0) R(g, '#ff7d9c', qx, qy, 3, 2);
      }
      R(g, '#ff7d9c', w * .96, gy + 8, 2, 6); R(g, '#ff7d9c', w * .96 - 3, gy + 8, 8, 2);
    },

    /* 実況ちゃん：編集のタイムライン */
    jikkyo: function (g, w, h) {
      R(g, '#231c4d', 0, 0, w, h);
      var px = 10, py = 8, pw = Math.round(w * .56), ph = Math.round(h * .52), i, x;
      R(g, '#fff3d0', px - 1, py - 1, pw + 2, ph + 2);
      ditherV(g, px, py, pw, Math.round(ph * .62), '#d8f6ff', '#7fd8f0');
      R(g, '#4fb98a', px, py + Math.round(ph * .62), pw, ph - Math.round(ph * .62));
      for (x = 0; x < pw; x += 9) R(g, '#3a9a70', px + x, py + Math.round(ph * .62) + 3 + (x % 2) * 4, 5, 2);
      R(g, '#231c4d', px + 6, py + ph - 14, pw - 12, 9);
      for (x = 0; x < pw - 22; x += 7) R(g, '#fff3d0', px + 11 + x, py + ph - 11, 5, 3);
      var cx = px + Math.round(pw / 2), cy = py + Math.round(ph * .40);
      for (i = 0; i < 10; i++) R(g, '#fff3d0', cx - 5 + i, cy - 9 + i, 1, 19 - i * 2);
      /* 波形 */
      var rn = rng(14), wx0 = px + pw + 10;
      R(g, '#30286a', wx0, py, w - wx0 - 8, ph);
      for (x = wx0 + 3; x < w - 11; x += 3) {
        var a = 3 + ((rn() * (ph * .40)) | 0);
        R(g, '#7fd8f0', x, py + Math.round(ph / 2) - a, 2, a * 2);
      }
      /* トラック */
      var ty = py + ph + 12, col = ['#ff7d9c', '#ffc06a', '#9fe6a0'];
      for (i = 0; i < 3; i++) {
        var y = ty + i * 14;
        R(g, '#30286a', 8, y, w - 16, 10);
        var cx2 = 10;
        while (cx2 < w - 20) {
          var len = 14 + ((rn() * 40) | 0);
          if (cx2 + len > w - 10) len = w - 10 - cx2;
          R(g, col[i], cx2, y + 1, len, 8);
          R(g, '#231c4d', cx2 + 2, y + 3, Math.max(1, len - 4), 1);
          cx2 += len + 3 + ((rn() * 8) | 0);
        }
      }
      var hx = Math.round(w * .58);
      R(g, '#fff3d0', hx, ty - 6, 1, 3 * 14 + 4);
      R(g, '#fff3d0', hx - 3, ty - 8, 7, 3); R(g, '#fff3d0', hx - 2, ty - 5, 5, 1);
    },

    /* フレンドリー・ファイア：闘技場 */
    ff: function (g, w, h) {
      var fy = Math.round(h * .58), x, y, i;
      ditherV(g, 0, 0, w, fy, '#d8f6ff', '#7fd8f0');
      /* 奥の城壁 */
      for (x = 0; x < w; x += 16) {
        R(g, '#8a93a6', x, fy - 26, 16, 26); R(g, '#6f7890', x + 15, fy - 26, 1, 26);
        R(g, '#8a93a6', x + 2, fy - 32, 6, 6); R(g, '#6f7890', x, fy - 13, 16, 1);
      }
      /* 床 */
      for (y = fy, i = 0; y < h; i++) {
        var rh = 5 + i * 2, cw = 14 + i * 5;
        for (x = -((i * 7) % cw); x < w; x += cw) R(g, ((Math.floor((x + i * 7) / cw) + i) & 1) ? '#e8d8a8' : '#cdb888', x, y, cw, rh);
        y += rh;
      }
      function player(px, col, hair, flip) {
        var by = Math.round(h * .86), d = flip ? -1 : 1;
        R(g, '#2c1b3d', px, by - 12, 4, 12); R(g, '#2c1b3d', px + 6, by - 12, 4, 12);
        R(g, col, px, by - 26, 10, 14);
        R(g, '#f2c9a0', px, by - 36, 10, 10); R(g, hair, px, by - 37, 10, 4);
        R(g, '#2c1b3d', px + (flip ? 2 : 6), by - 31, 2, 2);
        R(g, col, px + (flip ? -5 : 10), by - 24, 5, 4);
        for (i = 0; i < 14; i++) R(g, '#eef2f6', px + (flip ? -6 - i : 15 + i), by - 24 - i, 2, 2);
        R(g, '#8a6a3a', px + (flip ? -7 : 13), by - 22, 4, 2);
      }
      player(Math.round(w * .20), '#3f57d4', '#5b3a28', false);
      player(Math.round(w * .74), '#ff5f92', '#ffe27a', true);
      /* TNT と爆発 */
      var tx = Math.round(w * .46), ty2 = Math.round(h * .86) - 16;
      R(g, '#d63a4a', tx, ty2, 16, 16); R(g, '#fff3d0', tx, ty2 + 5, 16, 6);
      R(g, '#2c1b3d', tx + 2, ty2 + 7, 3, 2); R(g, '#2c1b3d', tx + 7, ty2 + 7, 2, 2); R(g, '#2c1b3d', tx + 11, ty2 + 7, 3, 2);
      R(g, '#2c1b3d', tx + 7, ty2 - 4, 2, 4); R(g, '#ffe27a', tx + 6, ty2 - 7, 4, 3);
      var ex = tx + 8, ey = Math.round(h * .34);
      for (i = 0; i < 12; i++) {
        var a = i / 12 * Math.PI * 2, r1 = i % 2 ? 9 : 16;
        for (var r = 4; r < r1; r += 2) R(g, i % 2 ? '#ffc06a' : '#ffe27a', ex + Math.cos(a) * r, ey + Math.sin(a) * r, 2, 2);
      }
      R(g, '#fff3d0', ex - 3, ey - 3, 7, 7);
      /* 矢 */
      for (i = 0; i < 12; i++) R(g, '#5b3a28', w * .30 + i * 2, h * .22 + i * .5, 2, 1);
      R(g, '#eef2f6', w * .30 + 24, h * .22 + 5, 3, 3);
    }
  };

  function drawThumb(cv, seed, w, h, art) {
    cv.width = w; cv.height = h;
    var g = cv.getContext('2d');
    if (art && ART[art]) { ART[art](g, w, h); return; }
    var rn = rng(seed * 2654435761 % 2147483647);
    var p = THUMB_PAL[(rn() * THUMB_PAL.length) | 0];
    var hz = Math.round(h * (.5 + rn() * .18));

    ditherV(g, 0, 0, w, Math.round(hz * .6), p.s1, p.s2);
    ditherV(g, 0, Math.round(hz * .6), w, hz - Math.round(hz * .6), p.s2, p.s3);

    var sx = 8 + ((rn() * (w - 16)) | 0), sy = 6 + ((rn() * (hz * .4)) | 0), Rr = 4 + ((rn() * 4) | 0);
    g.fillStyle = p.o;
    disc(g, sx, sy, Rr);

    if (p.s1 === '#0d1836') {
      g.fillStyle = p.o;
      for (var st = 0; st < 26; st++) g.fillRect((rn() * w) | 0, (rn() * hz * .8) | 0, 1, 1);
    }

    var mk = 1 + ((rn() * 2) | 0);
    for (var m = 0; m < mk; m++) {
      var px = (rn() * w) | 0, ph = 6 + ((rn() * (h * .22)) | 0), slope = .4 + rn() * .5;
      g.fillStyle = m === 0 ? p.a : p.b;
      for (var ix = 0; ix < w; ix++) {
        var hh = Math.max(0, ph - Math.round(Math.abs(ix - px) * slope));
        if (hh > 0) g.fillRect(ix, hz - hh, 1, hh);
      }
    }

    ditherV(g, 0, hz, w, h - hz, p.s3, p.b, function (r) { return Math.pow(r, .7); });
    g.fillStyle = p.o;
    g.fillRect(0, hz, w, 1);
    for (var q = 0; q < 30; q++) {
      var wy = hz + 2 + ((rn() * (h - hz - 3)) | 0);
      g.fillStyle = q % 3 ? p.o : p.s2;
      g.fillRect((rn() * w) | 0, wy, 1 + ((rn() * 3) | 0), 1);
    }
    g.fillStyle = p.o;
    for (var r2 = 0; r2 < 10; r2++) {
      var ry = hz + 1 + r2 * 2;
      if (ry > h) break;
      g.fillRect(sx - 1 - ((rn() * 3) | 0), ry, 2 + ((rn() * 3) | 0), 1);
    }

    g.fillStyle = p.b;
    var fy = h - 3 - ((rn() * 3) | 0);
    g.fillRect(0, fy, w, h - fy);
    for (var t2 = 0; t2 < 4; t2++) {
      var tx = ((rn() * w) | 0), th = 3 + ((rn() * 6) | 0);
      g.fillRect(tx, fy - th, 1, th);
      g.fillRect(tx - 1, fy - th - 2, 3, 3);
    }
  }

  /* ══════════════════════════════════════════════════
     ポラロイドの下に敷く、桜のちいさな背景
     ══════════════════════════════════════════════════ */
  function drawSakura(cv, w, h) {
    cv.width = w; cv.height = h;
    var g = cv.getContext('2d');
    var top = css('--sky1'), bot = css('--sky2');
    var petal = css('--pink'), hi = css('--hi'), sun = css('--sun');

    ditherV(g, 0, 0, w, h, top, bot, function (r) { return Math.pow(r, .85); });

    var rn = rng(52200);
    g.globalAlpha = .30;
    g.fillStyle = sun;
    for (var b = 0; b < 40; b++) {
      var bx = (rn() * w) | 0, by = (rn() * h * .5) | 0, br = 2 + ((rn() * 5) | 0);
      g.fillRect(bx, by, br, br);
    }
    g.globalAlpha = 1;

    var rn2 = rng(777);
    for (var i = 0; i < 34; i++) {
      var x = (rn2() * w) | 0, y = (rn2() * h) | 0;
      var big = rn2() < .35;
      g.fillStyle = rn2() < .25 ? hi : petal;
      g.fillRect(x, y, 2, 2);
      if (big) {
        g.fillRect(x + 2, y - 1, 1, 1);
        g.fillRect(x - 1, y + 2, 1, 1);
      }
    }

    g.fillStyle = css('--grass');
    var rn3 = rng(31);
    for (var gx = 0; gx < w; gx += 2) {
      if (rn3() < .55) g.fillRect(gx, h - 1 - ((rn3() * 4) | 0), 1, 4);
    }
  }

  global.PixelScene = PixelScene;
  global.drawThumb = drawThumb;
  global.drawSakura = drawSakura;
})(window);

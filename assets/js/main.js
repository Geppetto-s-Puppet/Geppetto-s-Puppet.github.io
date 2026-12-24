/* ============================================================
   main.js — 全部の配線
   ============================================================ */
(function () {
  'use strict';

  var $ = function (s, r) { return (r || document).querySelector(s); };
  var $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };
  var reduced = TW.reduced;

  /* 年齢はここだけで決める（誕生日は 2004年7月17日） */
  var BIRTH = { y: 2004, m: 7, d: 17 };
  function age() {
    var t = new Date(), a = t.getFullYear() - BIRTH.y;
    var mo = (t.getMonth() + 1) - BIRTH.m;
    if (mo < 0 || (mo === 0 && t.getDate() < BIRTH.d)) a--;
    return a;
  }
  $$('[data-age]').forEach(function (el) { el.textContent = age(); });

  /* 「〇年」は始めた年からの引き算（サーバー運営は 2011年から） */
  $$('[data-since]').forEach(function (el) {
    el.textContent = new Date().getFullYear() - parseInt(el.dataset.since, 10);
  });

  /* 公開リポジトリ数は GitHub から。取れなければ HTML の値のまま */
  (function repoCount() {
    var el = $('#repoCount');
    if (!el) return;
    var KEY = 'gp-repos', cached = sessionStorage.getItem(KEY);
    if (cached) el.textContent = cached;
    fetch('https://api.github.com/users/Geppetto-s-Puppet')
      .then(function (r) { return r.ok ? r.json() : null; })
      .then(function (d) {
        if (!d || typeof d.public_repos !== 'number') return;
        el.textContent = d.public_repos;
        sessionStorage.setItem(KEY, d.public_repos);
      })
      .catch(function () {});
  })();

  /* 流れる文字：1本が画面幅より短いと途中で切れて見えるので、
     幅を超えるまで繰り返してから2本並べる（-50%動かすと繋がる） */
  (function ticker() {
    var box = $('#tickerIn');
    if (!box) return;
    function build() {
      var unit = $('.ticker__unit', box);
      if (!unit) return;
      var txt = unit.dataset.txt || (unit.dataset.txt = unit.textContent);
      unit.textContent = txt;
      var guard = 0;
      while (unit.offsetWidth < innerWidth && guard++ < 20) unit.textContent += txt;
      var twin = unit.cloneNode(true);
      box.innerHTML = '';
      box.appendChild(unit);
      box.appendChild(twin);
    }
    build();
    var t = 0;
    addEventListener('resize', function () {
      clearTimeout(t);
      t = setTimeout(function () {
        var u = $('.ticker__unit', box);
        if (u && u.offsetWidth < innerWidth) build();
      }, 200);
    });
  })();

  /* ══════════ 1. ローディング ══════════ */
  (function boot() {
    var el = $('#boot'), bar = $('#bootBar'), dots = $('#bootDots');
    var n = 0;
    setInterval(function () { n = (n + 1) % 4; dots.textContent = '....'.slice(0, n); }, 320);

    var done = false;
    function finish() {
      if (done) return; done = true;
      if (grow) grow.cancel();
      /* 幅は % のまま動かす（px で読んで % で書くと一瞬はみ出す） */
      TW.tween({
        from: parseFloat(bar.style.width) || 0, to: 100, dur: 260, ease: 'outQuad',
        onUpdate: function (v) { bar.style.width = v + '%'; }
      });
      setTimeout(function () { el.classList.add('is-done'); document.body.classList.add('is-ready'); }, 320);
    }
    var grow = TW.tween({
      from: 0, to: 88, dur: 900, ease: 'outCubic',
      onUpdate: function (v) { bar.style.width = v + '%'; }
    });
    var waits = [new Promise(function (r) { setTimeout(r, reduced ? 200 : 1000); })];
    if (document.fonts && document.fonts.ready) waits.push(document.fonts.ready);
    Promise.all(waits).then(finish);
    setTimeout(finish, 3500);
    el.addEventListener('click', finish);
  })();

  /* ══════════ 2. 花びら ══════════ */
  (function petals() {
    if (reduced) return;
    var box = $('#petals');
    for (var i = 0; i < 22; i++) {
      var p = document.createElement('span');
      p.className = 'petal' + (i % 3 === 0 ? ' petal--w' : '');
      p.style.left = (Math.random() * 100) + '%';
      p.style.animationDuration = (9 + Math.random() * 12) + 's,' + (2 + Math.random() * 3) + 's';
      p.style.animationDelay = (-Math.random() * 20) + 's,' + (-Math.random() * 4) + 's';
      p.style.opacity = (.3 + Math.random() * .4).toFixed(2);
      var sc = Math.random() < .3 ? .5 : 1;
      p.style.width = p.style.height = (6 * sc) + 'px';
      box.appendChild(p);
    }
  })();

  /* ══════════ 3. 背景のドット絵 ══════════ */
  var scene = new PixelScene($('#scene'), $('#sceneWrap'));

  /* ══════════ 4. 作品サムネ・ポラロイドの背景 ══════════ */
  $$('.thumb').forEach(function (cv) {
    var w = 140, h = 84;                                  /* 5:3 */
    if (cv.classList.contains('thumb--stamp')) { w = 48; h = 60; }
    else if (cv.classList.contains('thumb--slide')) { w = 220; h = 132; }
    drawThumb(cv, parseInt(cv.dataset.seed, 10) || 1, w, h, cv.dataset.art);
  });

  /* 青海波：テーマの色でちいさなタイルを描いて、CSS 変数に渡す */
  function paintPatterns() {
    var cs = getComputedStyle(document.documentElement);
    function v(n) { return cs.getPropertyValue(n).trim(); }
    function mix(a, b, t) {
      function h(c) { c = c.replace('#', ''); return [0, 2, 4].map(function (i) { return parseInt(c.substr(i, 2), 16); }); }
      var x = h(a), y = h(b);
      return 'rgb(' + x.map(function (n, i) { return Math.round(n + (y[i] - n) * t); }).join(',') + ')';
    }
    function tile(bg, line) {
      var c = document.createElement('canvas'); c.width = 16; c.height = 8;
      var g = c.getContext('2d');
      function scale(cx, cy) {
        g.fillStyle = bg;
        for (var y = -8; y <= 8; y++) {
          var w = Math.floor(Math.sqrt(64 - y * y));
          g.fillRect(cx - w, cy + y, w * 2 + 1, 1);
        }
        g.fillStyle = line;
        [8, 5, 2].forEach(function (r) {
          for (var a = 0; a < 360; a += 3) {
            g.fillRect(cx + Math.round(Math.cos(a * Math.PI / 180) * r), cy + Math.round(Math.sin(a * Math.PI / 180) * r), 1, 1);
          }
        });
      }
      [-4, 0, 4, 8, 12].forEach(function (y, i) {
        (i % 2 ? [0, 16] : [-8, 8, 24]).forEach(function (x) { scale(x, y); });
      });
      return 'url(' + c.toDataURL() + ')';
    }
    /* 地の帯：色の段のあいだだけディザでつなぐ。縦に 800px でひとめぐり */
    function bands(cols) {
      var c = document.createElement('canvas'); c.width = 4; c.height = 200;
      var g = c.getContext('2d'), B = [[0, 8, 2, 10], [12, 4, 14, 6], [3, 11, 1, 9], [15, 7, 13, 5]], n = cols.length;
      for (var y = 0; y < 200; y++) for (var x = 0; x < 4; x++) {
        var f = y / 200 * n, i = Math.floor(f), fr = (f - i - .3) / .4;
        g.fillStyle = cols[(fr > (B[y & 3][x & 3] + .5) / 16 ? i + 1 : i) % n];
        g.fillRect(x, y, 1, 1);
      }
      return 'url(' + c.toDataURL() + ')';
    }
    var root = document.documentElement.style;
    root.setProperty('--seigaiha', tile(v('--ink'), mix(v('--ink'), v('--paper'), .16)));
    root.setProperty('--bands', bands(['#f8d5ba', '#f3c8b0', '#eebca9', '#f3c8b0']));
    root.setProperty('--seigaiha-l', tile(v('--paper-2'), mix(v('--paper-2'), v('--ink'), .09)));
  }
  paintPatterns();

  function paintPolaroid() {
    var cv = $('#polaBg');
    if (cv && window.drawSakura) drawSakura(cv, 150, 200);
  }
  paintPolaroid();

  /* ══════════ 5. 出現アニメーション ══════════ */
  (function reveal() {
    var items = $$('[data-rv]');
    if (!('IntersectionObserver' in window)) {
      items.forEach(function (el) { el.classList.add('is-in'); });
      fillStats(document);
      return;
    }
    var io = new IntersectionObserver(function (es) {
      es.forEach(function (e) {
        if (!e.isIntersecting) return;
        var el = e.target;
        el.style.setProperty('--rvd', (el.dataset.rvD || 0) + 'ms');
        el.classList.add('is-in');
        fillStats(el);
        io.unobserve(el);
      });
    }, { threshold: .12, rootMargin: '0px 0px -8% 0px' });
    items.forEach(function (el) { io.observe(el); });
  })();

  function fillStats(root) {
    $$('.bar i', root).forEach(function (b, i) {
      TW.varTo(b, 'width', +b.dataset.val, { unit: '%', dur: 1100, ease: 'outExpo', delay: 120 + i * 90 });
    });
    $$('[data-count]', root).forEach(function (c, i) {
      TW.count(c, +c.dataset.count, { dur: 1200, delay: 120 + i * 90 });
    });
  }

  /* ══════════ 6. ボタンの tween ══════════ */
  function bind(el, states) {
    function go(s) {
      var o = states[s];
      for (var k in o) TW.varTo(el, k, o[k].v, { unit: o[k].u, dur: o[k].d, ease: o[k].e });
    }
    el.addEventListener('pointerenter', function () { go('in'); });
    el.addEventListener('pointerleave', function () { go('out'); });
    el.addEventListener('pointerdown', function () { go('down'); });
    el.addEventListener('pointerup', function () { go('in'); });
    el.addEventListener('focus', function () { go('in'); });
    el.addEventListener('blur', function () { go('out'); });
  }
  var V = function (v, u, d, e) { return { v: v, u: u == null ? 'px' : u, d: d || 300, e: e || 'outBack' }; };

  $$('[data-tw="press"]').forEach(function (el) {
    bind(el, {
      in: { '--ty': V(-4, 'px', 260), '--sd': V(12, 'px', 260) },
      out: { '--ty': V(0, 'px', 320), '--sd': V(8, 'px', 320) },
      down: { '--ty': V(4, 'px', 90, 'outQuad'), '--sd': V(4, 'px', 90, 'outQuad') }
    });
  });
  $$('[data-tw="lift"]').forEach(function (el) {
    bind(el, {
      in: { '--ty': V(-8, 'px', 420), '--sd': V(16, 'px', 420) },
      out: { '--ty': V(0, 'px', 460), '--sd': V(8, 'px', 460) },
      down: { '--ty': V(-2, 'px', 120, 'outQuad'), '--sd': V(10, 'px', 120, 'outQuad') }
    });
  });
  $$('.facts__cta a, .repos-link').forEach(function (el) {
    bind(el, {
      in: { '--ty': V(-4, 'px', 280, 'outBack') },
      out: { '--ty': V(0, 'px', 300, 'outBack') },
      down: { '--ty': V(2, 'px', 90, 'outQuad') }
    });
  });
  $$('.slot').forEach(function (el) {
    bind(el, {
      in: { '--ty': V(-6, 'px', 280, 'outBack') },
      out: { '--ty': V(0, 'px', 320, 'outBack') },
      down: { '--ty': V(2, 'px', 90, 'outQuad') }
    });
  });

  /* ══════════ 7. ヘッダーとナビ ══════════ */
  (function nav() {
    var hud = $('#hudTop'), navEl = $('#nav'), btn = $('#menuBtn');
    var last = 0;

    addEventListener('scroll', function () {
      var y = scrollY;
      hud.classList.toggle('is-solid', y > 40);
      if (!navEl.classList.contains('is-open')) {
        hud.classList.toggle('is-hide', y > last && y > 280);
      }
      last = y;
    }, { passive: true });

    btn.addEventListener('click', function () {
      var open = navEl.classList.toggle('is-open');
      btn.setAttribute('aria-expanded', open ? 'true' : 'false');
      document.body.style.overflow = open ? 'hidden' : '';
    });
    $$('.nav__a').forEach(function (a) {
      a.addEventListener('click', function () {
        navEl.classList.remove('is-open');
        btn.setAttribute('aria-expanded', 'false');
        document.body.style.overflow = '';
      });
    });

    var links = $$('.nav__a');
    var secs = links.map(function (a) { return $(a.getAttribute('href')); });
    var io = new IntersectionObserver(function (es) {
      es.forEach(function (e) {
        if (!e.isIntersecting) return;
        var i = secs.indexOf(e.target);
        links.forEach(function (a, j) { a.classList.toggle('is-on', i === j); });
      });
    }, { threshold: .01, rootMargin: '-45% 0px -50% 0px' });
    secs.forEach(function (s) { if (s) io.observe(s); });
  })();

  /* ══════════ 8. ロゴ ══════════
     名前をドットで描き、段ごとに夕焼けの色をのせる。 */
  (function logo() {
    var cv = $('#heroLogo'), h1 = $('#heroTitle');
    if (!cv || !document.fonts) return;
    var FONT = 'bold 48px PixelMplus12', L1 = 'TAKERU', L2 = 'ALEXANDRU', INDENT = 12, GAP = 13;
    var RAMP1 = ['#40203f', '#40203f', '#40203f', '#40203f', '#5e2b52', '#5e2b52', '#5e2b52', '#8a4478', '#8a4478', '#8a4478', '#b3558a', '#b3558a'];
    var RAMP2 = ['#6d2a9a', '#6d2a9a', '#6d2a9a', '#8a34b8', '#8a34b8', '#8a34b8', '#b040b0', '#b040b0', '#d0508f', '#d0508f', '#f4718c', '#f4718c'];
    var mask = null, W = 0, H = 0, g = cv.getContext('2d');

    /* 1文字を 4倍で描いて、マスの真ん中だけ拾う（12px で直接描くと輪郭がにじむ）。
       返すのは、インクのある列だけに詰めた字形 */
    function glyph(ch) {
      var K = 4, t = document.createElement('canvas'), tg = t.getContext('2d');
      t.width = 16 * K; t.height = 12 * K;
      tg.font = FONT; tg.textBaseline = 'top'; tg.fillStyle = '#000';
      tg.fillText(ch, 2 * K, 0);
      var d = tg.getImageData(0, 0, t.width, t.height).data, cols = [], x, y;
      for (x = 0; x < 16; x++) {
        var col = [], any = false;
        for (y = 0; y < 12; y++) { var on = d[((y * K + 2) * t.width + x * K + 2) * 4 + 3] > 127; col.push(on); any = any || on; }
        if (any) cols.push(col); else if (cols.length) break;
      }
      return cols;
    }
    function build() {
      /* 字と字のあいだは、どこも 2ドット。字の中のすきまは 1ドットなので、
         それより広くしないと、どこが字の切れ目か分からなくなる */
      var lines = [[L1, 0, 0], [L2, INDENT, GAP]], placed = [], n = 0, i, x, y;
      W = 0; H = GAP + 12;
      lines.forEach(function (ln) {
        var pen = ln[1];
        ln[0].split('').forEach(function (ch) {
          var gl = glyph(ch);
          placed.push([gl, pen, ln[2]]);
          pen += gl.length + 2;
        });
        W = Math.max(W, pen - 2);
      });
      mask = new Uint8Array(W * H);
      placed.forEach(function (pl) {
        for (x = 0; x < pl[0].length; x++) for (y = 0; y < 12; y++) {
          if (pl[0][x][y]) { mask[(pl[2] + y) * W + pl[1] + x] = 1; n++; }
        }
      });
      if (n < 80) { mask = null; return; }               /* 字が出ていない（フォント未着） */
      var S = innerWidth < 640 ? 3 : 5;
      cv.width = W; cv.height = H;
      cv.style.width = (cv.width * S) + 'px'; cv.style.height = (cv.height * S) + 'px';
      h1.classList.add('is-drawn');
    }
    function draw() {
      g.clearRect(0, 0, cv.width, cv.height);
      for (var y = 0; y < H; y++) {
        var second = y >= GAP;
        g.fillStyle = (second ? RAMP2 : RAMP1)[Math.min(11, second ? y - GAP : y)];
        for (var x = 0; x < W; x++) if (mask[y * W + x]) g.fillRect(x, y, 1, 1);
      }
    }
    function paint() { build(); if (mask) draw(); }
    document.fonts.load(FONT, L1 + L2).then(function () {
      paint();
      addEventListener('resize', paint);
    });
  })();

  /* ══════════ 10. BGM（Snowdrop / Kyatto） ══════════ */
  (function bgm() {
    var a = $('#bgm'), box = $('#player'), btn = $('#playBtn'), vol = $('#vol');
    if (!a) return;
    function applyVol() { a.volume = Math.pow(vol.value / 100, 1.6) * .85; }
    applyVol();

    btn.addEventListener('click', function () {
      if (a.paused) {
        a.play().then(function () {
          box.classList.add('is-play');
          btn.textContent = '■';
        }).catch(function () {
          /* 自動再生がブロックされた場合はそのまま */
        });
      } else {
        a.pause();
        box.classList.remove('is-play');
        btn.textContent = '▶';
      }
    });
    vol.addEventListener('input', applyVol);
    a.addEventListener('ended', function () { box.classList.remove('is-play'); btn.textContent = '▶'; });
  })();

  /* ══════════ 11. もちもの ══════════ */
  (function inventory() {
    var slots = $$('.slot'), name = $('#invName'), text = $('#invText'), lv = $('#invLv');
    var picked = null;
    /* スロットのアイコン。12×12。a=主色 p=桃 k=線 h=紙 s=黄 */
    var ICO = [
      '....kkkk......k.kaak.k...kakkaakkak...kaaaaaak..kkkaahhaakkkkaaah..haaakkaaah..haaakkkkaahhaakkk..kaaaaaak...kakkaakkak...k.kaak.k......kkkk....',
      '.................kk.........khhk........khak.......khaak.......khaaak.ss..khaaaakss.hhkhaaaakpp...khaaaaakpp.khaaaaaak...kkkkkkkkk..............',
      '................kkkk......kksssk..s..kssskk......kssk.......ksssk.....s.ksssk.......kssssk.......ksssskkkk...ksssssssk....kkssskk.......kkk.....',
      '................k..k........k..k.kk...kkakkakk...kk.k..k........k..k........k..k.kk...kkakkakk...kk.k..k........k..k........k..k................',
      '...p...p......p...p........p...p.................kkkkkkkkk...khhhhhhhk...kaaaaaaak...kaassaaak...kaassaaak....kaaaaak.....kaaaaak......kkkkk....',
      '..............kkkk.......kaaaak......kakaak......kaaaakkkk....kkaaaaaak.....kkkkaak..kkkk..kaak.ksssskkkssk.ksssssssssk..kkkkkkkkk.p............',
      '.............kkkkkkkkkk..kaaaaaaaak..kahhhhhhak..kaaahhaaak..kaaahhaaak..kaaahhaaak..kaaahhaaak...kaaaaaak.....kaaaak.......kkkk................',
      '.............k........k..kk......kk..kakkkkkkak.kaaaaaaaaaakkahhaaaahhakkahkaaaakhakkaaaakkaaaakkaaaaaaaaaak.kakhkhkhak...kkkkkkkk..............',
      '..k.k.k.k....kkkkkkkkk..kkaaaaaaakk..kasssssak..kkaskkksakk..kasksksak..kkaskkksakk..kasssssak..kkaaaaaaakk..kkkkkkkkk....k.k.k.k...............',
      '.............kk......kk..kak....kak...kak..kak.....kakkak.......kppk........kppk.......kakkak.....kak..kak...kak....kak..kk......kk.............',
      '................kk.kk.......kakak.....kkkkkkk..k..kakakak.kkkkkkkkkkkkakkaaaaaaaaaakkaaaaaahaak..kaaaaaaak....kkkkkkk....h..h..h................',
      '..............kk....kk...kppk..kaak..kppk..kaak...kk....kk....k.....k.....k....k......k..kk.......kkk.........kk.........kssk.........kk........',
      '......................p..kkkkkkk.ppp.kaaaaak..p..kahhaakk.k..kahhaakakk..kaaaaakaak..kaaaaakakk..kaaaaakk.k..kkkkkkk......k...k......kk...kk....',
      '................kkkk......kk....kk...k..k..k..k..k...kk...k.k...kppk...kk...kppk...k.k...kk...k..k..k..k..k...kk....kk......kkkk................',
      '.............kkkkkkkkkk.khhhhhhhhhhkkhhhaaahhhhkkhhahhhahhhkkhhaaaaahhhkkhhahhhahhhkkhhahhhahhhkkhhhhhhhhhhk.kkkkhhkkkk.....khk.........kk......',
      '.....k..........kpk.........kppk.......kpppk.k....kppsppkpk...kpssspppk..kppssssppk..kpsshhsspk..kpsshhsspk...kpsssspk.....kkppkk........kk.....',
      '.................kk........kkhhkk....kkhhhhhhkk.khhhhhhhhhhkkkkhhhhhhkkkkaakkhhkkppkkaaaakkppppkkaaaakkppppk.kkaakkppkk....kkkkkk........kk.....'
    ];
    $$('.slot').forEach(function (s, i) {
      var m = ICO[i];
      if (!m || m.length !== 144) return;
      var out = '';
      for (var j = 0; j < 144; j++) {
        if (m[j] !== '.') out += '<rect class="' + m[j] + '" x="' + (j % 12) + '" y="' + ((j / 12) | 0) + '" width="1" height="1"/>';
      }
      var svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
      svg.setAttribute('class', 'slot__ico');
      svg.setAttribute('viewBox', '0 0 12 12');
      svg.setAttribute('shape-rendering', 'crispEdges');
      svg.setAttribute('aria-hidden', 'true');
      svg.innerHTML = out;
      s.insertBefore(svg, s.firstChild);
      s.classList.add('slot--ico');
    });

    function show(s) {
      picked = s;
      slots.forEach(function (o) { o.classList.toggle('is-on', o === s); });
      name.textContent = s.dataset.n;
      text.textContent = s.dataset.d;
      lv.textContent = 'RANK ' + s.dataset.lv + '  ' + '★'.repeat({ A: 3, B: 2, C: 1 }[s.dataset.lv] || 1);
    }
    slots.forEach(function (s) {
      s.addEventListener('pointerenter', function () { show(s); });
      s.addEventListener('focus', function () { show(s); });
      s.addEventListener('click', function () { show(s); });
    });
    document.addEventListener('langchange', function () { if (picked) show(picked); });
  })();

  /* ══════════ 12. 会話ウィンドウ ══════════ */
  (function talk() {
    var el = $('#talkTxt'), cur = $('#talkNext');
    if (!el) return;
    var lines = [], li = 0, ci = 0, typing = false, timer = 0, started = false;

    function load() {
      var en = document.documentElement.lang === 'en' && el.dataset.linesEn;
      lines = (en ? el.dataset.linesEn : el.dataset.lines).split('|');
      li = 0; ci = 0;
    }
    load();

    function type() {
      typing = true; cur.style.visibility = 'hidden';
      clearInterval(timer);
      timer = setInterval(function () {
        ci++;
        el.textContent = lines[li].slice(0, ci);
        if (ci >= lines[li].length) {
          clearInterval(timer); typing = false; cur.style.visibility = 'visible';
        }
      }, reduced ? 0 : 34);
    }
    function nextLine() {
      if (typing) {
        clearInterval(timer); el.textContent = lines[li]; ci = lines[li].length;
        typing = false; cur.style.visibility = 'visible'; return;
      }
      li = (li + 1) % lines.length; ci = 0; el.textContent = ''; type();
    }
    el.parentNode.addEventListener('click', nextLine);
    document.addEventListener('langchange', function () { load(); el.textContent = ''; if (started) type(); });

    var io = new IntersectionObserver(function (es) {
      if (es[0].isIntersecting) { started = true; type(); io.disconnect(); }
    }, { threshold: .4 });
    io.observe(el);
  })();

  /* ══════════ 13. 代表作カルーセル ══════════ */
  (function pick() {
    var root = $('#pick');
    if (!root) return;
    var view = $('#pickView'), track = $('#pickTrack'), dots = $('#pDots'), now = $('#pNow');
    var slides = $$('.slide', track), n = slides.length;
    var i = 0, timer = 0, dragging = false, startX = 0, base = 0;

    slides.forEach(function (s, k) {
      var b = document.createElement('button');
      b.type = 'button';
      b.setAttribute('role', 'tab');
      b.setAttribute('aria-label', (k + 1) + ' / ' + n);
      b.addEventListener('click', function () { halt(); go(k); });
      dots.appendChild(b);
    });
    var dotEls = $$('button', dots);

    function paint() {
      dotEls.forEach(function (d, k) {
        d.classList.toggle('is-on', k === i);
        d.setAttribute('aria-selected', k === i ? 'true' : 'false');
      });
      now.textContent = ('0' + (i + 1)).slice(-2);
    }
    function go(k, instant) {
      i = ((k % n) + n) % n;
      if (instant) TW.setVar(track, '--sx', -i * 100, '%');
      else TW.varTo(track, '--sx', -i * 100, { unit: '%', dur: 620, ease: 'outExpo' });
      paint();
    }

    function halt() { clearInterval(timer); timer = 0; }
    if (!reduced) timer = setInterval(function () { go(i + 1); }, 7000);

    $('#pPrev').addEventListener('click', function () { halt(); go(i - 1); });
    $('#pNext').addEventListener('click', function () { halt(); go(i + 1); });

    view.addEventListener('pointerdown', function (e) {
      if (e.target.closest('a,button')) return;
      dragging = true; startX = e.clientX; base = -i * 100;
      halt();
      view.classList.add('is-drag');
      try { view.setPointerCapture(e.pointerId); } catch (err) {}
    });
    view.addEventListener('pointermove', function (e) {
      if (!dragging) return;
      TW.setVar(track, '--sx', base + (e.clientX - startX) / view.clientWidth * 100, '%');
    });
    function release(e) {
      if (!dragging) return;
      dragging = false;
      view.classList.remove('is-drag');
      var d = e.clientX - startX;
      if (Math.abs(d) > view.clientWidth * .12) go(i + (d < 0 ? 1 : -1));
      else go(i);
    }
    view.addEventListener('pointerup', release);
    view.addEventListener('pointercancel', release);

    addEventListener('keydown', function (e) {
      if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
      var r = root.getBoundingClientRect();
      if (r.bottom < 120 || r.top > innerHeight - 120) return;
      halt();
      go(i + (e.key === 'ArrowRight' ? 1 : -1));
    });

    track.addEventListener('focusin', function (e) {
      var s = e.target.closest('.slide'), k = slides.indexOf(s);
      if (k >= 0 && k !== i) { halt(); go(k); }
      view.scrollLeft = 0;
    });

    /* サムネを押すと、同じ札の大きい画像が入れ替わる。
       ・押したら自動送りを止める（見ている途中で札が流れていかないように）
       ・押した瞬間に、サムネの絵を上からかぶせる。もう描いてある絵を canvas に写すので、
         待ち時間なしで前の GIF が隠れる（前の GIF が一瞬でも流れ続けることがない）
       ・新しい画像を裏で読み込み、差し替えが終わってから、かぶせた絵を外す
       ・連打しても、最後に押した1枚だけが出る */
    $$('.slide__shots').forEach(function (shots) {
      var main = shots.parentNode.querySelector('img');
      if (!main) return;
      var cover = document.createElement('canvas');
      cover.className = 'slide__cover';
      cover.width = 640; cover.height = 360;
      cover.setAttribute('aria-hidden', 'true');
      main.parentNode.insertBefore(cover, main.nextSibling);
      var cx = cover.getContext('2d');
      var cur = main.getAttribute('src'), token = 0;
      var mark = function () {
        $$('button', shots).forEach(function (o) {
          o.classList.toggle('is-on', o.dataset.src === cur);
        });
      };
      mark();
      $$('button', shots).forEach(function (b) {
        b.addEventListener('click', function () {
          halt();
          var src = b.dataset.src, my = ++token;
          if (src === cur) return;
          cur = src; mark();
          try { cx.drawImage(b.querySelector('img'), 0, 0, cover.width, cover.height); } catch (err) {}
          cover.style.height = main.clientHeight + 'px';
          cover.style.display = 'block';
          var im = new Image();
          im.onload = im.onerror = function () {
            if (my !== token) return;
            main.onload = main.onerror = function () {
              if (my === token) cover.style.display = 'none';
            };
            main.src = src;
          };
          im.src = src;
        });
      });
    });

    go(0, true);
  })();

  /* ══════════ 14. 日本語 / English ══════════ */
  (function lang() {
    var btn = $('#langBtn');
    if (!btn) return;
    var nodes = $$('[data-en]');
    nodes.forEach(function (el) { el.dataset.ja = el.innerHTML; });

    var slots = $$('.slot');
    slots.forEach(function (s) { s.dataset.nJa = s.dataset.n; s.dataset.dJa = s.dataset.d; });

    function esc(s) { return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;'); }

    function set(l) {
      document.documentElement.lang = l;
      document.body.dataset.lang = l;
      nodes.forEach(function (el) {
        el.innerHTML = l === 'en' ? esc(el.dataset.en).replace(/\|/g, '<br>') : el.dataset.ja;
      });
      slots.forEach(function (s) {
        s.dataset.n = (l === 'en' && s.dataset.nEn) ? s.dataset.nEn : s.dataset.nJa;
        s.dataset.d = (l === 'en' && s.dataset.dEn) ? s.dataset.dEn : s.dataset.dJa;
      });
      btn.setAttribute('aria-label', l === 'en' ? '日本語に切り替え' : 'Switch to English');
      localStorage.setItem('gp-lang', l);
      document.dispatchEvent(new CustomEvent('langchange', { detail: l }));
    }

    document.body.dataset.lang = 'ja';
    btn.addEventListener('click', function () {
      set(document.documentElement.lang === 'en' ? 'ja' : 'en');
    });
    if (localStorage.getItem('gp-lang') === 'en') set('en');
  })();

  /* ══════════ 15. メールアドレスのコピー ══════════ */
  (function copyMail() {
    var btn = $('#copyMail');
    if (!btn) return;
    var label = $('span', btn);
    btn.addEventListener('click', function () {
      var txt = btn.dataset.copy;
      var done = function () {
        var was = label.textContent;
        btn.classList.add('is-done');
        label.textContent = document.documentElement.lang === 'en' ? 'COPIED' : 'コピーしました';
        setTimeout(function () { btn.classList.remove('is-done'); label.textContent = was; }, 1600);
      };
      if (navigator.clipboard) navigator.clipboard.writeText(txt).then(done, function () {});
      else {
        var ta = document.createElement('textarea');
        ta.value = txt; document.body.appendChild(ta); ta.select();
        try { document.execCommand('copy'); done(); } catch (e) {}
        document.body.removeChild(ta);
      }
    });
  })();

  /* ══════════ 16. TOP へ ══════════ */
  $('#toTop').addEventListener('click', function () {
    scrollTo({ top: 0, behavior: reduced ? 'auto' : 'smooth' });
  });

})();

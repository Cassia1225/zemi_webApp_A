/*
 * 1打ごとの判定・計時・表示だけを受け持つ。
 * 出題文は play.js の PLAY から受け取り、結果は PLAY.onFinish に渡す。
 */
(function () {
  'use strict';

  // ---- ローマ字の対応表(先頭がお手本に出るつづり) ----
  var T = {};
  function add(kana, romaji) {
    kana.split(' ').forEach(function (k, i) { T[k] = romaji.split(' ')[i].split('/'); });
  }
  add('あ い う え お', 'a i/yi u/wu/whu e o');
  add('か き く け こ', 'ka/ca ki ku/cu/qu ke ko/co');
  add('さ し す せ そ', 'sa shi/si/ci su se/ce so');
  add('た ち つ て と', 'ta chi/ti tsu/tu te to');
  add('な に ぬ ね の', 'na ni nu ne no');
  add('は ひ ふ へ ほ', 'ha hi fu/hu he ho');
  add('ま み む め も', 'ma mi mu me mo');
  add('や ゆ よ わ を', 'ya yu yo wa wo');
  add('ら り る れ ろ', 'ra ri ru re ro');
  add('が ぎ ぐ げ ご', 'ga gi gu ge go');
  add('ざ じ ず ぜ ぞ', 'za ji/zi zu ze zo');
  add('だ ぢ づ で ど', 'da di du de do');
  add('ば び ぶ べ ぼ', 'ba bi bu be bo');
  add('ぱ ぴ ぷ ぺ ぽ', 'pa pi pu pe po');
  add('ぁ ぃ ぅ ぇ ぉ', 'xa/la xi/li/xyi/lyi xu/lu xe/le/xye/lye xo/lo');
  add('ゃ ゅ ょ っ ゎ', 'xya/lya xyu/lyu xyo/lyo xtu/ltu/xtsu/ltsu xwa/lwa');
  add('ー 、 。', '- , .');
  add('ゔ ふぁ ふぃ ふぇ ふぉ', 'vu fa fi fe fo');
  add('てぃ でぃ うぃ うぇ うぉ', 'thi dhi wi we who');
  [['き', 'ky'], ['ぎ', 'gy'], ['し', 'sh/sy'], ['じ', 'j/zy/jy'], ['ち', 'ch/ty/cy'], ['ぢ', 'dy'],
   ['に', 'ny'], ['ひ', 'hy'], ['び', 'by'], ['ぴ', 'py'], ['み', 'my'], ['り', 'ry']].forEach(function (p) {
    [['ゃ', 'a'], ['ゅ', 'u'], ['ょ', 'o'], ['ぇ', 'e']].forEach(function (v) {
      T[p[0] + v[0]] = p[1].split('/').map(function (c) { return c + v[1]; });
    });
  });

  function toHiragana(s) {
    return s.replace(/[ァ-ヴ]/g, function (c) { return String.fromCharCode(c.charCodeAt(0) - 0x60); });
  }

  // 位置 i から打てるつづりの一覧 [つづり, 進むかな数]
  function options(kana, i) {
    var out = [], one = kana[i], two = kana.substr(i, 2);
    if (one === undefined) return out;
    if (one === 'ん') {
      if (i + 1 < kana.length && !/[あいうえおなにぬねのやゆよん]/.test(kana[i + 1])) out.push(['n', 1]);
      out.push(['nn', 1], ['xn', 1]);
      return out;
    }
    if (one === 'っ') {
      options(kana, i + 1).forEach(function (o) {
        if (/^[^aiueon,.\-]/.test(o[0])) out.push([(/^ch/.test(o[0]) ? 't' : o[0][0]) + o[0], o[1] + 1]);
        if (/^ch/.test(o[0])) out.push(['c' + o[0], o[1] + 1]);
      });
    }
    if (two.length === 2 && T[two]) {
      T[two].forEach(function (r) { out.push([r, 2]); });
    }
    (T[one] || []).forEach(function (r) { out.push([r, 1]); });
    return out;
  }

  // 「ん」のように複数の解釈が残る場合があるので、ありうる状態をすべて持つ
  function step(kana, states, key) {
    var next = [], seen = {};
    states.forEach(function (s) {
      options(kana, s.pos).forEach(function (o) {
        var typed = s.buf + key;
        if (o[0].indexOf(typed) !== 0) return;
        var n = o[0] === typed ? { pos: s.pos + o[1], buf: '' } : { pos: s.pos, buf: typed };
        var id = n.pos + ':' + n.buf;
        if (!seen[id]) { seen[id] = 1; next.push(n); }
      });
    });
    return next;
  }

  function lead(states) {
    return states.reduce(function (a, b) { return b.pos > a.pos ? b : a; });
  }

  // これから打つお手本のつづり
  function guide(kana, state) {
    var out = '', i = state.pos, buf = state.buf;
    while (i < kana.length) {
      var o = options(kana, i).filter(function (x) { return x[0].indexOf(buf) === 0; })[0];
      if (!o) break;
      out += o[0].slice(buf.length);
      i += o[1];
      buf = '';
    }
    return out;
  }

  // ---- 出題文 ----
  var $ = function (id) { return document.getElementById(id); };
  var lines = PLAY.lines.map(function (units) {
    var kana = '';
    units = units.map(function (u) {
      var start = kana.length;
      kana += toHiragana(u.k);
      return { t: u.t, k: u.k, r: u.r, start: start, end: kana.length };
    });
    return { units: units, kana: kana, text: units.map(function (u) { return u.t; }).join('') };
  });
  var totalKana = lines.reduce(function (n, l) { return n + l.kana.length; }, 0);

  // ---- ゲームの進行 ----
  var g = null, timer = 0;

  function show(state) {
    document.body.dataset.state = state;
    $('ready').hidden = state !== 'ready';
    $('desk').hidden = state !== 'typing';
    $('result').hidden = state !== 'done';
    $('ranking').hidden = state === 'typing';
  }

  function start() {
    clearInterval(timer);
    g = { line: 0, done: 0, states: [{ pos: 0, buf: '' }], typed: '', keys: 0, miss: 0, t0: 0 };
    $('ime').hidden = true;
    PLAY.onStart();
    show('typing');
    window.scrollTo(0, 0);
    drawLine();
    stats();
  }

  function el(tag, cls, text) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text !== undefined) e.textContent = text;
    return e;
  }

  function drawLine() {
    var sheet = $('sheet');
    sheet.textContent = '';
    lines[g.line].units.forEach(function (u) {
      var box = el('span', 'unit'), rt = el('span', 'rt'), cells = el('span', 'cells');
      if (u.r) u.k.split('').forEach(function (c) { rt.appendChild(el('i', '', c)); });
      u.t.split('').forEach(function (c) { cells.appendChild(el('b', '', c)); });
      box.appendChild(rt);
      box.appendChild(cells);
      sheet.appendChild(box);
      u.el = box;
    });
    var after = lines[g.line + 1];
    $('nextline').textContent = after ? '次の文　' + after.text : 'これが最後の文です';
    $('s-line').textContent = g.line + 1;
    draw();
  }

  function draw() {
    var line = lines[g.line], s = lead(g.states), rest = guide(line.kana, s);
    line.units.forEach(function (u) {
      u.el.className = 'unit' + (s.pos >= u.end ? ' done' : s.pos >= u.start ? ' now' : '');
      if (u.r) [].forEach.call(u.el.querySelectorAll('.rt i'), function (c, i) {
        c.className = u.start + i < s.pos ? 'done' : '';
      });
    });
    var r = $('romaji');
    r.textContent = '';
    var cur = el('span', 'cur', rest.charAt(0));
    r.appendChild(el('span', 'typed', g.typed));
    r.appendChild(cur);
    r.appendChild(document.createTextNode(rest.slice(1)));
    // 行数が多くて収まらないときは、今打っている行が見える位置まで送る
    var lh = parseFloat(getComputedStyle(r).lineHeight);
    r.scrollTop = (Math.floor((cur.offsetTop + 2) / lh) - 1) * lh;
    var on = document.querySelector('.keyboard .next');
    if (on) on.classList.remove('next');
    var k = rest && document.querySelector('.keyboard [data-key="' + rest.charAt(0) + '"]');
    if (k) k.classList.add('next');
    $('bar').style.width = (g.done + s.pos) * 100 / totalKana + '%';
  }

  function elapsed() { return g.t0 ? performance.now() - g.t0 : 0; }
  function kpm(ms) { return ms > 0 ? Math.round(g.keys * 60000 / ms) : 0; }
  function accuracy() {
    var n = g.keys + g.miss;
    return (n ? Math.round(g.keys * 1000 / n) / 10 : 100) + '%';
  }
  function stats() {
    var ms = elapsed();
    $('s-time').textContent = (ms / 1000).toFixed(1);
    $('s-kpm').textContent = ms > 1000 ? kpm(ms) : 0;
    $('s-acc').textContent = accuracy();
  }

  function press(key) {
    if (!g || document.body.dataset.state !== 'typing') return;
    if (!g.t0) { g.t0 = performance.now(); timer = setInterval(stats, 100); }
    var line = lines[g.line], next = step(line.kana, g.states, key);
    if (!next.length) {
      g.miss++;
      var now = $('sheet').querySelector('.now');
      if (now) {
        now.classList.remove('miss');
        void now.offsetWidth;
        now.classList.add('miss');
      }
      stats();
      return;
    }
    g.keys++;
    g.typed += key;
    g.states = next;
    if (lead(next).pos < line.kana.length) { draw(); return; }
    g.done += line.kana.length;
    g.line++;
    g.typed = '';
    g.states = [{ pos: 0, buf: '' }];
    if (g.line < lines.length) drawLine(); else finish();
  }

  function finish() {
    var ms = Math.max(1, Math.round(elapsed()));
    clearInterval(timer);
    var speed = kpm(ms), i = 0;
    while (i < RANKS.length - 1 && speed < RANKS[i].min) i++;
    $('r-rank').textContent = RANKS[i].rank;
    $('grade').className = 'grade r' + RANKS[i].rank;
    document.querySelectorAll('.ranktable tr').forEach(function (tr) {
      tr.classList.toggle('hit', tr.dataset.rank === RANKS[i].rank);
    });
    PlayHistory.add({ title: document.body.dataset.title, kpm: speed, rank: RANKS[i].rank });
    $('r-title').textContent = RANKS[i].title + '。' + RANKS[i].comment;
    $('r-next').textContent = i > 0
      ? 'あと' + (RANKS[i - 1].min - speed) + '打/分で' + RANKS[i - 1].rank + 'ランクです。'
      : '最高ランクです。';
    $('r-kpm').textContent = speed;
    $('r-acc').textContent = accuracy();
    $('r-time').textContent = (ms / 1000).toFixed(1) + '秒';
    $('r-miss').textContent = g.miss + '回';
    PLAY.onFinish({ kpm: speed, acc: parseFloat(accuracy()) });
    show('done');
    window.scrollTo(0, 0);
    $('result').focus({ preventScroll: true });
  }

  // ---- 入力 ----
  document.addEventListener('keydown', function (e) {
    if (e.ctrlKey || e.altKey || e.metaKey) return;
    var state = document.body.dataset.state;
    if (state === 'ready' && e.key === ' ' && !/^(A|INPUT)$/.test(e.target.tagName)) {
      e.preventDefault();
      start();
      return;
    }
    if (state !== 'typing') return;
    if (e.key === 'Escape') { start(); return; }
    if (e.key === 'Process' || e.isComposing || e.keyCode === 229) { $('ime').hidden = false; return; }
    if (e.key.length !== 1) return;
    if (e.key === ' ') { e.preventDefault(); return; }
    if (e.repeat) return;
    e.preventDefault();
    $('ime').hidden = true;
    press(e.key.toLowerCase());
  });
  $('keyboard').addEventListener('pointerdown', function (e) {
    var b = e.target.closest('[data-key]');
    if (!b) return;
    e.preventDefault();
    press(b.dataset.key);
  });
  $('start').addEventListener('click', function () { this.blur(); start(); });
  $('retry').addEventListener('click', function () { this.blur(); start(); });

  // スタートボタンから来たときは、そのまま書く画面にする
  if (PLAY.auto) start();
})();

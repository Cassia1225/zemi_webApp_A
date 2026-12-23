/*
 * 書く画面の準備: 出題を決めて作品名や出典を表示し、記録の保存と一覧を受け持つ。
 * 決めた出題は PLAY に入れ、1打ごとの判定をする game.js に渡す。
 */
var PLAY = (function () {
  'use strict';
  var $ = function (id) { return document.getElementById(id); };
  var q = new URLSearchParams(location.search), random = q.has('random'), id = q.get('id');

  // ランダム出題。直前の作品(not)は続けて出さない
  if (random) {
    var pool = Object.keys(PASSAGES).filter(function (k) { return k !== q.get('not'); });
    id = pool[Math.floor(Math.random() * pool.length)];
  }
  if (!Object.prototype.hasOwnProperty.call(PASSAGES, id)) {
    id = Object.keys(PASSAGES)[0];
  }
  var p = PASSAGES[id], w = WORKS[p.work];

  document.body.dataset.title = w.title;
  document.title = w.title + '（' + w.author + '）｜文豪タイピング';
  $('c-title').textContent = '『' + w.title + '』';
  $('c-info').textContent = w.author + '・' + w.year + '年・' + p.part;
  $('lead').textContent = plainText(p.text[0]);
  $('amount').textContent = '全' + p.text.length + '文・かな' + kanaLength(p) + '字。';
  $('s-lines').textContent = p.text.length;
  $('whole').textContent = p.text.map(plainText).join('');
  $('w-cite').textContent = w.author + '『' + w.title + '』' + p.part + 'より';
  $('f-work').textContent = w.author + '『' + w.title + '』';
  $('f-link').href = 'https://www.aozora.gr.jp/cards/' + w.card + '.html';
  $('f-source').textContent = w.source;
  $('another').href = 'play.html?random=1&not=' + id;
  try { $('name').value = localStorage.getItem(NAME_KEY) || ''; } catch (e) { /* 保存が使えない設定 */ }

  function drawRecords() {
    var list = loadScores()[id] || [], body = $('records').tBodies[0];
    $('norecord').hidden = list.length > 0;
    $('recordbox').hidden = list.length === 0;
    body.textContent = '';
    list.forEach(function (r, i) {
      var tr = make('tr'), td = make('td'), rank = rankOf(r.kpm).rank;
      td.append(make('span', 'badge r' + rank, rank));
      tr.append(make('td', '', i + 1), make('td', 'name', r.name), td,
        make('td', '', r.kpm), make('td', '', r.acc + '%'));
      body.append(tr);
    });
  }
  drawRecords();

  var last = null; // 直前の結果。保存は1回だけ
  $('save').addEventListener('submit', function (e) {
    e.preventDefault();
    var name = $('name').value.trim();
    if (!last || !name) return;
    var kpm = last.kpm, pos = saveScore(id, { name: name, kpm: kpm, acc: last.acc });
    var notice = $('notice');
    notice.hidden = false;
    if (pos === null) {
      notice.textContent = '記録を保存できませんでした。ブラウザの設定で保存が禁止されていないか確認してください。';
      return;
    }
    last = null;
    $('save').hidden = true;
    notice.textContent = rankOf(kpm).rank + 'ランク、' + kpm + '打/分' +
      (pos ? 'で' + pos + '位に入りました。' : 'でした。上位' + RANK_SIZE + '位には届きませんでした。');
    drawRecords();
    window.scrollTo(0, 0);
  });

  return {
    lines: p.text.map(parseLine),
    auto: random,
    onStart: function () { $('notice').hidden = true; },
    onFinish: function (result) { last = result; $('save').hidden = false; },
  };
})();

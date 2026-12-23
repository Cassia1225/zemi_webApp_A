/* 自分のベスト記録とプレイ履歴。このブラウザの localStorage に保存する */
var PlayHistory = (function () {
  'use strict';
  var KEY = 'bungo-typing-history', SHOWN = 8;

  function load() {
    try {
      var d = JSON.parse(localStorage.getItem(KEY));
      return d && Array.isArray(d.list) ? d : { best: null, list: [] };
    } catch (e) {
      return { best: null, list: [] };
    }
  }

  // row = { title: 作品名, kpm: 打/分, rank: ランク }
  function add(row) {
    var d = load();
    d.list = [row].concat(d.list).slice(0, SHOWN);
    if (!d.best || row.kpm > d.best.kpm) d.best = row;
    try { localStorage.setItem(KEY, JSON.stringify(d)); } catch (e) { /* 保存が使えない設定 */ }
  }

  function span(cls, text) {
    var e = document.createElement('span');
    e.className = cls;
    e.textContent = text;
    return e;
  }

  function draw(bestEl, listEl, noneEl) {
    var d = load();
    bestEl.textContent = 'ベスト記録: ' + (d.best ? d.best.kpm + ' 打/分（' + d.best.rank + '）' : '--- 打/分');
    noneEl.hidden = d.list.length > 0;
    listEl.textContent = '';
    d.list.forEach(function (r) {
      var li = document.createElement('li');
      li.append(span('badge r' + r.rank, r.rank), span('', r.title), span('speed', r.kpm + ' 打/分'));
      listEl.append(li);
    });
  }

  return { add: add, draw: draw };
})();

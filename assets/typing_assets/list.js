/* 作品を選ぶ画面: 作家の絞り込みと本の一覧を作る */
(function () {
  'use strict';
  var authors = Object.keys(WORKS).map(function (k) { return WORKS[k].author; })
    .filter(function (a, i, all) { return all.indexOf(a) === i; });
  var picked = new URLSearchParams(location.search).get('author');
  if (authors.indexOf(picked) < 0) picked = '';

  [''].concat(authors).forEach(function (a) {
    var link = make('a', '', a || 'すべて');
    link.href = a ? '?author=' + encodeURIComponent(a) : 'list.html';
    if (a === picked) link.setAttribute('aria-current', 'true');
    document.getElementById('filter').append(link);
  });

  var scores = loadScores();
  Object.keys(PASSAGES).forEach(function (id) {
    var p = PASSAGES[id], w = WORKS[p.work], n = kanaLength(p), best = (scores[id] || [])[0];
    if (picked && w.author !== picked) return;
    var cover = make('span', 'cover c' + authors.indexOf(w.author));
    cover.append(make('span', 'cover-title', w.title), make('span', 'cover-author', w.author));
    var book = make('a', 'book');
    book.href = 'play.html?id=' + id;
    book.append(cover, make('span', 'book-part', p.part), make('span', 'book-meta', levelName(n) + '・かな' + n + '字'));
    if (best) book.append(make('span', 'book-meta', '最高 ' + rankOf(best.kpm).rank + 'ランク ' + best.kpm + '打/分'));
    var li = make('li');
    li.append(book);
    document.getElementById('shelf').append(li);
  });
})();

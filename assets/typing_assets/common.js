/* 3つの画面で共通して使う設定と処理 */

// 「ゲーム選択へ戻る」の移動先
var GAME_SELECT_URL = '../../game_select.html';

// 速さ(1分あたりの打鍵数)で決まるランク。min を変えると基準が変わる。速い順に並べる
var RANKS = [
  { rank: 'S', title: '文豪', min: 400, comment: 'まさに文豪の筆さばき！' },
  { rank: 'A', title: '流行作家', min: 300, comment: '締め切りも怖くない速さ！' },
  { rank: 'B', title: '新進作家', min: 200, comment: 'かなり速い！期待の新星' },
  { rank: 'C', title: '文学青年', min: 120, comment: '平均以上！安定している' },
  { rank: 'D', title: '書生', min: 60, comment: 'あと少しで一人前' },
  { rank: 'E', title: '見習い', min: 0, comment: 'まずは正確に打ってみよう' },
];

function rankOf(kpm) {
  return RANKS.filter(function (r) { return kpm >= r.min; })[0];
}

// 要素を作る。文字は textContent で入れるので、筆名にタグが入っても安全
function make(tag, cls, text) {
  var e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text !== undefined) e.textContent = text;
  return e;
}

// 「漢字《かんじ》」形式の文を { t: 表示, k: 読み, r: 読みがなの有無 } の並びに分解する
function parseLine(line) {
  var units = [], re = /(?:｜([^《]+)|([一-龥々]+))《([^》]+)》|(.)/g, m;
  while ((m = re.exec(line))) {
    units.push(m[4] ? { t: m[4], k: m[4], r: false } : { t: m[1] || m[2], k: m[3], r: true });
  }
  return units;
}

function plainText(line) {
  return parseLine(line).map(function (u) { return u.t; }).join('');
}

function kanaLength(passage) {
  return passage.text.reduce(function (n, line) {
    return n + parseLine(line).reduce(function (a, u) { return a + u.k.length; }, 0);
  }, 0);
}

function levelName(kana) {
  return kana < 60 ? '短い' : kana < 105 ? 'ふつう' : '長い';
}

// ランク基準表を box の中に作る
function drawRankTable(box) {
  var table = make('table', 'ranktable'), head = make('tr'), body = make('tbody');
  ['ランク', '打/分', '評価コメント'].forEach(function (t) { head.append(make('th', '', t)); });
  RANKS.forEach(function (r, i) {
    var tr = make('tr'), td = make('td'), over = i && RANKS[i - 1].min;
    tr.dataset.rank = r.rank;
    td.append(make('span', 'badge r' + r.rank, r.rank));
    tr.append(td, make('td', '', i === 0 ? r.min + ' 以上' : r.min > 0 ? r.min + ' ～ ' + (over - 1) : over + ' 未満'),
      make('td', '', r.title + '。' + r.comment));
    body.append(tr);
  });
  table.append(make('thead'), body);
  table.tHead.append(head);
  box.append(table);
}
document.querySelectorAll('[data-rank-table]').forEach(drawRankTable);

// ---- 記録(このブラウザの localStorage に保存する) ----
var SCORE_KEY = 'bungo-typing-scores';
var NAME_KEY = 'bungo-typing-name';
var RANK_SIZE = 10;

function loadScores() {
  try {
    return JSON.parse(localStorage.getItem(SCORE_KEY)) || {};
  } catch (e) {
    return {};
  }
}

// 記録を追加し、順位(圏外は0)を返す。保存できなければ null
function saveScore(id, row) {
  var all = loadScores(), list = all[id] || [];
  list.push(row);
  list.sort(function (a, b) { return b.kpm - a.kpm || b.acc - a.acc; });
  all[id] = list.slice(0, RANK_SIZE);
  try {
    localStorage.setItem(SCORE_KEY, JSON.stringify(all));
    localStorage.setItem(NAME_KEY, row.name);
  } catch (e) {
    return null;
  }
  return all[id].indexOf(row) + 1;
}

document.querySelectorAll('[data-game-select]').forEach(function (a) { a.href = GAME_SELECT_URL; });

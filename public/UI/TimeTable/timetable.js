/* 時間割アプリ:年度 × 1Q〜4Q × 月〜土 × 6時限(時間は固定)。保存先は PHP 経由の PostgreSQL */
/* ===== 共通 ===== */
const $ = id => document.getElementById(id);
const esc = s => String(s).replace(/[&<>"']/g, c => '&#' + c.charCodeAt(0) + ';'); // HTML に入れる前の無害化
function newSeriesId() {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = Array.from(bytes, byte => byte.toString(16).padStart(2, '0')).join('');
  return [hex.slice(0, 8), hex.slice(8, 12), hex.slice(12, 16), hex.slice(16, 20), hex.slice(20)].join('-');
}
const setVisible = (id, on, display = 'block') => { $(id).style.display = on ? display : 'none'; };
const openModal = id => $(id).classList.add('open');
const closeModal = id => $(id).classList.remove('open');
/** 選択肢ボタン(チップ)を並べる。items = [[表示, 選択中か, onclick], ...] */
const chips = items => items.map(([label, on, click]) =>
  `<button type="button" class="chip${on ? ' on' : ''}" onclick="${click}">${label}</button>`).join('');

const KEY = 'timetable:data';
const DAYS = [...'月火水木金土'];
const Q_NAMES = ['1Q', '2Q', '3Q', '4Q'];
/** 時限(固定) */
const PERIODS = ['9:00〜10:40', '10:55〜12:35', '13:25〜15:05', '15:20〜17:00', '17:15〜18:55', '19:05〜20:45']
  .map((time, i) => ({ id: i + 1, label: `${i + 1}限`, time }));
/** 講義の背景色。講義には番号 colorIdx で保存する */
const PALETTE = ['#AFD9F5', '#A9BEF2', '#BEE3A8', '#D6DE9C', '#F3E48F', '#F6C99A', '#F3B49C', '#F3C6E2', '#D6C6F0'];
const bgOf = c => /^#[a-f0-9]{6}$/i.test(c.color) ? c.color : PALETTE[c.colorIdx] ?? PALETTE[0];
/** 暗い背景色では文字を白にする(自由に選んだ色でも読めるように) */
const isDark = bg => {
  const n = parseInt(bg.slice(1), 16);
  return 0.299 * (n >> 16) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255) < 140;
};
const zebra = r => (r % 2 ? 'row-odd' : 'row-even');
/** 年度は4月始まり(2026/4〜2027/3 = 2026年度) */
const fiscalYear = (d = new Date()) => (d.getMonth() >= 3 ? d.getFullYear() : d.getFullYear() - 1);

/* ===== 状態 ===== */
let patterns = [];          // 時間割 [{ id, year: 2026, name: '1Q', courses: [...] }, ...](年度→Qの順)
let yearOrder = [];         // 年度の並び順 [2026, 2027](年度メニューでドラッグして入れ替える)
let yearNames = {};         // 年度の表示名 { 2026: '2026年度(留学)' }(未設定なら「2026年度」)
let savedState;
let busy = false;
let activeId;               // 表示中の時間割の ID
let draft;                  // 登録・編集フォームの下書き
let viewing;                // 詳細表示中の講義
const selected = new Set(); // 削除モードで選択中の講義 ID
const current = () => patterns.find(p => p.id === activeId);
const courses = () => current().courses;
const years = () => yearOrder;
const yearLabel = y => yearNames[y] || `${y}年度`;
const quartersOf = year => patterns.filter(p => p.year === year);
const findCourse = (day, period) => courses().find(c => c.day === day && c.period === period);

/** 指定した年度の1Q〜4Qを(なければ)作って、並べ直す */
function ensureYear(year) {
  if (!yearOrder.includes(year)) {
    // 並びを入れ替えていなければ西暦順の位置に、入れ替えていれば末尾に追加する
    const ascending = yearOrder.every((y, i) => !i || yearOrder[i - 1] < y);
    yearOrder.push(year);
    if (ascending) yearOrder.sort((a, b) => a - b);
  }
  Q_NAMES.filter(name => !patterns.some(p => p.year === year && p.name === name))
    .forEach(name => patterns.push({ id: `${year}:${name}`, year, name, courses: [] }));
  patterns.sort((a, b) => a.year - b.year || Q_NAMES.indexOf(a.name) - Q_NAMES.indexOf(b.name));
}

/* ===== 保存・読み込み ===== */
/** 本人の時間割を読む（data なし）・保存する（data あり）。通信とエラーの形は /js/api.js の apiFetch */
function personalRequest(data) {
  return data
    ? apiFetch('personal.php', {
      method: 'POST', csrfToken: savedState.csrfToken, body: { ...data, revision: savedState.revision },
    })
    : apiFetch('personal.php');
}

const slotId = (year, quarter, day, period) => [year, quarter, day, period].join(':');

function applyState(state, preferred = current()) {
  savedState = state;
  patterns = [];
  yearNames = {};
  yearOrder = state.years.map(y => y.year);
  state.years.forEach(({ year, name }) => {
    if (name) yearNames[year] = name;
    ensureYear(year);
  });
  if (!yearOrder.length) ensureYear(fiscalYear());

  state.courses.forEach(c => {
    const q = Q_NAMES[c.quarter - 1];
    const day = DAYS[c.day - 1];
    patterns.find(p => p.year === c.year && p.name === q).courses.push({
      ...c, day, id: slotId(c.year, q, day, c.period),
      colorIdx: PALETTE.indexOf(c.color.toUpperCase()),
    });
  });
  // 開いていたQ → 設定で選んだ今の年度とQ → 先頭、の順に探す
  const now = state.current;
  activeId = (patterns.find(p => p.id === preferred?.id)
    ?? patterns.find(p => p.year === now?.year && p.name === Q_NAMES[now.quarter - 1])
    ?? patterns[0]).id;
  render();
}

function timetableData() {
  return {
    years: yearOrder.map(year => ({ year, name: yearNames[year] ?? '' })),
    courses: patterns.flatMap(p => p.courses.map(c => ({
      year: p.year, quarter: Q_NAMES.indexOf(p.name) + 1, day: DAYS.indexOf(c.day) + 1, period: c.period,
      seriesId: c.seriesId, name: c.name, teacher: c.teacher, room: c.room, color: bgOf(c), memo: c.memo ?? '',
    }))),
  };
}

function showSaveError(message) {
  $('saveError').textContent = message;
  setVisible('saveError', Boolean(message));
}

async function update() {
  if (busy || !savedState) return false;
  const preferred = current();
  busy = true;
  document.body.inert = true;
  showSaveError('');
  try {
    applyState(await personalRequest(timetableData()), preferred);
    $('importTimetable').hidden = true;
    return true;
  } catch (error) {
    if (error.status === 409) {
      const state = await personalRequest().catch(() => savedState);
      applyState(state, preferred);
      closeModal('overlay');
    } else {
      applyState(savedState, preferred);
    }
    showSaveError(error.message);
    return false;
  } finally {
    busy = false;
    document.body.inert = false;
  }
}

async function deleteCourses(ids, modalId) {
  current().courses = courses().filter(c => !ids.includes(c.id));
  if (await update() && modalId) closeModal(modalId);
}

function browserTimetable() {
  try {
    const saved = JSON.parse(localStorage.getItem(KEY));
    return Array.isArray(saved?.patterns) && saved.patterns.some(p => p?.courses?.length) ? saved : null;
  } catch {
    return null;
  }
}

async function importTimetable() {
  const local = browserTimetable();
  if (!local || savedState.years.length || busy) return;
  if (!confirm('このブラウザに保存されている時間割を、今ログインしているアカウントに取り込みますか？')) return;

  yearNames = local.yearNames && typeof local.yearNames === 'object' ? local.yearNames : {};
  patterns = [];
  yearOrder = [];
  for (const p of local.patterns) {
    const year = p?.year ? Number(p.year) : fiscalYear();
    if (!Number.isInteger(year) || year < 2000 || year > 2100 || !Q_NAMES.includes(p?.name)) continue;
    ensureYear(year);
    const pattern = patterns.find(row => row.year === year && row.name === p.name);
    for (const c of Array.isArray(p.courses) ? p.courses : []) {
      if (!DAYS.includes(c?.day) || !Number.isInteger(c.period) || c.period < 1 || c.period > 6) continue;
      if (typeof c.name !== 'string' || !c.name.trim()) continue;
      pattern.courses.push({
        ...c, id: slotId(year, p.name, c.day, c.period), seriesId: newSeriesId(),
      });
    }
  }
  if (Array.isArray(local.yearOrder)) {
    yearOrder = [...new Set([...local.yearOrder.map(Number).filter(year => yearOrder.includes(year)), ...yearOrder])];
  }
  if (!yearOrder.length) {
    applyState(savedState);
    return showSaveError('取り込める時間割が見つかりませんでした。');
  }
  activeId = (patterns.find(p => p.year === fiscalYear()) ?? patterns[0]).id;
  await update();
}

/* ===== 表の描画 ===== */
function render() {
  renderHeader();
  renderGrid();
}
/** タイトル・矢印・年度メニュー・削除ボタンの状態を更新 */
function renderHeader() {
  const { year, name } = current();
  const list = quartersOf(year);
  const index = list.indexOf(current());
  $('appTitle').textContent = name;
  $('prevBtn').disabled = index === 0;
  $('nextBtn').disabled = index === list.length - 1;
  // 年度メニュー(各年度 [≡ 名前 ✎] / 年度を追加 / この年度を削除)
  $('yearBtn').textContent = `${yearLabel(year)} ▾`;
  $('yearMenu').innerHTML = years().map(y => `
    <div class="year-item${y === year ? ' on' : ''}" data-year="${y}" onclick="changeYear('${y}')">
      <span class="year-handle" aria-label="ドラッグして並べ替え"
            onpointerdown="startYearDrag(event)" onclick="event.stopPropagation()">≡</span>
      <span class="year-name">${esc(yearLabel(y))}</span>
      <button type="button" class="year-edit" aria-label="${esc(yearLabel(y))}の名前を変更"
              onclick="event.stopPropagation(); openYearRename(${y})">✎</button>
    </div>`).join('')
    + `<div class="year-item year-action" onclick="changeYear('__add')">＋ 年度を追加</div>`
    + (years().length > 1 ? `<div class="year-item year-action" onclick="changeYear('__del')">－ この年度を削除</div>` : '');
  // 削除ボタン:未選択なら説明文、選択中なら件数つき
  $('deleteConfirmBtn').disabled = !selected.size;
  $('deleteConfirmBtn').innerHTML = selected.size
    ? `選択した講義を<wbr>削除(${selected.size}件)`
    : '講義をタップして<wbr>削除する';
}
/** 表(曜日見出し + 時限ごとの行)を組み立てる */
function renderGrid() {
  const today = new Date().getDay() - 1;
  const head = DAYS.map((d, i) => `<div class="day-head${i === today ? ' today' : ''}">${d}</div>`).join('');
  const rows = PERIODS.map((p, r) => `
    <div class="period-cell ${zebra(r)}">
      <div class="p-label">${p.label}</div>
      <div class="p-time">${p.time}</div>
    </div>${DAYS.map(day => renderCell(day, p.id, zebra(r))).join('')}`).join('');
  $('gridScroll').innerHTML = `<div class="grid" id="grid"><div class="corner"></div>${head}${rows}</div>`;
  // スマホで表が横に長いときは、最初に今日の列を見せる
  const box = $('gridScroll');
  const todayHead = box.querySelector('.day-head.today');
  if (todayHead && !box.dataset.shown && box.scrollWidth > box.clientWidth) {
    box.dataset.shown = '1';
    box.scrollLeft = todayHead.offsetLeft - box.querySelector('.corner').offsetWidth;
  }
}
/** 1コマ(講義があれば色と名前・場所を表示) */
function renderCell(day, periodId, zebraClass) {
  const c = findCourse(day, periodId);
  const cls = `cell ${zebraClass}${selected.has(c?.id) ? ' selected-for-delete' : ''}`;
  const attrs = `class="${cls}" onclick="tapCell('${day}', ${periodId})"`;
  if (!c) return `<div ${attrs}></div>`;
  const room = c.room ? `<div class="c-room">${esc(c.room)}</div>` : '';
  const bg = bgOf(c);
  return `<div class="${cls}${isDark(bg) ? ' on-dark' : ''}" onclick="tapCell('${day}', ${periodId})" style="background:${bg}"><div class="c-name">${esc(c.name)}</div>${room}</div>`;
}
/** コマをタップ:削除モードなら選択の切り替え、通常なら詳細 or 新規登録 */
function tapCell(day, period) {
  const c = findCourse(day, period);
  if (document.body.classList.contains('delete-mode')) {
    if (!c) return;
    selected.has(c.id) ? selected.delete(c.id) : selected.add(c.id);
    render();
  } else if (c) {
    openView(c);
  } else {
    openForm(null, day, period);
  }
}
function setMode(value) {
  selected.clear();
  document.body.classList.toggle('delete-mode', value === 'delete');
  render();
}
function deleteSelected() {
  if (!confirm(`選択した${selected.size}件の講義を削除しますか?`)) return;
  const ids = [...selected];
  selected.clear();
  deleteCourses(ids);
}

/* ===== 時間割の切り替え(矢印・矢印キー・スワイプ。移動は同じ年度の中だけ) ===== */
function step(dir) {
  const list = quartersOf(current().year);
  const next = list[list.indexOf(current()) + dir];
  if (!next) return;
  activeId = next.id;
  selected.clear();
  render();
}
// 左右の矢印キー:前・次のQへ移動(モーダルを開いている間や、入力欄の操作中は動かさない)
document.addEventListener('keydown', e => {
  if (!savedState || busy || (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight')) return;
  if (e.ctrlKey || e.metaKey || e.altKey || e.shiftKey) return;
  if (document.querySelector('.modal-overlay.open')) return;
  if (e.target.closest?.('input, textarea, select, [contenteditable]')) return;
  e.preventDefault();
  step(e.key === 'ArrowRight' ? 1 : -1);
});
// スワイプ:指を置いた位置と離した位置の差で判定
let swipeX, swipeY;
$('gridScroll').addEventListener('touchstart', e => {
  swipeX = e.touches[0].clientX;
  swipeY = e.touches[0].clientY;
}, { passive: true });
$('gridScroll').addEventListener('touchend', e => {
  if (!savedState || busy) return;
  if (e.currentTarget.scrollWidth > e.currentTarget.clientWidth) return; // 横に動かして見る表では、Q を切り替えない
  const dx = e.changedTouches[0].clientX - swipeX;
  const dy = e.changedTouches[0].clientY - swipeY;
  if (Math.abs(dx) > 60 && Math.abs(dx) > Math.abs(dy) * 1.5) step(dx < 0 ? 1 : -1);
}, { passive: true });

/* ===== 年度の切り替え・追加・名前変更・並べ替え・削除 ===== */
/** 年度メニューの項目をクリック(value = 西暦 / '__add' / '__del') */
function changeYear(value) {
  closeYearMenu();
  const deleting = value === '__del';
  const q = current().name; // 年度を変えても、同じQを開く
  if (value === '__add') return openYearAdd();
  if (value === '__del') {
    const year = current().year;
    if (years().length < 2 || !confirm(`${yearLabel(year)}の時間割(1Q〜4Q)をすべて削除しますか?`)) return;
    patterns = patterns.filter(p => p.year !== year);
    yearOrder = yearOrder.filter(y => y !== year);
    delete yearNames[year];
    // 削除した年度に一番近い年度を開く
    value = years().reduce((a, b) => (Math.abs(b - year) < Math.abs(a - year) ? b : a));
  }
  activeId = patterns.find(p => p.year === +value && p.name === q).id;
  selected.clear();
  if (deleting) update();
  else render();
}
const closeYearMenu = () => $('yearMenu').classList.remove('open');
const toggleYearMenu = () => $('yearMenu').classList.toggle('open');

/* ----- 年度の追加(モーダルで西暦を入力) ----- */
function openYearAdd() {
  $('addYearInput').value = Math.min(Math.max(...years()) + 1, 2100); // 初期値は最後の年度の次の年
  setVisible('addYearError', false);
  openModal('addYearOverlay');
  $('addYearInput').select();
}
function applyYearAdd() {
  // 全角数字も受け付ける
  const text = $('addYearInput').value.replace(/[０-９]/g, c => String.fromCharCode(c.charCodeAt(0) - 0xFEE0)).trim();
  const year = +text;
  if (!/^\d{4}$/.test(text) || year < 2000 || year > 2100) return setVisible('addYearError', true);
  const q = current().name;
  ensureYear(year); // すでにある年度なら何も増えず、その年度に移動するだけ
  activeId = patterns.find(p => p.year === year && p.name === q).id;
  selected.clear();
  closeModal('addYearOverlay');
  update();
}

/* ----- 年度の名前変更(空にすると「2026年度」に戻る) ----- */
let renamingYear; // 名前を変更中の年度
function openYearRename(year) {
  closeYearMenu();
  renamingYear = year;
  $('renameYearInput').value = yearNames[year] || '';
  $('renameYearInput').placeholder = `${year}年度`;
  openModal('renameYearOverlay');
  $('renameYearInput').focus();
}
function applyYearRename() {
  const text = $('renameYearInput').value.trim();
  if (text) yearNames[renamingYear] = text;
  else delete yearNames[renamingYear];
  closeModal('renameYearOverlay');
  update();
}

/* ----- 年度メニューの ≡ をドラッグして並べ替える(マウス・タッチ共通) ----- */
let suppressClickUntil = 0; // ドラッグ直後のクリック(年度の切り替え)を無視するための時刻
function startYearDrag(e) {
  e.preventDefault();
  e.stopPropagation();
  const handle = e.currentTarget;
  const row = handle.closest('.year-item');
  const isYearRow = el => el?.dataset.year !== undefined;
  const middle = el => {
    const r = el.getBoundingClientRect();
    return r.top + r.height / 2;
  };
  const startY = e.clientY;
  const startTop = row.offsetTop;
  row.classList.add('dragging');
  handle.setPointerCapture(e.pointerId);
  handle.onpointermove = ev => {
    // 指(カーソル)が隣の行の中央を越えたら、その行と入れ替える(素早く動かしたときは止まるまで繰り返す)
    for (;;) {
      const prev = row.previousElementSibling;
      const next = row.nextElementSibling;
      if (isYearRow(prev) && ev.clientY < middle(prev)) row.parentNode.insertBefore(row, prev);
      else if (isYearRow(next) && ev.clientY > middle(next)) row.parentNode.insertBefore(next, row);
      else break;
    }
    // つかんでいる行は、指に付いてくるように動かす
    row.style.transform = `translateY(${ev.clientY - startY - (row.offsetTop - startTop)}px)`;
  };
  handle.onpointerup = handle.onpointercancel = () => {
    handle.onpointermove = handle.onpointerup = handle.onpointercancel = null;
    row.classList.remove('dragging');
    row.style.transform = '';
    suppressClickUntil = Date.now() + 300;
    const order = [...row.parentNode.querySelectorAll('.year-item[data-year]')].map(el => +el.dataset.year);
    if (order.join() !== yearOrder.join()) {
      yearOrder = order;
      update();
    }
  };
}
// ドラッグ直後に出るクリックは無視する(並べ替えのたびに年度が切り替わらないように)
document.addEventListener('click', e => {
  if (Date.now() < suppressClickUntil) {
    e.stopPropagation();
    e.preventDefault();
  }
}, true);
// モーダルの外側をクリックしたら閉じる / 年度メニューの外側をクリックしたら閉じる
document.addEventListener('click', e => {
  if (e.target.classList.contains('modal-overlay')) closeModal(e.target.id);
  if (!e.target.closest('.year-dd')) closeYearMenu();
});

/* ===== 講義の登録・編集フォーム ===== */
/** 曜日・時限のプルダウン(.slot-row 内) */
function renderSlots() {
  const options = (list, isSelected) => list
    .map(([value, label]) => `<option value="${value}"${isSelected(value) ? ' selected' : ''}>${label}</option>`).join('');
  $('slotsList').innerHTML = draft.slots.map((s, i) => `
    <div class="slot-row">
      <select onchange="draft.slots[${i}].day = this.value">${options(DAYS.map(d => [d, d]), v => v === s.day)}</select>
      <select onchange="draft.slots[${i}].period = +this.value">${options(PERIODS.map(p => [p.id, p.label]), v => v === s.period)}</select>
      ${draft.slots.length > 1
        ? `<button class="removeSlotBtn" aria-label="このコマを削除" onclick="draft.slots.splice(${i}, 1); renderSlots()">×</button>`
        : ''}
    </div>`).join('');
}
/** 登録するクォーターのチップ */
function renderQs() {
  $('qRow').innerHTML = chips(Q_NAMES.map(q => [q, draft.qs.includes(q), `toggleQ('${q}')`]));
}
/** クォーターを切り替える(最低1つは選んだ状態にする) */
function toggleQ(q) {
  const has = draft.qs.includes(q);
  if (has && draft.qs.length === 1) return;
  draft.qs = Q_NAMES.filter(x => (x === q ? !has : draft.qs.includes(x)));
  renderQs();
}
/** 色の選択パレット */
function renderColors() {
  const current = bgOf(draft).toUpperCase();
  const custom = !PALETTE.includes(current); // パレット以外の色を選んでいるか
  // 既存の9色は、すぐ選べるようにそのまま並べる。最後の丸は、カラーパレットから好きな色を選ぶ入口
  $('colorRow').innerHTML = PALETTE.map(bg => `
    <div class="swatch${bg === current ? ' selected' : ''}" style="background:${bg}" onclick="pickColor('${bg}')"></div>`).join('')
    + `<label class="swatch swatch-custom${custom ? ' selected' : ''}" style="background:${custom ? current : '#fff'}" title="好きな色を選ぶ">
         <span aria-hidden="true">${custom ? '' : '＋'}</span>
         <input type="color" value="${current.toLowerCase()}" aria-label="好きな色を選ぶ"
                oninput="previewColor(this)" onchange="pickColor(this.value)">
       </label>`;
}
/** 色を選ぶ。draft.color(#rrggbb)が保存される色で、colorIdx はパレットの何番目か(パレット外は -1) */
function pickColor(color) {
  draft.color = color;
  draft.colorIdx = PALETTE.indexOf(color.toUpperCase());
  renderColors();
}
/** カラーパレットを操作している間は、選択ダイアログを壊さないよう、丸の色だけ変える */
function previewColor(input) {
  draft.color = input.value;
  draft.colorIdx = PALETTE.indexOf(input.value.toUpperCase());
  const label = input.parentNode;
  label.style.background = input.value;
  label.querySelector('span').textContent = '';
  $('colorRow').querySelectorAll('.swatch').forEach(el => el.classList.toggle('selected', el === label));
}
/** 直前のコマの次の時限を追加(最後の時限なら月曜1限) */
function addSlot() {
  const last = draft.slots.at(-1);
  draft.slots.push(last.period < PERIODS.length ? { day: last.day, period: last.period + 1 } : { day: DAYS[0], period: 1 });
  renderSlots();
}
/** 同じ年度にある、指定した講義名と同名のコマの数(excludeId のコマ自身は除く。全Q・連続コマを含む) */
function countSameName(name, excludeId) {
  return quartersOf(current().year)
    .reduce((n, p) => n + p.courses.filter(c => c.name === name && c.id !== excludeId).length, 0);
}
/** フォームを開く(c があれば編集、なければ新規) */
function openForm(c, day = DAYS[0], period = 1) {
  const qs = [current().name]; // 登録するQ(初期値は今開いているQ)
  draft = c
    ? { ...c, qs, originalName: c.name, slots: [{ day: c.day, period: c.period }] }
    : { id: null, name: '', teacher: '', room: '', colorIdx: 0, color: PALETTE[0], qs, slots: [{ day, period }] };
  $('fName').value = draft.name;
  $('fTeacher').value = draft.teacher || '';
  $('fRoom').value = draft.room || '';
  $('fSaveError').hidden = true;
  setVisible('fNameError', false);
  // 同じ年度に同名の講義が他にもあれば、変更がそれらにも反映されることを知らせる
  const sameCount = c ? countSameName(c.name, c.id) : 0;
  $('fSyncNote').textContent = `同名の講義:${sameCount}件`;
  setVisible('fSyncNote', sameCount > 0);
  setVisible('deleteBtn', !!c, 'inline-block');
  $('modalTitle').textContent = c ? '講義を編集' : '講義を登録';
  renderQs();
  renderSlots();
  renderColors();
  openModal('overlay');
}
async function saveForm() {
  const name = $('fName').value.trim();
  if (!name) return setVisible('fNameError', true);
  $('fSaveError').hidden = true;
  const info = {
    name, teacher: $('fTeacher').value.trim(), room: $('fRoom').value.trim(),
    colorIdx: draft.colorIdx, color: bgOf(draft), memo: draft.memo ?? '', // メモ欄は廃止(保存済みの値は変えずに引き継ぐ)
  };
  const slots = [...new Map(draft.slots.map(s => [s.day + s.period, s])).values()];
  const sameYear = quartersOf(current().year);
  const targets = sameYear.filter(p => draft.qs.includes(p.name));
  const occupiesTarget = c => slots.some(s => s.day === c.day && s.period === c.period);
  if (targets.some(p => p.courses.some(c =>
    occupiesTarget(c) && c.id !== draft.id && c.seriesId !== draft.seriesId
  ))) {
    $('fSaveError').textContent = 'すでに講義が入っているコマがあります。曜日・時限・Qを確認してください。';
    $('fSaveError').hidden = false;
    return;
  }

  if (draft.id) current().courses = courses().filter(c => c.id !== draft.id);
  // 同じ年度の同名講義に、既存の一括変更（名前・講師・教室・色）を反映する。
  if (draft.id) {
    const { memo, ...sharedInfo } = info;
    sameYear.forEach(p => {
      p.courses = p.courses.map(c => c.name === draft.originalName ? { ...c, ...sharedInfo } : c);
    });
  }
  const seriesId = draft.seriesId ?? newSeriesId();
  targets.forEach(p => {
    const rest = p.courses.filter(c => !occupiesTarget(c));
    const added = slots.map(s => ({
      id: slotId(p.year, p.name, s.day, s.period), seriesId, ...s, ...info,
    }));
    p.courses = [...rest, ...added];
  });
  if (await update()) closeModal('overlay');
  else {
    $('fSaveError').textContent = $('saveError').textContent;
    $('fSaveError').hidden = false;
  }
}
const deleteFromForm = () => deleteCourses([draft.id], 'overlay');

/* ===== 講義の詳細 ===== */
function openView(c) {
  viewing = c;
  const p = PERIODS.find(x => x.id === c.period);
  $('viewName').textContent = c.name;
  $('viewTeacher').textContent = c.teacher || '(未設定)';
  $('viewRoom').textContent = c.room || '(未設定)';
  $('viewTime').textContent = `${c.day}曜日 ${p.label}(${p.time})`;
  openModal('viewOverlay');
}
function editViewing() {
  closeModal('viewOverlay');
  openForm(viewing);
}
function deleteViewing() {
  if (confirm(`「${viewing.name}」を削除しますか?`)) deleteCourses([viewing.id], 'viewOverlay');
}

/* ===== 送信/受信(時間割の共有。相手は共有IDで指定する) ===== */
// 送った時点の写しが、相手の受信箱に30日間残る。受信側は見るだけ。通信は personal.php(ログイン必須)
const SHARE_ID_PATTERN = /^[a-z0-9]{12}$/;
let sendPicks = new Set();    // 送る時間割。'2026:1Q' の形で、年度ごとにQを選べる
let selectedTo = new Set();   // 送信先に選んだ相手の共有ID(ユーザ一覧で選択)
let contactDraft = new Set(); // ユーザ一覧モーダルで選択中(「決定」で selectedTo に反映)
let me = { shareId: '', name: '' }; // 自分の共有IDと表示名
let contacts = [];            // 相手リスト [{ shareId, name }](送れた相手。新しい順)
let inbox = [];               // 受信 [{ peer, name, year, yearName, sent, expires, quarters: [{ quarter, courses }] }]
let sentList = [];            // 送信済み(同じ形。講義の中身は空)
let inboxView = null;         // 受信を開いているとき { index, quarter }
let sending = false;

const shareGet = box => apiFetch(`personal.php?box=${box}`);
const sharePost = (action, body) => apiFetch(`personal.php?action=${action}`, {
  method: 'POST', csrfToken: savedState.csrfToken, body,
});
const nameOf = shareId => contacts.find(c => c.shareId === shareId)?.name || shareId;
const itemYearLabel = m => m.yearName || `${m.year}年度`;
const daysLeft = expires => Math.max(1, Math.ceil((expires * 1000 - Date.now()) / 86400000));
const dateText = ts => new Date(ts * 1000).toLocaleDateString('ja-JP');

/* ----- モーダルとタブ ----- */
async function openExchangeModal() {
  sendPicks = new Set([`${current().year}:${current().name}`]); // 初期は、今開いているQ
  selectedTo = new Set();
  inboxView = null;
  me.shareId = savedState.shareId ?? me.shareId; // 共有の読み込みを待たずに、自分のIDを出す
  $('myIdText').textContent = me.shareId;
  $('toId').value = '';
  setSendMsg('');
  showExchangeTab('send');
  renderSendPicks();
  renderContacts();
  openModal('exchangeOverlay');
  await refreshExchange();
}
function showExchangeTab(tab) {
  ['send', 'receive', 'sent'].forEach(t => {
    setVisible(`${t}Pane`, tab === t);
    $(`tab${t[0].toUpperCase()}${t.slice(1)}`).classList.toggle('on', tab === t);
  });
  if (tab === 'receive') renderInbox();
}
/** 自分のID・相手リスト・受信・送信済みを取り直す */
async function refreshExchange() {
  try {
    const [contactData, inboxData, sentData] = await Promise.all([shareGet('contacts'), shareGet('inbox'), shareGet('sent')]);
    me = contactData.me;
    contacts = contactData.contacts;
    inbox = inboxData;
    sentList = sentData;
    $('myIdText').textContent = me.shareId;
    selectedTo = new Set([...selectedTo].filter(id => contacts.some(c => c.shareId === id)));
    renderContacts();
    renderInbox();
    renderSent();
  } catch (error) {
    // どのタブを開いていても気づけるよう、3つのタブすべてに出す
    const message = `<p class="share-empty error">共有の読み込みに失敗しました。${esc(error.message)}</p>`;
    $('receiveContent').innerHTML = message;
    $('sentContent').innerHTML = message;
    setSendMsg(`共有の読み込みに失敗しました。${error.message}`);
  }
}
/** 自分のIDをコピーする。コピーできたときだけ「コピーしました」と出す */
async function copyMyId(btn) {
  let copied = false;
  try {
    await navigator.clipboard.writeText(me.shareId); // https か localhost のページでだけ使える
    copied = true;
  } catch (error) {
    // http のページなどでは使えないので、昔からある方法でコピーする
    const area = document.createElement('textarea');
    area.value = me.shareId;
    area.setAttribute('readonly', '');
    area.style.cssText = 'position:fixed; opacity:0';
    document.body.appendChild(area);
    area.select();
    try { copied = document.execCommand('copy'); } catch (e) {}
    area.remove();
  }
  if (!copied) getSelection().selectAllChildren($('myIdText')); // 手でコピーできるよう、IDを選択状態にする
  btn.textContent = copied ? 'コピーしました' : 'コピーできませんでした(IDを選択しました)';
  setTimeout(() => (btn.textContent = 'コピー'), copied ? 1200 : 3000);
}
/* ----- 送信タブ ----- */
function setSendMsg(text, ok) {
  $('sendMsg').textContent = text;
  $('sendMsg').className = 'send-msg' + (text ? (ok ? ' ok' : ' err') : '');
}
/** 送る時間割の選択欄:年度ごとの行に、1Q〜4Q のチップを並べる(年度ごとに別のQを選べる) */
function renderSendPicks() {
  $('sendPickRow').innerHTML = years().map(y => `
    <div class="send-pick-row">
      <span class="send-pick-year">${esc(yearLabel(y))}</span>
      <div class="chips">${chips(Q_NAMES.map(q => [q, sendPicks.has(`${y}:${q}`), `toggleSendPick(${y}, '${q}')`]))}</div>
    </div>`).join('');
}
function toggleSendPick(year, q) {
  const key = `${year}:${q}`;
  sendPicks.has(key) ? sendPicks.delete(key) : sendPicks.add(key);
  renderSendPicks();
}
/** ユーザ一覧ボタンと、選んだ送信先の表示を更新(送れた相手がいれば一覧ボタンを出す) */
function renderContacts() {
  setVisible('contactBtn', contacts.length);
  $('contactBtn').textContent = `ユーザ一覧から選ぶ(${contacts.length}人)`;
  $('selectedList').innerHTML = selectedTo.size
    ? `<div class="chips">${[...selectedTo].map(id => `
        <span class="tag">${esc(nameOf(id))}
          <button type="button" aria-label="送信先から外す" onclick="unselectTo('${esc(id)}')">×</button>
        </span>`).join('')}</div>`
    : '';
  renderContactList();
}
function unselectTo(id) {
  selectedTo.delete(id);
  renderContacts();
}
/* ----- ユーザ一覧モーダル(名前を表示し、チェックボックスで送る相手を選ぶ) ----- */
function openContactModal() {
  contactDraft = new Set(selectedTo);
  renderContactList();
  openModal('contactOverlay');
}
function renderContactList() {
  $('contactList').innerHTML = contacts.map(c => `
    <label class="contact">
      <input type="checkbox" ${contactDraft.has(c.shareId) ? 'checked' : ''}
             onchange="toggleContactDraft('${esc(c.shareId)}', this.checked)">
      <div class="contact-name">
        <div class="receive-sender">${esc(c.name)}</div>
        <div class="receive-date">${esc(c.shareId)}</div>
      </div>
      <button type="button" class="removeSlotBtn" aria-label="この相手を一覧から削除"
              onclick="event.preventDefault(); removeContact('${esc(c.shareId)}')">×</button>
    </label>`).join('') || '<p class="share-empty">登録された相手はいません</p>';
}
function toggleContactDraft(id, on) {
  on ? contactDraft.add(id) : contactDraft.delete(id);
}
function applyContacts() {
  selectedTo = new Set(contactDraft);
  closeModal('contactOverlay');
  renderContacts();
}
async function removeContact(id) {
  try {
    await sharePost('removeContact', { shareId: id });
  } catch (error) {
    return alert(error.message);
  }
  contacts = contacts.filter(c => c.shareId !== id);
  selectedTo.delete(id);
  contactDraft.delete(id);
  renderContacts();
}
/** 入力した共有ID + ユーザ一覧で選んだ相手、すべてに送る(送る内容はサーバーが本人の時間割から作る) */
async function executeSend() {
  if (sending) return;
  const typed = $('toId').value.trim().toLowerCase();
  const targets = [...new Set([...selectedTo, ...(typed ? [typed] : [])])];
  if (typed && !SHARE_ID_PATTERN.test(typed)) return setSendMsg('相手のシェアIDの形式が正しくありません(英数字12文字)');
  if (!targets.length) return setSendMsg('送りたい相手のIDを入力するか、ユーザ一覧から選んでください');
  if (targets.includes(me.shareId)) return setSendMsg('自分自身には送れません');
  // 選んだ年度・Qを、年度ごとにまとめる [{ year, quarters: [1, 2] }, ...](年度は並び順、Qは1〜4の順)
  const items = years()
    .map(year => ({ year, quarters: Q_NAMES.filter(q => sendPicks.has(`${year}:${q}`)).map(q => Q_NAMES.indexOf(q) + 1) }))
    .filter(item => item.quarters.length);
  if (!items.length) return setSendMsg('送る年度とクォーターを1つ以上選んでください');
  sending = true;
  try {
    const { results } = await sharePost('send', {
      to: targets, items,
    });
    const done = results.filter(r => r.ok);
    const failed = results.filter(r => !r.ok);
    if (done.some(r => r.shareId === typed)) $('toId').value = '';
    const who = list => list.map(r => r.name || nameOf(r.shareId)).join('、');
    const summary = items.map(i => `${yearLabel(i.year)} ${i.quarters.map(q => `${q}Q`).join('・')}`).join(' / ');
    const sentText = `${who(done)} に ${summary} を送信しました`;
    if (!failed.length) setSendMsg(sentText, true);
    else {
      const failText = failed.map(r => `${r.name || nameOf(r.shareId)}:${r.message}`).join(' / ');
      setSendMsg(done.length ? `${sentText}。送れなかった相手 → ${failText}` : failText);
    }
    await refreshExchange();
  } catch (error) {
    setSendMsg(error.message);
  } finally {
    sending = false;
  }
}
/* ----- 受信タブ(表示するだけ。1件 = 送ってきた人 × 年度。4Q分が一度に届いても1件) ----- */
function renderInbox() {
  inboxView = null;
  $('receiveContent').innerHTML = inbox.length
    ? `<div class="receive-list">${inbox.map((m, i) => `
        <div class="receive-item" onclick="openInbox(${i})">
          <div>
            <div class="receive-sender">👤 ${esc(m.name)}</div>
            <div class="receive-date">${esc(itemYearLabel(m))} ・ ${m.quarters.map(q => `${q.quarter}Q`).join(' ')}</div>
          </div>
          <div class="receive-side">
            <div class="receive-date">${dateText(m.sent)} ・ あと${daysLeft(m.expires)}日</div>
            <button type="button" class="btn-mini" onclick="event.stopPropagation(); deleteShare('inbox', ${i})">削除</button>
          </div>
        </div>`).join('')}</div>`
    : '<p class="share-empty">受信した時間割はありません</p>';
}
/* ----- 送信済みタブ(取り消し用) ----- */
function renderSent() {
  $('sentContent').innerHTML = sentList.length
    ? `<div class="receive-list">${sentList.map((m, i) => `
        <div class="receive-item" style="cursor:default">
          <div>
            <div class="receive-sender">→ ${esc(m.name)}</div>
            <div class="receive-date">${esc(itemYearLabel(m))} ・ ${m.quarters.map(q => `${q.quarter}Q`).join(' ')}</div>
          </div>
          <div class="receive-side">
            <div class="receive-date">${dateText(m.sent)} ・ あと${daysLeft(m.expires)}日</div>
            <button type="button" class="btn-mini" onclick="deleteShare('sent', ${i})">取り消す</button>
          </div>
        </div>`).join('')}</div>`
    : '<p class="share-empty">送信した時間割はありません</p>';
}
/** 受信の削除・送信の取り消し(どちらも、相手側の画面からも消える) */
async function deleteShare(box, i) {
  const m = (box === 'inbox' ? inbox : sentList)[i];
  const text = box === 'inbox'
    ? `${m.name} さんから届いた${itemYearLabel(m)}の時間割を削除しますか?(相手の送信済みからも消えます)`
    : `${m.name} さんに送った${itemYearLabel(m)}の時間割を取り消しますか?(相手の受信からも消えます)`;
  if (!confirm(text)) return;
  try {
    await sharePost('delete', { box, peer: m.peer, year: m.year });
  } catch (error) {
    return alert(error.message);
  }
  await refreshExchange();
}
/* ----- 受信した時間割の表示(左右=同じ年度のQ、上下=同じ人から届いた別の年度) ----- */
function openInbox(i) {
  inboxView = { index: i, quarter: inbox[i].quarters[0]?.quarter };
  renderInboxView();
}
const showInboxQ = quarter => {
  inboxView.quarter = quarter;
  renderInboxView();
};
/** 開いている人から届いた年度の番号(inbox の添字)を、西暦順に並べたもの */
const sameSenderItems = () => inbox.map((m, i) => i)
  .filter(i => inbox[i].peer === inbox[inboxView.index].peer)
  .sort((a, b) => inbox[a].year - inbox[b].year);
function moveInboxQuarter(dir) {
  const qs = inbox[inboxView.index].quarters.map(q => q.quarter);
  const next = qs[qs.indexOf(inboxView.quarter) + dir];
  if (next !== undefined) showInboxQ(next);
}
function moveInboxYear(dir) {
  const list = sameSenderItems();
  const next = list[list.indexOf(inboxView.index) + dir];
  if (next === undefined) return;
  const qs = inbox[next].quarters.map(q => q.quarter);
  inboxView = { index: next, quarter: qs.includes(inboxView.quarter) ? inboxView.quarter : qs[0] };
  renderInboxView();
}
function renderInboxView() {
  const m = inbox[inboxView.index];
  const q = m.quarters.find(x => x.quarter === inboxView.quarter) ?? m.quarters[0];
  const itemsOfSender = sameSenderItems();
  const yi = itemsOfSender.indexOf(inboxView.index);
  const qi = m.quarters.indexOf(q);
  const pill = (label, enabled, click, text) =>
    `<button type="button" class="nav-pill" aria-label="${label}" onclick="${click}"${enabled ? '' : ' disabled'}>${text}</button>`;
  $('receiveContent').innerHTML = `
    <button class="btn btn-ghost" style="margin-bottom:10px;" onclick="renderInbox()">← 受信一覧に戻る</button>
    <div class="receive-sender" style="font-size:16px;">${esc(m.name)} さんの時間割</div>
    <div class="share-nav">
      ${pill('前の年度', yi > 0, 'moveInboxYear(-1)', '▲')}
      <span class="share-nav-label">${esc(itemYearLabel(m))}</span>
      ${pill('次の年度', yi < itemsOfSender.length - 1, 'moveInboxYear(1)', '▼')}
      <span class="share-nav-gap"></span>
      ${pill('前のQ', qi > 0, 'moveInboxQuarter(-1)', '＜')}
      <span class="share-nav-label">${q.quarter}Q</span>
      ${pill('次のQ', qi < m.quarters.length - 1, 'moveInboxQuarter(1)', '＞')}
    </div>
    <div class="chips">${chips(m.quarters.map(x => [`${x.quarter}Q`, x === q, `showInboxQ(${x.quarter})`]))}</div>
    <div style="margin-top:12px;">${previewGridHtml(q.courses, true)}</div>
    <p class="share-hint">← → キーでQ、↑ ↓ キーで年度を移動できます。講義をタップすると詳細が出ます</p>`;
}
// 受信した時間割を開いているときの矢印キー(モーダルが開いている間はメインの表のキー操作は止まっている)
document.addEventListener('keydown', e => {
  if (!inboxView || !$('exchangeOverlay').classList.contains('open') || $('receivePane').style.display === 'none') return;
  if ($('shareCourseOverlay').classList.contains('open')) return; // 講義の詳細を開いている間は動かさない
  if (e.ctrlKey || e.metaKey || e.altKey || e.shiftKey) return;
  if (e.target.closest?.('input, textarea, select, [contenteditable]')) return;
  const move = {
    ArrowLeft: () => moveInboxQuarter(-1), ArrowRight: () => moveInboxQuarter(1),
    ArrowUp: () => moveInboxYear(-1), ArrowDown: () => moveInboxYear(1),
  }[e.key];
  if (!move) return;
  e.preventDefault();
  move();
});
/** 受信した時間割の講義をタップしたときの詳細(表示のみ) */
function openShareCourse(day, period) {
  const m = inbox[inboxView.index];
  const q = m.quarters.find(x => x.quarter === inboxView.quarter);
  const c = q?.courses.find(x => x.day === day && x.period === period);
  if (!c) return;
  const p = PERIODS.find(x => x.id === c.period);
  $('shareCourseName').textContent = c.name;
  $('shareCourseTeacher').textContent = c.teacher || '(未設定)';
  $('shareCourseRoom').textContent = c.room || '(未設定)';
  $('shareCourseTime').textContent = `${DAYS[c.day - 1]}曜日 ${p.label}(${p.time})`;
  $('shareCourseFrom').textContent = `${m.name} さん・${itemYearLabel(m)} ${q.quarter}Q`;
  openModal('shareCourseOverlay');
}
/** 表の読み取り専用プレビュー(.preview-grid を使用)。list は共有で届いた講義 [{ day: 1〜6, period, name, room, color }] */
function previewGridHtml(list, tappable = false) {
  const head = DAYS.map(d => `<div class="p-day-head">${d}</div>`).join('');
  const rows = PERIODS.map((p, r) => {
    const cells = DAYS.map((day, d) => {
      const c = list.find(x => x.day === d + 1 && x.period === p.id);
      if (!c) return `<div class="p-cell ${zebra(r)}"></div>`;
      const room = c.room ? `<div class="c-room">${esc(c.room)}</div>` : '';
      const tap = tappable ? ` onclick="openShareCourse(${c.day}, ${c.period})"` : '';
      return `<div class="p-cell ${zebra(r)}${isDark(bgOf(c)) ? ' on-dark' : ''}"${tap} style="background:${bgOf(c)}"><div class="c-name">${esc(c.name)}</div>${room}</div>`;
    }).join('');
    return `<div class="p-period-cell ${zebra(r)}"><div class="p-label">${p.label}</div></div>${cells}`;
  }).join('');
  return `<div class="preview-grid-wrapper"><div class="preview-grid"><div class="corner"></div>${head}${rows}</div></div>`;
}

/* ===== 起動 ===== */
async function startTimetable() {
  try {
    const state = await personalRequest();
    applyState(state);
    $('timetableControls').inert = false;
    $('importTimetable').hidden = state.years.length > 0 || !browserTimetable();
    $('loadStatus').hidden = true;
  } catch (error) {
    $('loadStatus').textContent = `${error.message} ページを再読み込みしてください。`;
  }
}

startTimetable();

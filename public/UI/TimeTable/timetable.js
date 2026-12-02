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
async function personalRequest(data) {
  const options = data ? {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': savedState.csrfToken },
    body: JSON.stringify({ ...data, revision: savedState.revision }),
  } : {};
  const response = await fetch('personal.php', options);
  const result = await response.json().catch(() => null);
  if (!response.ok || !result) {
    const error = new Error(result?.message ?? result?.error?.message ?? '時間割を読み書きできませんでした。DBの接続を確認してください。');
    error.status = response.status;
    throw error;
  }
  return result;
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
  activeId = patterns.some(p => p.id === preferred?.id) ? preferred.id : patterns[0].id;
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
}
/** 1コマ(講義があれば色と名前・場所を表示) */
function renderCell(day, periodId, zebraClass) {
  const c = findCourse(day, periodId);
  const cls = `cell ${zebraClass}${selected.has(c?.id) ? ' selected-for-delete' : ''}`;
  const attrs = `class="${cls}" onclick="tapCell('${day}', ${periodId})"`;
  if (!c) return `<div ${attrs}></div>`;
  const room = c.room ? `<div class="c-room">${esc(c.room)}</div>` : '';
  return `<div ${attrs} style="background:${bgOf(c)}"><div class="c-name">${esc(c.name)}</div>${room}</div>`;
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
  $('colorRow').innerHTML = PALETTE.map((bg, i) => `
    <div class="swatch${i === draft.colorIdx ? ' selected' : ''}" style="background:${bg}"
         onclick="draft.colorIdx = ${i}; renderColors()"></div>`).join('');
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
    : { id: null, name: '', teacher: '', room: '', colorIdx: 0, qs, slots: [{ day, period }] };
  $('fName').value = draft.name;
  $('fTeacher').value = draft.teacher || '';
  $('fRoom').value = draft.room || '';
  $('fMemo').value = draft.memo || '';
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
    colorIdx: draft.colorIdx, color: PALETTE[draft.colorIdx] ?? bgOf(draft), memo: $('fMemo').value.trim(),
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
  $('viewMemo').textContent = c.memo ?? '';
  $('viewMemoRow').hidden = !c.memo;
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

/* ===== 送信/受信(ユーザIDで相手を指定して送る) ===== */
// ※ユーザIDは仮実装(この端末に保存するランダムID)。ログイン機能ができたら myId() だけ差し替える
const API = 'timetable.php';
const ID_KEY = 'timetable:userId';
const NAME_KEY = 'timetable:userName';
const CONTACTS_KEY = 'timetable:contacts';
const ID_PATTERN = /^U-[0-9A-Z]{6}$/;
let sendYear;                 // 送る年度
let sendQs = [];              // 送るQ(sendYear の中から選ぶ)
let selectedTo = new Set();   // 送信先に選んだ相手のID(ユーザ一覧で選択)
let contactDraft = new Set(); // ユーザ一覧モーダルで選択中(「決定」で selectedTo に反映)
let contacts = [];            // 送ったことのある相手のID(新しい順)
let names = {};               // ID → 相手の表示名
let inbox = [];               // 受信一覧 [{ id, name, date, data }]
let inboxView = null;         // 受信タブで開いている { index, key }

function myId() {
  let id = localStorage.getItem(ID_KEY);
  if (!id) {
    id = 'U-' + Math.random().toString(36).slice(2, 8).toUpperCase().padEnd(6, '0');
    localStorage.setItem(ID_KEY, id);
  }
  return id;
}
/** API呼び出し(bodyがあればPOST)。失敗時は Error を投げる */
async function api(action, { query = {}, body } = {}) {
  const params = new URLSearchParams({ action, me: myId(), ...query });
  const res = await fetch(`${API}?${params}`, body && {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  const json = await res.json();
  if (!res.ok) throw new Error(json.error || '通信に失敗しました。');
  return json;
}
/* ----- 相手リスト(この端末に保存) ----- */
function loadContacts() {
  try { return JSON.parse(localStorage.getItem(CONTACTS_KEY)) || []; } catch (e) { return []; }
}
function saveContacts() {
  try { localStorage.setItem(CONTACTS_KEY, JSON.stringify(contacts)); } catch (e) {}
}
/* ----- モーダルとタブ ----- */
async function openExchangeModal() {
  contacts = loadContacts();
  sendYear = current().year;
  sendQs = [current().name];
  selectedTo = new Set();
  $('myIdText').textContent = myId();
  $('myName').value = localStorage.getItem(NAME_KEY) || '';
  $('toId').value = '';
  setSendMsg('');
  showExchangeTab('send');
  renderContacts();
  renderSendYears();
  renderSendQs();
  openModal('exchangeOverlay');
  await refreshExchange();
}
function showExchangeTab(tab) {
  setVisible('sendPane', tab === 'send');
  setVisible('receivePane', tab === 'receive');
  $('tabSend').classList.toggle('on', tab === 'send');
  $('tabReceive').classList.toggle('on', tab === 'receive');
  if (tab === 'receive') renderInbox();
}
/** 受信一覧と相手の名前を取り直す */
async function refreshExchange() {
  try {
    inbox = await api('inbox');
    // 送ってくれた人は、返信しやすいよう相手リストにも入れる
    inbox.forEach(m => { if (!contacts.includes(m.id)) contacts.push(m.id); });
    saveContacts();
    names = await api('names', { query: { ids: contacts.join(',') } });
    inbox.forEach(m => { if (m.name) names[m.id] = m.name; });
    renderContacts();
    if (inboxView === null) renderInbox();
  } catch (e) {
    $('receiveContent').innerHTML = '<p class="share-empty error">取得に失敗しました。PHPサーバーの起動状況を確認してください。</p>';
  }
}
function copyMyId(btn) {
  try { navigator.clipboard.writeText(myId()); } catch (e) {}
  btn.textContent = 'コピーしました';
  setTimeout(() => (btn.textContent = 'コピー'), 1200);
}
/* ----- 送信タブ ----- */
function setSendMsg(text, ok) {
  $('sendMsg').textContent = text;
  $('sendMsg').className = 'send-msg' + (text ? (ok ? ' ok' : ' err') : '');
}
function renderSendYears() {
  $('sendYearRow').innerHTML = chips(years().map(y => [esc(yearLabel(y)), y === sendYear, `setSendYear(${y})`]));
}
function setSendYear(y) {
  sendYear = y;
  renderSendYears();
}
function renderSendQs() {
  $('sendQRow').innerHTML = chips(Q_NAMES.map(q => [q, sendQs.includes(q), `toggleSendQ('${q}')`]));
}
function toggleSendQ(q) {
  sendQs = sendQs.includes(q) ? sendQs.filter(x => x !== q) : [...sendQs, q];
  renderSendQs();
}
/** ユーザ一覧ボタンと、選んだ送信先の表示を更新(一度でも登録した相手がいれば一覧ボタンを出す) */
function renderContacts() {
  setVisible('contactBtn', contacts.length);
  $('contactBtn').textContent = `ユーザ一覧から選ぶ(${contacts.length}人)`;
  $('selectedList').innerHTML = selectedTo.size
    ? `<div class="chips">${[...selectedTo].map(id => `
        <span class="tag">${esc(names[id] || id)}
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
  $('contactList').innerHTML = contacts.map(id => `
    <label class="contact">
      <input type="checkbox" ${contactDraft.has(id) ? 'checked' : ''}
             onchange="toggleContactDraft('${esc(id)}', this.checked)">
      <div class="contact-name">
        <div class="receive-sender">${esc(names[id] || '(名前不明)')}</div>
        <div class="receive-date">${esc(id)}</div>
      </div>
      <button type="button" class="removeSlotBtn" aria-label="この相手を一覧から削除"
              onclick="event.preventDefault(); removeContact('${esc(id)}')">×</button>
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
function removeContact(id) {
  contacts = contacts.filter(x => x !== id);
  selectedTo.delete(id);
  contactDraft.delete(id);
  saveContacts();
  renderContacts();
}
/** 入力したID + ユーザ一覧で選んだ相手、すべてに送る */
async function executeSend() {
  const name = $('myName').value.trim();
  const typed = $('toId').value.trim().toUpperCase();
  const qs = Q_NAMES.filter(q => sendQs.includes(q));
  const targets = [...new Set([...selectedTo, ...(typed ? [typed] : [])])];
  if (!name) return setSendMsg('あなたの表示名を入力してください');
  if (typed && !ID_PATTERN.test(typed)) return setSendMsg('相手のユーザIDの形式が正しくありません(例 U-3C9D1X)');
  if (!targets.length) return setSendMsg('送りたい相手のIDを入力するか、ユーザ一覧から選んでください');
  if (targets.includes(myId())) return setSendMsg('自分自身には送れません');
  if (!qs.length) return setSendMsg('送るクォーターを1つ以上選んでください');
  localStorage.setItem(NAME_KEY, name);
  const data = quartersOf(sendYear)
    .filter(p => qs.includes(p.name))
    .map(p => ({
      year: p.year, yearName: yearNames[p.year] || '', name: p.name,
      courses: p.courses.map(({ id, day, period, name, teacher, room, colorIdx }) =>
        ({ id, day, period, name, teacher, room, colorIdx })),
    }));
  const results = await Promise.allSettled(targets.map(to => api('send', { body: { to, name, data } })));
  const okIds = targets.filter((_, i) => results[i].status === 'fulfilled');
  const ngIds = targets.filter(to => !okIds.includes(to));
  const label = ids => ids.map(to => names[to] || to).join('、');
  okIds.forEach(to => { contacts = [to, ...contacts.filter(x => x !== to)].slice(0, 30); });
  saveContacts();
  if (okIds.includes(typed)) $('toId').value = '';
  if (ngIds.length) setSendMsg(`${label(ngIds)} への送信に失敗しました`);
  else setSendMsg(`${label(okIds)} に ${yearLabel(sendYear)} ${qs.join('・')} を送信しました`, true);
  renderContacts();
  refreshExchange();
}
/* ----- 受信タブ(表示するだけ) ----- */
function renderInbox() {
  inboxView = null;
  $('receiveContent').innerHTML = inbox.length
    ? `<div class="receive-list">${inbox.map((m, i) => `
        <div class="receive-item" onclick="openInbox(${i})">
          <div>
            <div class="receive-sender">👤 ${esc(m.name || m.id)}</div>
            <div class="receive-date">${esc(m.id)} ・ ${esc(summarize(m.data))}</div>
          </div>
          <div class="receive-date">${esc(m.date)}</div>
        </div>`).join('')}</div>`
    : '<p class="share-empty">受信した時間割はありません</p>';
}
/** 「2026年度 1Q 2Q / 2025年度 3Q」のような要約(送り主が付けた年度名があればそれを使う) */
function summarize(data) {
  const byYear = {};
  data.forEach(q => (byYear[q.year] ||= { label: q.yearName || `${q.year}年度`, qs: [] }).qs.push(q.name));
  return Object.values(byYear).map(y => `${y.label} ${y.qs.join(' ')}`).join(' / ');
}
const qKey = q => `${q.year}-${q.name}`;
function openInbox(i) {
  inboxView = { index: i, key: inbox[i].data[0] && qKey(inbox[i].data[0]) };
  renderInboxView();
}
function showInboxQ(key) {
  inboxView.key = key;
  renderInboxView();
}
function renderInboxView() {
  const m = inbox[inboxView.index];
  const q = m.data.find(x => qKey(x) === inboxView.key);
  $('receiveContent').innerHTML = `
    <button class="btn btn-ghost" style="margin-bottom:10px;" onclick="renderInbox()">← 送信者一覧に戻る</button>
    <div class="receive-sender" style="font-size:16px;">${esc(m.name || m.id)} さんの時間割</div>
    <div class="chips">${chips(m.data.map(x =>
      [`${esc(x.yearName || x.year + '年度')} ${esc(x.name)}`, qKey(x) === inboxView.key, `showInboxQ('${esc(qKey(x))}')`]))}</div>
    <div style="margin-top:12px;">${q ? previewGridHtml(q.courses || []) : ''}</div>`;
}
/** 表の読み取り専用プレビュー(.preview-grid を使用) */
function previewGridHtml(list) {
  const head = DAYS.map(d => `<div class="p-day-head">${d}</div>`).join('');
  const rows = PERIODS.map((p, r) => {
    const cells = DAYS.map(day => {
      const c = list.find(x => x.day === day && x.period === p.id);
      if (!c) return `<div class="p-cell ${zebra(r)}"></div>`;
      const room = c.room ? `<div class="c-room">${esc(c.room)}</div>` : '';
      return `<div class="p-cell ${zebra(r)}" style="background:${bgOf(c)}"><div class="c-name">${esc(c.name)}</div>${room}</div>`;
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

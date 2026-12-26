// URL のフラグメントはサーバーへ送られない。ログインの前にタブ内に退避する。
function takeShareCode() {
  const match = /^#receive\/([a-z2-9]{5}-?[a-z2-9]{5})$/i.exec(location.hash);
  if (!match) return false;
  history.replaceState(null, "", location.pathname + location.search + "#receive");
  sessionStorage.setItem("transfer-code", match[1]);
  return true;
}

const incomingShare = takeShareCode();

if (document.body.hasAttribute("data-login-required")) {
  location.replace("/UI/Login/Login.php" + (incomingShare ? "?next=receive" : ""));
} else {
  initializeHome();
}

function initializeHome() {
  const buttons = document.querySelectorAll("nav > button");
  const content = document.getElementById("content");
  const home = document.getElementById("home");
  const frames = {};

  // 画面ID（URL の # に残す値）。src/auth.php の APP_SCREENS と合わせる
  const SCREENS = [...buttons].map(button => button.dataset.screen).filter(Boolean);

  // 初めて開く画面なら、作成して保存する
  function loadFrame(button) {
    const src = button.dataset.src;
    if (!frames[src]) {
      const iframe = document.createElement("iframe");
      iframe.src = src;
      iframe.title = button.textContent;
      iframe.hidden = true;
      frames[src] = iframe;
      content.append(iframe);
    }
    return frames[src];
  }

  const buttonOf = screen => [...buttons].find(button => button.dataset.screen === screen);
  const showToday = initializeToday({
    open: screen => showScreen(buttonOf(screen)),
    load: screen => loadFrame(buttonOf(screen)),
  });

  function showScreen(button) {
    const src = button.dataset.src;

    // 選択したボタンを強調する
    buttons.forEach(otherButton => {
      otherButton.classList.toggle("active", otherButton === button ||
        (button.dataset.screen === "receive" && otherButton.dataset.screen === "transfer"));
    });

    if (src && frames[src] && button.hasAttribute("data-reload")) {
      frames[src].src = src;
    } else if (src) {
      loadFrame(button);
    } else {
      showToday(); // Home を開くたびに、授業と預けものを読み直す
    }

    // Homeと各画面の表示を切り替える
    home.hidden = Boolean(src);

    for (const frameSrc in frames) {
      frames[frameSrc].hidden = frameSrc !== src;
    }

    // 今の画面を # に残し、再読み込みやログイン後に同じ画面へ戻れるようにする。
    // 履歴は増やさない（iframe の中の戻る操作と混ざらないように）
    const hash = button.dataset.screen ? `#${button.dataset.screen}` : "";
    if (location.hash !== hash) {
      history.replaceState(null, "", location.pathname + location.search + hash);
    }
  }

  buttons.forEach(button => {
    button.onclick = () => showScreen(button);
  });

  // # の画面ID が一覧にあればその画面を、なければ Home を開く
  // 画面ID は英小文字だけなので、デコードせずにそのまま一覧と照合する（不正な % でも止まらない）
  const screen = location.hash.slice(1);
  const first = SCREENS.includes(screen)
    ? buttonOf(screen)
    : buttons[0];
  showScreen(first);

  window.addEventListener("hashchange", () => {
    if (!takeShareCode()) return;
    const receiveButton = buttonOf("receive");
    const src = receiveButton.dataset.src;
    if (frames[src]) frames[src].src = src;
    showScreen(receiveButton);
  });

  window.addEventListener("transfer:open", (event) => {
    if (event.detail !== "transfer" && event.detail !== "receive") return;
    const button = buttonOf(event.detail);
    showScreen(button);
    if (event.detail === "transfer") {
      frames[button.dataset.src].contentWindow.dispatchEvent(new Event("transfer:memo"));
    }
  });
}

/* -------------------------------------------------------------
   Home の中身：今日の授業、休憩タイマー、もうすぐ消える預けもの、近道
   open(画面ID) はその画面を開き、load(画面ID) は表示せずに読み込む。
   返す関数を呼ぶと、授業と預けものを読み直す
------------------------------------------------------------- */
function initializeToday({ open, load }) {
  const $ = id => document.getElementById(id);
  const DAY_NAMES = ["日", "月", "火", "水", "木", "金", "土"];
  // 時限の時刻。timetable.js の PERIODS と同じ値にする
  const PERIODS = [["9:00", "10:40"], ["10:55", "12:35"], ["13:25", "15:05"], ["15:20", "17:00"], ["17:15", "18:55"], ["19:05", "20:45"]];
  const TIMER_KEY = "relax:timer"; // relax.js が残り時間を保存している場所
  const BREAK_SECONDS = 300; // 「5分休む」の長さ
  const HOUR = 3600000;

  let timetable = null; // 時間割 API の返り値。読み込む前と、失敗したときは null
  let failed = false;

  document.querySelectorAll("[data-open]").forEach(button => {
    button.onclick = () => open(button.dataset.open);
  });

  function element(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    node.textContent = text;
    return node;
  }

  /* 今日の授業。1限から6限までを並べる */
  const minutesOf = time => {
    const [hour, minute] = time.split(":").map(Number);
    return hour * 60 + minute;
  };
  const lengthOf = minutes => {
    const hours = Math.floor(minutes / 60);
    const rest = minutes % 60;
    return (hours ? `${hours}時間` : "") + (rest || !hours ? `${rest}分` : "");
  };

  function statusOf(today, next, now) {
    if (!today.length) return "今日の授業はありません";
    if (!next) return "今日の授業は終わりました";
    const [start, end] = PERIODS[next.period - 1].map(minutesOf);
    return now < start ? `次の授業まで、あと${lengthOf(start - now)}` : `授業中です。終わるまで、あと${lengthOf(end - now)}`;
  }

  function showClasses() {
    const date = new Date();
    const now = date.getHours() * 60 + date.getMinutes();
    const isOver = period => minutesOf(PERIODS[period - 1][1]) <= now;
    const current = timetable?.current;

    $("today").textContent = `${date.getMonth() + 1}月${date.getDate()}日（${DAY_NAMES[date.getDay()]}）`;
    $("class-retry").hidden = !failed;
    $("class-guide").hidden = current !== null;
    if (!current) {
      $("class-status").textContent = timetable ? "" : failed ? "授業を読み込めませんでした。" : "読み込んでいます…";
      $("classes").replaceChildren();
      return;
    }

    const today = timetable.courses
      .filter(c => c.year === current.year && c.quarter === current.quarter && c.day === date.getDay())
      .sort((a, b) => a.period - b.period);
    const next = today.find(c => !isOver(c.period)); // 授業中の授業も含む
    $("class-status").textContent = statusOf(today, next, now);

    const here = PERIODS.findIndex((_, i) => !isOver(i + 1)) + 1; // 今の時限か、次に始まる時限
    $("classes").replaceChildren(...PERIODS.map(([start, end], i) => {
      const period = i + 1;
      const course = today.find(c => c.period === period);
      const row = element("li", "", "");
      row.classList.toggle("past", isOver(period));
      row.classList.toggle("next", Boolean(course) && course === next);
      if (period === here) row.dataset.now = `いま ${date.getHours()}:${String(date.getMinutes()).padStart(2, "0")}`;
      row.append(element("b", "", `${period}限`), element("span", "time", `${start}〜${end}`));
      if (course) row.append(element("strong", "", course.name), element("span", "room", course.room));
      return row;
    }));
  }

  async function loadClasses() {
    try {
      timetable = await apiFetch("../TimeTable/personal.php");
      failed = false;
    } catch {
      timetable = null;
      failed = true;
    }
    showClasses();
  }
  $("class-retry").firstElementChild.onclick = loadClasses;

  /* もうすぐ消える預けもの。消えるのが早い順に3つ */
  async function loadItems() {
    let items;
    try {
      items = await apiFetch("../Data_Transfer/items.php");
    } catch {
      $("items").replaceChildren();
      $("items-note").textContent = "預けものを読み込めませんでした。";
      return;
    }
    $("items-note").textContent = items.length ? "" : "預けているものはありません";
    items.sort((a, b) => new Date(a.expiresAt) - new Date(b.expiresAt));
    $("items").replaceChildren(...items.slice(0, 3).map(item => {
      const hours = (new Date(item.expiresAt) - Date.now()) / HOUR;
      const button = document.createElement("button");
      button.type = "button";
      button.onclick = () => open("transfer");
      button.append(
        element("span", "name", item.name ?? item.text.trim().slice(0, 60)),
        element("span", hours < 48 ? "left soon" : "left", hours >= 24 ? `あと${Math.floor(hours / 24)}日` : `あと${Math.max(1, Math.ceil(hours))}時間`),
      );
      const row = document.createElement("li");
      row.append(button);
      return row;
    }));
  }

  /* 休憩タイマー。残り時間は休憩の画面と同じ保存場所を読み書きする。
     書き込むと、開いてある休憩の画面にも storage イベントで伝わる */
  function readTimer() {
    try {
      const timer = JSON.parse(localStorage.getItem(TIMER_KEY));
      if (!timer || !(timer.totalSeconds > 0)) return null;
      const total = timer.totalSeconds * 1000;
      const running = Number.isFinite(timer.endAt);
      const left = running ? timer.endAt - Date.now() : timer.pausedMs;
      // 動いているときと、途中で止めたときだけ出す
      if (!(left > 0) || (!running && left >= total)) return null;
      return { totalSeconds: timer.totalSeconds, total, running, left };
    } catch {
      return null;
    }
  }

  function writeTimer(totalSeconds, pausedMs, endAt) {
    try {
      localStorage.setItem(TIMER_KEY, JSON.stringify({ totalSeconds, pausedMs, endAt }));
    } catch { /* 保存できないブラウザでは、休憩の画面で操作してもらう */ }
    showTimer();
  }

  function showTimer() {
    const timer = readTimer();
    const seconds = timer ? Math.ceil(timer.left / 1000) : BREAK_SECONDS;
    $("timer-left").textContent = `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
    $("timer-ring").style.setProperty("--left", timer ? Math.min(1, timer.left / timer.total) : 0);
    $("timer-state").textContent = !timer ? "動いていません" : timer.running ? "動いています" : "止めています";
    $("timer-main").textContent = !timer ? `${BREAK_SECONDS / 60}分休む` : timer.running ? "一時停止" : "再開";
  }

  $("timer-main").onclick = () => {
    const timer = readTimer();
    if (timer?.running) return writeTimer(timer.totalSeconds, timer.left, null);
    if (timer) {
      writeTimer(timer.totalSeconds, timer.left, Date.now() + timer.left);
      load("relax"); // 終わりの音は休憩の画面が鳴らすので、読み込んでおく
    } else {
      writeTimer(BREAK_SECONDS, BREAK_SECONDS * 1000, Date.now() + BREAK_SECONDS * 1000);
      open("relax");
    }
  };

  /* 近道 */
  $("go-text").onclick = () => {
    open("transfer");
    const frame = load("transfer");
    const focus = () => frame.contentDocument?.getElementById("transfer-text")?.focus();
    focus();
    frame.addEventListener("load", focus, { once: true });
  };

  window.addEventListener("storage", showTimer);
  setInterval(showTimer, 250);
  setInterval(showClasses, 15000);
  showTimer();
  if (readTimer()?.running) load("relax");

  return () => {
    showClasses();
    loadClasses();
    loadItems();
  };
}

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
  const buttons = document.querySelectorAll("nav button");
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

  /* 今日の授業 */
  // 暗い色の授業は文字を白にする。timetable.js の isDark と同じ計算
  const isDark = color => {
    const n = parseInt(color.slice(1), 16);
    return 0.299 * (n >> 16) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255) < 140;
  };
  const minutesOf = time => {
    const [hour, minute] = time.split(":").map(Number);
    return hour * 60 + minute;
  };
  const lengthOf = minutes => {
    const hours = Math.floor(minutes / 60);
    const rest = minutes % 60;
    return (hours ? `${hours}時間` : "") + (rest || !hours ? `${rest}分` : "");
  };

  function showClasses() {
    const date = new Date();
    const now = date.getHours() * 60 + date.getMinutes();
    $("today").textContent = `${date.getMonth() + 1}月${date.getDate()}日（${DAY_NAMES[date.getDay()]}）`;
    $("class-retry").hidden = !failed;
    if (!timetable) {
      $("class-status").textContent = failed ? "授業を読み込めませんでした。" : "読み込んでいます…";
      $("classes").replaceChildren();
      $("class-guide").hidden = true;
      return;
    }

    const current = timetable.current;
    $("class-guide").hidden = current !== null;
    const today = current === null ? [] : timetable.courses
      .filter(c => c.year === current.year && c.quarter === current.quarter && c.day === date.getDay())
      .sort((a, b) => a.period - b.period);
    const next = today.find(c => now < minutesOf(PERIODS[c.period - 1][1])); // 授業中の授業も含む

    let status = "";
    if (current !== null) {
      if (!today.length) status = "今日の授業はありません";
      else if (!next) status = "今日の授業は終わりました";
      else {
        const [start, end] = PERIODS[next.period - 1].map(minutesOf);
        status = now < start ? `次の授業まで、あと${lengthOf(start - now)}` : `授業中です。終わるまで、あと${lengthOf(end - now)}`;
      }
    }
    $("class-status").textContent = status;

    const rows = today.map(course => {
      const [start, end] = PERIODS[course.period - 1];
      const item = document.createElement("li");
      item.className = course === next ? "now" : minutesOf(end) <= now ? "past" : "";
      item.style.setProperty("--course", course.color);
      const time = element("span", isDark(course.color) ? "time dark" : "time", "");
      time.append(element("b", "", `${course.period}限`), element("span", "", `${start}–${end}`));
      const text = element("div", "", "");
      text.append(element("strong", "", course.name), element("span", "room", course.room));
      item.append(time, text);
      return item;
    });
    // 授業と授業の間なら、今の時刻をその位置に入れる
    if (next && now < minutesOf(PERIODS[next.period - 1][0])) {
      rows.splice(today.indexOf(next), 0, element("li", "clock", `いま ${date.getHours()}:${String(date.getMinutes()).padStart(2, "0")}`));
    }
    $("classes").replaceChildren(...rows);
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
  $("class-retry").onclick = loadClasses;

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
    $("timer-on").hidden = !timer;
    $("timer-idle").hidden = Boolean(timer);
    if (!timer) return;
    const seconds = Math.ceil(timer.left / 1000);
    $("timer-left").textContent = [Math.floor(seconds / 60), seconds % 60].map(n => String(n).padStart(2, "0")).join(":");
    $("timer-ring").style.setProperty("--left", Math.min(1, timer.left / timer.total));
    $("timer-toggle").textContent = timer.running ? "一時停止" : "再開";
  }

  $("timer-toggle").onclick = () => {
    const timer = readTimer();
    if (!timer) return showTimer();
    if (timer.running) return writeTimer(timer.totalSeconds, timer.left, null);
    writeTimer(timer.totalSeconds, timer.left, Date.now() + timer.left);
    load("relax"); // 終わりの音は休憩の画面が鳴らすので、読み込んでおく
  };

  /* 近道 */
  $("go-rest").onclick = () => {
    // 途中のタイマーがあれば、消さずに休憩の画面を開く
    if (!readTimer()) writeTimer(300, 300000, Date.now() + 300000);
    open("relax");
  };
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

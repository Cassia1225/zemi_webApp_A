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

  function showScreen(button) {
    const src = button.dataset.src;

    // 選択したボタンを強調する
    buttons.forEach(otherButton => {
      otherButton.classList.toggle("active", otherButton === button ||
        (button.dataset.screen === "receive" && otherButton.dataset.screen === "transfer"));
    });

    // 初めて開く画面なら、作成して保存する
    if (src && !frames[src]) {
      const iframe = document.createElement("iframe");
      iframe.src = src;
      iframe.title = button.textContent;
      frames[src] = iframe;
      content.append(iframe);
    } else if (src && button.hasAttribute("data-reload")) {
      frames[src].src = src;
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
    ? [...buttons].find(button => button.dataset.screen === screen)
    : buttons[0];
  showScreen(first);

  window.addEventListener("hashchange", () => {
    if (!takeShareCode()) return;
    const receiveButton = [...buttons].find(button => button.dataset.screen === "receive");
    const src = receiveButton.dataset.src;
    if (frames[src]) frames[src].src = src;
    showScreen(receiveButton);
  });

  window.addEventListener("transfer:open", (event) => {
    if (event.detail !== "transfer" && event.detail !== "receive") return;
    const button = [...buttons].find(candidate => candidate.dataset.screen === event.detail);
    showScreen(button);
    if (event.detail === "transfer") {
      frames[button.dataset.src].contentWindow.dispatchEvent(new Event("transfer:memo"));
    }
  });
}

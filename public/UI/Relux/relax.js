/* -------------------------------------------------------------
1. MP3音源の再生・停止・音量変更
------------------------------------------------------------- */
const musicSelect = document.getElementById('music-select');
const playBtn = document.getElementById('play-btn');
const volumeSlider = document.getElementById('volume-slider');
const bgmPlayer = document.getElementById('bgm-player');

function playMusic() {
    bgmPlayer.src = musicSelect.value;
    bgmPlayer.volume = volumeSlider.value;
    bgmPlayer.play().catch(() => {}); // 再生できない曲は下の error で止める
    playBtn.textContent = '一時停止';
}

function stopMusic() {
    bgmPlayer.pause();
    playBtn.textContent = '再生';
}

playBtn.addEventListener('click', () => (bgmPlayer.paused ? playMusic() : stopMusic()));
// 流しているときに曲を選んだら、その曲に替える
musicSelect.addEventListener('change', () => { if (!bgmPlayer.paused) playMusic(); });
bgmPlayer.addEventListener('error', stopMusic);
volumeSlider.addEventListener('input', () => { bgmPlayer.volume = volumeSlider.value; });

/* -------------------------------------------------------------
2. 休憩時間タイマー
   残り時間は「終了予定時刻 − 今」で計算する。1秒ずつ減らす方式だと、
   画面を切り替えて裏に回ったときにタイマーが遅れるため。
   状態は localStorage に保存し、再読み込みしても続きから表示する。
   別のタブで操作したときは storage イベントで同じ状態にそろえる。
------------------------------------------------------------- */
const TIMER_KEY = 'relax:timer';
let totalSeconds = 0;       // 設定した時間
let pausedMs = 0;           // 止めているときの残り時間（ミリ秒。表示のときだけ秒に丸める）
let endAt = null;           // 動いているときの終了予定時刻（ミリ秒）。止めているときは null
let tickTimer = null;
let audioCtx = null;        // 終了音用（フォールバック）。利用者の操作の中で作らないと鳴らないブラウザがある

const timerDisplay = document.getElementById('timer-display');
const timerRing = document.getElementById('timer-ring');
const timerMinutes = document.getElementById('timer-minutes');
const customTime = document.getElementById('custom-time');
const timerStartBtn = document.getElementById('timer-start-btn');
const soundBtn = document.getElementById('timer-sound-btn');
const alarmSelect = document.getElementById('alarm-select');
const alarmPlayer = document.getElementById('alarm-player');
const alarmTestBtn = document.getElementById('alarm-test-btn');

function remainingMs() {
    if (endAt === null) return pausedMs;
    return Math.max(0, endAt - Date.now());
}

function saveTimer() {
    try {
        localStorage.setItem(TIMER_KEY, JSON.stringify({ totalSeconds, pausedMs, endAt }));
    } catch (e) { /* 保存できなくてもタイマーは動かす */ }
}

function loadSaved() {
    try {
        const saved = JSON.parse(localStorage.getItem(TIMER_KEY));
        if (!saved || !Number.isFinite(saved.totalSeconds) || saved.totalSeconds <= 0) return null;
        let ms = saved.totalSeconds * 1000;
        if (Number.isFinite(saved.pausedMs)) ms = saved.pausedMs;
        else if (Number.isFinite(saved.pausedSeconds)) ms = saved.pausedSeconds * 1000; // 前の版の保存形式
        return { totalSeconds: saved.totalSeconds, pausedMs: ms, endAt: Number.isFinite(saved.endAt) ? saved.endAt : null };
    } catch (e) {
        return null; // 壊れた保存内容は無視する
    }
}

function updateDisplay() {
    const left = Math.ceil(remainingMs() / 1000);
    timerDisplay.textContent = `${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}`;
    // 円の色が付いた所が残り時間（parts.css の .ring）
    timerRing.style.setProperty('--left', totalSeconds ? Math.min(1, remainingMs() / (totalSeconds * 1000)) : 0);
    timerStartBtn.textContent = endAt !== null ? '一時停止' : pausedMs > 0 && pausedMs < totalSeconds * 1000 ? '再開' : 'スタート';
    // 動いているのに音を有効にできていないときだけ、有効にするボタンを出す
    soundBtn.hidden = !(endAt !== null && !audioReady());
}

/** 設定した時間に当たるボタンか選択肢を、選んだ見た目にする */
function showMinutes() {
    const minutes = String(totalSeconds / 60);
    timerMinutes.querySelectorAll('button').forEach(button => {
        button.classList.toggle('on', button.dataset.minutes === minutes);
    });
    customTime.value = minutes;
    customTime.classList.toggle('on', customTime.selectedIndex > 0);
    if (customTime.selectedIndex < 0) customTime.value = '';
}

function tick() {
    if (endAt !== null && remainingMs() <= 0) {
        // 別のタブが同じタイマーを先に終わらせていたら、こちらでは鳴らさない。
        // 別のタブが新しいタイマーを始めていたら、それを上書きしない
        const saved = loadSaved();
        const mine = saved !== null && saved.endAt === endAt;
        stopTicking();
        endAt = null;
        pausedMs = 0;
        if (mine) {
            saveTimer();
            playAlarm();
        }
    }
    updateDisplay();
}

function startTicking() {
    stopTicking();
    tickTimer = setInterval(tick, 250);
}

function stopTicking() {
    clearInterval(tickTimer);
    tickTimer = null;
}

function setTimer(minutes) {
    stopTicking();
    stopAlarm();
    totalSeconds = minutes * 60;
    pausedMs = totalSeconds * 1000;
    endAt = null;
    saveTimer();
    showMinutes();
    updateDisplay();
}

function toggleTimer() {
    unlockAudio();
    if (endAt !== null) pauseTimer();
    else startTimer();
}

function startTimer() {
    if (endAt !== null || pausedMs <= 0) return;
    stopAlarm();
    endAt = Date.now() + pausedMs;
    saveTimer();
    startTicking();
    updateDisplay();
}

function pauseTimer() {
    if (endAt === null) return;
    pausedMs = remainingMs();
    endAt = null;
    stopTicking();
    saveTimer();
    updateDisplay();
}

function resetTimer() {
    stopTicking();
    stopAlarm();
    endAt = null;
    pausedMs = totalSeconds * 1000;
    saveTimer();
    updateDisplay();
}

function stopAlarm() {
    alarmPlayer.pause();
    alarmPlayer.currentTime = 0;
}

function audioReady() {
    return audioCtx !== null && audioCtx.state === 'running';
}

/** 利用者の操作（クリック・キー入力）の中で呼び、終了音を鳴らせるようにする */
function unlockAudio() {
    try {
        if (audioCtx === null) audioCtx = new (window.AudioContext || window.webkitAudioContext)();
        if (audioCtx.state === 'suspended') audioCtx.resume().then(updateDisplay, () => {});
    } catch (e) { /* 音を鳴らせない環境では表示だけ */ }
    updateDisplay();
}

/** 終了の合図。選択されたMP3を再生し、再生できない場合はブラウザの電子音にフォールバック */
function playAlarm() {
    alarmPlayer.src = alarmSelect.value;
    alarmPlayer.play().catch(playBeepFallback);
}

/** フォールバック用：ブラウザで短い音を3回鳴らす */
function playBeepFallback() {
    try {
        if (audioCtx === null) audioCtx = new (window.AudioContext || window.webkitAudioContext)();
        const ctx = audioCtx;
        [0, 0.4, 0.8].forEach(offset => {
            const osc = ctx.createOscillator();
            const gain = ctx.createGain();
            osc.frequency.value = 880;
            gain.gain.setValueAtTime(0.2, ctx.currentTime + offset);
            gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + offset + 0.3);
            osc.connect(gain).connect(ctx.destination);
            osc.start(ctx.currentTime + offset);
            osc.stop(ctx.currentTime + offset + 0.3);
        });
    } catch (e) { /* 音を鳴らせない環境では表示だけ */ }
}

/** 保存していた状態を使う。終了予定を過ぎていたら「終わった」として扱い、音は鳴らさない */
function applySaved(saved) {
    stopTicking();
    totalSeconds = saved.totalSeconds;
    pausedMs = saved.pausedMs;
    endAt = saved.endAt;
    if (endAt !== null && endAt <= Date.now()) {
        endAt = null;
        pausedMs = 0;
        saveTimer();
    }
    if (endAt !== null) startTicking();
    showMinutes();
    updateDisplay();
}

timerMinutes.addEventListener('click', event => {
    if (event.target.dataset.minutes) setTimer(Number(event.target.dataset.minutes));
});
customTime.addEventListener('change', () => setTimer(Number(customTime.value)));
timerStartBtn.addEventListener('click', toggleTimer);
document.getElementById('timer-reset-btn').addEventListener('click', resetTimer);
alarmTestBtn.addEventListener('click', () => {
    unlockAudio();
    playAlarm();
});

// 別のタブで開始・停止・リセットしたら、このタブも同じ状態にする
window.addEventListener('storage', (e) => {
    if (e.key !== TIMER_KEY) return;
    const saved = loadSaved();
    if (saved) applySaved(saved);
});

// 画面のどこかを一度操作すれば、終了音を鳴らせるようにする
document.addEventListener('pointerdown', unlockAudio, { once: true });
document.addEventListener('keydown', unlockAudio, { once: true });
soundBtn.addEventListener('click', unlockAudio);

/* -------------------------------------------------------------
3. メモ
------------------------------------------------------------- */
const memoInput = document.getElementById('memo-input');
document.getElementById('clear-memo-btn').addEventListener('click', () => { memoInput.value = ''; });
document.getElementById('send-memo-btn').addEventListener('click', () => {
    sessionStorage.setItem('transfer-memo', memoInput.value);
    window.parent.dispatchEvent(new CustomEvent('transfer:open', { detail: 'transfer' }));
});

// 保存していた状態を戻す。なければ3分にする
const savedTimer = loadSaved();
if (savedTimer) applySaved(savedTimer);
else setTimer(3);

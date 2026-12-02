/* -------------------------------------------------------------
   1. MP3音源の再生・停止・音量変更
------------------------------------------------------------- */
const musicSelect = document.getElementById('music-select');
const playBtn = document.getElementById('play-btn');
const volumeContainer = document.getElementById('volume-container');
const volumeSlider = document.getElementById('volume-slider');
const bgmPlayer = document.getElementById('bgm-player');

// ドロップダウン選択時の処理
musicSelect.addEventListener('change', () => {
    if (musicSelect.value === 'none') {
        stopSound();
        volumeContainer.style.display = 'none';
    } else {
        volumeContainer.style.display = 'block';
        bgmPlayer.src = musicSelect.value; // 選択されたMP3ファイルをセット
        if (!bgmPlayer.paused) {
            bgmPlayer.play();
        }
    }
});

// 再生/一時停止ボタンの処理
playBtn.addEventListener('click', () => {
    if (musicSelect.value === 'none') {
        alert('リラックスミュージックを選択してください。');
        return;
    }
    if (bgmPlayer.paused) {
        playSound();
    } else {
        stopSound();
    }
});

// 音量スライダーの処理
volumeSlider.addEventListener('input', (e) => {
    bgmPlayer.volume = e.target.value;
});

function playSound() {
    if (musicSelect.value !== 'none') {
        bgmPlayer.src = musicSelect.value;
        bgmPlayer.volume = volumeSlider.value;
        bgmPlayer.play();
        playBtn.textContent = '一時停止';
    }
}

function stopSound() {
    bgmPlayer.pause();
    playBtn.textContent = '再生';
}

/* -------------------------------------------------------------
   2. 休憩時間タイマー
   残り時間は「終了予定時刻 − 今」で計算する。1秒ずつ減らす方式だと、
   画面を切り替えて裏に回ったときにタイマーが遅れるため。
   状態は localStorage に保存し、再読み込みしても続きから表示する。
------------------------------------------------------------- */
const TIMER_KEY = 'relax:timer';
let totalSeconds = 0;       // 設定した時間
let pausedSeconds = 0;      // 止めているときの残り時間
let endAt = null;           // 動いているときの終了予定時刻（ミリ秒）。止めているときは null
let tickTimer = null;

const timerDisplay = document.getElementById('timer-display');
const timerStartBtn = document.getElementById('timer-start-btn');

function remainingSeconds() {
    if (endAt === null) return pausedSeconds;
    return Math.max(0, Math.ceil((endAt - Date.now()) / 1000));
}

function saveTimer() {
    try {
        localStorage.setItem(TIMER_KEY, JSON.stringify({ totalSeconds, pausedSeconds, endAt }));
    } catch (e) { /* 保存できなくてもタイマーは動かす */ }
}

function updateDisplay() {
    const left = remainingSeconds();
    const mins = Math.floor(left / 60);
    const secs = left % 60;
    timerDisplay.textContent = `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
    timerStartBtn.textContent = endAt === null ? 'スタート' : '一時停止';
}

function tick() {
    updateDisplay();
    if (endAt !== null && remainingSeconds() <= 0) {
        stopTicking();
        endAt = null;
        pausedSeconds = 0;
        saveTimer();
        updateDisplay();
        playAlarm();
    }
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
    totalSeconds = minutes * 60;
    pausedSeconds = totalSeconds;
    endAt = null;
    document.getElementById('custom-time').value = '';
    saveTimer();
    updateDisplay();
}

function setCustomTimer(minutes) {
    if (!minutes) return;
    setTimer(parseInt(minutes, 10));
}

function toggleTimer() {
    if (endAt !== null) pauseTimer();
    else startTimer();
}

function startTimer() {
    if (endAt !== null || pausedSeconds <= 0) return;
    endAt = Date.now() + pausedSeconds * 1000;
    saveTimer();
    startTicking();
    updateDisplay();
}

function pauseTimer() {
    if (endAt === null) return;
    pausedSeconds = remainingSeconds();
    endAt = null;
    stopTicking();
    saveTimer();
    updateDisplay();
}

function resetTimer() {
    stopTicking();
    endAt = null;
    pausedSeconds = totalSeconds;
    saveTimer();
    updateDisplay();
}

/** 終了の合図。音声ファイルを使わず、ブラウザで短い音を3回鳴らす */
function playAlarm() {
    try {
        const ctx = new (window.AudioContext || window.webkitAudioContext)();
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

/** 保存していた状態を戻す。なければ3分にする */
function restoreTimer() {
    try {
        const saved = JSON.parse(localStorage.getItem(TIMER_KEY));
        if (saved && Number.isFinite(saved.totalSeconds) && saved.totalSeconds > 0) {
            totalSeconds = saved.totalSeconds;
            pausedSeconds = Number.isFinite(saved.pausedSeconds) ? saved.pausedSeconds : totalSeconds;
            endAt = Number.isFinite(saved.endAt) ? saved.endAt : null;
            updateDisplay();
            if (endAt !== null) startTicking();
            return;
        }
    } catch (e) { /* 壊れた保存内容は無視する */ }
    setTimer(3);
}

/* -------------------------------------------------------------
   3. メモ消去処理
------------------------------------------------------------- */
function purgeMemo() {
    document.getElementById('memo-input').value = '';
}

window.onload = () => {
    restoreTimer();
};
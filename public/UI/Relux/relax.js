/* -------------------------------------------------------------
1. MP3音源の再生・停止・音量変更
------------------------------------------------------------- */
const musicSelect = document.getElementById('music-select');
const playBtn = document.getElementById('play-btn');
const volumeContainer = document.getElementById('volume-container');
const volumeSlider = document.getElementById('volume-slider');
const bgmPlayer = document.getElementById('bgm-player');

musicSelect.addEventListener('change', () => {
    if (musicSelect.value === 'none') {
        stopSound();
        volumeContainer.style.display = 'none';
    } else {
        volumeContainer.style.display = 'block';
        bgmPlayer.src = musicSelect.value;
        if (!bgmPlayer.paused) {
            bgmPlayer.play();
        }
    }
});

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
2. 休憩時間タイマー & アラーム音制御
------------------------------------------------------------- */
let timerInterval = null;
let totalSeconds = 0;
let remainingSeconds = 0;
let isTimerRunning = false;

const timerDisplay = document.getElementById('timer-display');
const timerStartBtn = document.getElementById('timer-start-btn');
const alarmSelect = document.getElementById('alarm-select');
const alarmPlayer = document.getElementById('alarm-player');

// アラーム変更時にセットし直す
alarmSelect.addEventListener('change', () => {
    stopAlarm();
    if (alarmSelect.value !== 'none') {
        alarmPlayer.src = alarmSelect.value;
    }
});

// アラームを鳴らす
function playAlarm() {
    if (alarmSelect.value === 'none') return;
    alarmPlayer.src = alarmSelect.value;
    alarmPlayer.currentTime = 0;
    alarmPlayer.play().catch(err => {
        console.warn('アラームの再生に失敗しました:', err);
    });
}

// アラームを止める
function stopAlarm() {
    alarmPlayer.pause();
    alarmPlayer.currentTime = 0;
}

// 試聴ボタン
function previewAlarm() {
    if (alarmSelect.value === 'none') {
        alert('アラーム音が「なし」に設定されています。');
        return;
    }
    if (!alarmPlayer.paused) {
        stopAlarm();
    } else {
        playAlarm();
    }
}

function updateDisplay() {
    const mins = Math.floor(remainingSeconds / 60);
    const secs = remainingSeconds % 60;
    timerDisplay.textContent = `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

function setTimer(minutes) {
    pauseTimer();
    stopAlarm();
    totalSeconds = minutes * 60;
    remainingSeconds = totalSeconds;
    document.getElementById('custom-time').value = "";
    updateDisplay();
}

function setCustomTimer(minutes) {
    if (!minutes) return;
    setTimer(parseInt(minutes));
}

function toggleTimer() {
    if (remainingSeconds <= 0) return;
    if (isTimerRunning) {
        pauseTimer();
    } else {
        startTimer();
    }
}

function startTimer() {
    if (isTimerRunning || remainingSeconds <= 0) return;
    stopAlarm();

    // スタート押下時に選択中のアラーム音源を事前読み込み（自動再生制限の回避）
    if (alarmSelect.value !== 'none') {
        alarmPlayer.src = alarmSelect.value;
        alarmPlayer.load();
    }

    isTimerRunning = true;
    timerStartBtn.textContent = '一時停止';

    timerInterval = setInterval(() => {
        remainingSeconds--;
        updateDisplay();

        if (remainingSeconds <= 0) {
            pauseTimer();
            playAlarm();
        }
    }, 1000);
}

function pauseTimer() {
    isTimerRunning = false;
    clearInterval(timerInterval);
    timerStartBtn.textContent = 'スタート';
}

function resetTimer() {
    pauseTimer();
    stopAlarm();
    remainingSeconds = totalSeconds;
    updateDisplay();
}

/* -------------------------------------------------------------
3. メモ消去処理
------------------------------------------------------------- */
function purgeMemo() {
    document.getElementById('memo-input').value = '';
}

window.onload = () => {
    setTimer(3);
};
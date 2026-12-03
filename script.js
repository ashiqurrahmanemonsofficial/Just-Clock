// --- Navigation & Tabs ---
const fab = document.getElementById('fab-btn');
const title = document.getElementById('screen-title');
const bottomNav = document.getElementById('bottom-nav');
const settingsScreen = document.getElementById('settings-screen');

function switchTab(tabId, navElement) {
    // Hide all screens
    document.querySelectorAll('.screen').forEach(screen => {
        screen.classList.remove('active');
    });
    
    // Show selected screen
    document.getElementById(tabId + '-screen').classList.add('active');
    
    // Update title
    title.innerText = tabId.charAt(0).toUpperCase() + tabId.slice(1);

    // Update bottom nav active state
    document.querySelectorAll('.nav-item').forEach(item => {
        item.classList.remove('active');
    });
    navElement.classList.add('active');

    // Handle FAB Animation (Hide on Widgets tab)
    if (tabId === 'widgets') {
        fab.classList.add('hidden');
    } else {
        fab.classList.remove('hidden');
    }

    // Haptic Feedback (Vibration)
    vibrate(20);
}

function openSettings() {
    document.querySelectorAll('.screen').forEach(s => s.classList.remove('active'));
    settingsScreen.classList.add('active');
    title.innerText = "Settings";
    fab.classList.add('hidden'); // Hide FAB in settings
    vibrate(20);
}

function closeSettings() {
    // Return to the first tab (Alarm)
    switchTab('alarm', document.querySelectorAll('.nav-item')[0]);
}

function addNewItem() {
    vibrate(50);
    // FAB press animation
    fab.style.transform = 'scale(0.9)';
    setTimeout(() => { fab.style.transform = 'scale(1)'; }, 100);
    alert("Add new item feature triggered!");
}

// --- Haptic Feedback (Vibration API) ---
function vibrate(ms) {
    const hapticToggle = document.getElementById('haptic-toggle');
    // Check if haptics is enabled in settings and if device supports vibrate
    if (hapticToggle && hapticToggle.checked && navigator.vibrate) {
        navigator.vibrate(ms);
    }
}

// --- Stopwatch Logic ---
let swInterval;
let swTime = 0;
let swRunning = false;

function formatTime(ms) {
    let minutes = Math.floor(ms / 60000);
    let seconds = Math.floor((ms % 60000) / 1000);
    let hundredths = Math.floor((ms % 1000) / 10);
    return `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}.${String(hundredths).padStart(2, '0')}`;
}

function toggleStopwatch() {
    vibrate(30);
    const btnIcon = document.querySelector('#sw-start span');
    if (swRunning) {
        clearInterval(swInterval);
        btnIcon.innerText = "play_arrow";
    } else {
        let startTime = Date.now() - swTime;
        swInterval = setInterval(() => {
            swTime = Date.now() - startTime;
            document.getElementById('stopwatch-display').innerText = formatTime(swTime);
        }, 10);
        btnIcon.innerText = "pause";
    }
    swRunning = !swRunning;
}

function resetStopwatch() {
    vibrate(30);
    clearInterval(swInterval);
    swTime = 0;
    swRunning = false;
    document.getElementById('stopwatch-display').innerText = "00:00.00";
    document.querySelector('#sw-start span').innerText = "play_arrow";
}

function lapStopwatch() {
    if (swRunning) vibrate(20);
}

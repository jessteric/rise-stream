const API_LARAVEL = 'http://localhost:8080/api/streaming';
const API_GO = 'http://localhost:8090/api/streams';
const WS_GO = 'ws://localhost:8090/api/chat/ws';

let currentRoute = null;
let currentStreamId = null;
let ws = null;
let hls = null;
let retryTimeout = null;


function escapeHtml(str) {
    if (!str) return '';
    return str.replace(/[&<>]/g, m => ({ '&':'&amp;', '<':'&lt;', '>':'&gt;' }[m]));
}

function getCsrfToken() {
    return document.querySelector('meta[name="csrf-token"]')?.getAttribute('content') || '';
}


async function renderHome() {
    const app = document.getElementById('app');
    app.innerHTML = '<div class="loader">Загрузка стримов...</div>';
    try {
        const res = await fetch(API_GO);
        const streams = await res.json();
        if (!streams.length) {
            app.innerHTML = '<div class="loader">Нет активных стримов. Зайдите позже.</div>';
            return;
        }
        app.innerHTML = `
            <h1>🎬 Активные трансляции</h1>
            <div class="streams-grid">
                ${streams.map(s => `
                    <div class="stream-card" data-stream-id="${s.id}" data-game-code="${s.gameCode}">
                        <div class="stream-title">${escapeHtml(s.title)}</div>
                        <div class="streamer-name">${escapeHtml(s.userName)}</div>
                        <div class="viewers">👁️ ${s.viewerCount} зрителей</div>
                    </div>
                `).join('')}
            </div>
        `;
        document.querySelectorAll('.stream-card').forEach(card => {
            card.addEventListener('click', () => {
                const streamId = card.getAttribute('data-stream-id');
                const gameCode = card.getAttribute('data-game-code');
                navigateTo(`/stream/${gameCode}/${streamId}`);
            });
        });
    } catch(e) {
        app.innerHTML = '<div class="loader">Ошибка загрузки стримов</div>';
        console.error(e);
    }
}

async function renderGames() {
    const app = document.getElementById('app');
    app.innerHTML = '<div class="loader">Загрузка игр...</div>';
    try {
        const res = await fetch(`${API_LARAVEL}/games`, {
            headers: { 'Accept': 'application/json', 'X-CSRF-TOKEN': getCsrfToken() },
            credentials: 'include'
        });
        const games = await res.json();
        if (!games.length) {
            app.innerHTML = '<div class="loader">Нет игр</div>';
            return;
        }
        app.innerHTML = `
            <h1>🎮 Каталог игр</h1>
            <div class="games-grid">
                ${games.map(g => `
                    <div class="game-card" data-code="${g.code}">
                        <div class="game-icon">🎮</div>
                        <div class="game-name">${escapeHtml(g.name)}</div>
                    </div>
                `).join('')}
            </div>
        `;
        document.querySelectorAll('.game-card').forEach(card => {
            card.addEventListener('click', () => {
                const code = card.getAttribute('data-code');
                navigateTo(`/game/${code}`);
            });
        });
    } catch(e) {
        app.innerHTML = '<div class="loader">Ошибка загрузки игр</div>';
        console.error(e);
    }
}

async function renderGame(gameCode) {
    const app = document.getElementById('app');
    app.innerHTML = '<div class="loader">Загрузка стримов...</div>';
    try {
        const url = `${API_GO}?game_code=${encodeURIComponent(gameCode)}`;
        const res = await fetch(url);
        const streams = await res.json();
        if (!streams.length) {
            app.innerHTML = `<h1>🎬 Стримы по игре ${gameCode}</h1><div class="loader">Нет активных стримов для этой игры</div>`;
            return;
        }
        app.innerHTML = `
            <h1>🎬 Стримы по игре ${escapeHtml(gameCode)}</h1>
            <div class="streams-grid">
                ${streams.map(s => `
                    <div class="stream-card" data-stream-id="${s.id}" data-game-code="${s.gameCode}">
                        <div class="stream-title">${escapeHtml(s.title)}</div>
                        <div class="streamer-name">${escapeHtml(s.userName)}</div>
                        <div class="viewers">👁️ ${s.viewerCount} зрителей</div>
                    </div>
                `).join('')}
            </div>
        `;
        document.querySelectorAll('.stream-card').forEach(card => {
            card.addEventListener('click', () => {
                const streamId = card.getAttribute('data-stream-id');
                const gameCodeAttr = card.getAttribute('data-game-code');
                navigateTo(`/stream/${gameCodeAttr}/${streamId}`);
            });
        });
    } catch(e) {
        app.innerHTML = '<div class="loader">Ошибка загрузки стримов</div>';
        console.error(e);
    }
}

function destroyPlayer() {
    if (retryTimeout) clearTimeout(retryTimeout);
    if (hls) {
        hls.destroy();
        hls = null;
    }
    const video = document.getElementById('video');
    if (video) {
        video.pause();
        video.removeAttribute('src');
        video.load();
    }
}

function initPlayer(streamId) {
    const video = document.getElementById('video');
    if (!video) return;
    destroyPlayer();
    const hlsUrl = `//localhost:8090/hls/${streamId}.m3u8`;
    if (Hls.isSupported()) {
        hls = new Hls({ enableWorker: true, debug: false });
        hls.loadSource(hlsUrl);
        hls.attachMedia(video);
        hls.on(Hls.Events.MANIFEST_PARSED, () => video.play().catch(e => console.warn('Play error:', e)));
        hls.on(Hls.Events.ERROR, (event, data) => {
            if (data.fatal && data.type === Hls.ErrorTypes.NETWORK_ERROR && data.details === 'fragLoadError') {
                console.log('404 or network error, retrying in 2s');
                retryTimeout = setTimeout(() => initPlayer(streamId), 2000);
            } else if (data.fatal) {
                setTimeout(() => initPlayer(streamId), 3000);
            }
        });
    } else if (video.canPlayType('application/vnd.apple.mpegurl')) {
        video.src = hlsUrl;
        video.play();
    }
}

function connectChat(streamId, token) {
    if (ws) ws.close();
    const wsUrl = `${WS_GO}?streamId=${encodeURIComponent(streamId)}&token=${encodeURIComponent(token)}`;
    ws = new WebSocket(wsUrl);
    const chatInput = document.getElementById('chatInput');
    const sendBtn = document.getElementById('sendBtn');
    const messagesDiv = document.getElementById('messages');
    ws.onopen = () => {
        if (chatInput) chatInput.disabled = false;
        if (sendBtn) sendBtn.disabled = false;
    };
    ws.onmessage = (event) => {
        const msg = JSON.parse(event.data);
        const msgDiv = document.createElement('div');
        msgDiv.className = 'chat-message';
        msgDiv.innerHTML = `<span class="chat-username">${escapeHtml(msg.userName)}</span>: ${escapeHtml(msg.text)} <small>${new Date(msg.sentAt).toLocaleTimeString()}</small>`;
        if (messagesDiv) messagesDiv.appendChild(msgDiv);
        if (messagesDiv) messagesDiv.scrollTop = messagesDiv.scrollHeight;
    };
    ws.onclose = () => {
        if (chatInput) chatInput.disabled = true;
        if (sendBtn) sendBtn.disabled = true;
    };
    ws.onerror = (err) => console.error('WebSocket error', err);
}

async function renderStream(gameCode, streamId) {
    const app = document.getElementById('app');
    app.innerHTML = `
        <div class="stream-layout">
            <div class="video-container">
                <video id="video" controls autoplay muted></video>
                <div class="info" id="streamInfo">Загрузка информации...</div>
            </div>
            <div class="chat-container">
                <div class="chat-messages" id="messages"></div>
                <div>
                    <div class="chat-controls">
                        <input type="text" id="tokenInput" placeholder="Токен (для сообщений)" value="test">
                        <button id="connectChatBtn" class="btn btn-secondary">Подключить чат</button>
                    </div>
                    <div class="chat-controls">
                        <input type="text" id="chatInput" placeholder="Ваше сообщение..." disabled>
                        <button id="sendBtn" class="btn" disabled>Отправить</button>
                    </div>
                    <div class="info-text">💡 Для отправки сообщений введите любой токен (тест: test)</div>
                </div>
            </div>
        </div>
    `;

    initPlayer(streamId);

    try {
        const res = await fetch(`${API_GO}?game_code=${gameCode}`);
        const streams = await res.json();
        const stream = streams.find(s => s.id === streamId);
        if (stream && stream.userId) {
            const userRes = await fetch(`${API_LARAVEL}/user/${stream.userId}`, {
                headers: { 'Accept': 'application/json' },
                credentials: 'include'
            });
            if (userRes.ok) {
                const user = await userRes.json();
                const streamInfoDiv = document.getElementById('streamInfo');
                if (streamInfoDiv) {
                    streamInfoDiv.innerHTML = `
                        <img src="${user.avatar || ''}" style="width:48px; border-radius:50%;">
                        <strong>${escapeHtml(stream.title)}</strong><br>
                        Стример: ${escapeHtml(user.name)}<br>
                        👁️ ${stream.viewerCount} зрителей
                    `;
                }
                if (user.background_url) {
                    document.body.style.backgroundImage = `url(${user.background_url})`;
                    document.body.style.backgroundSize = 'cover';
                }
            }
        }
    } catch(e) { console.error(e); }

    document.getElementById('connectChatBtn')?.addEventListener('click', () => {
        const token = document.getElementById('tokenInput')?.value.trim();
        if (!token) { alert('Введите токен'); return; }
        connectChat(streamId, token);
    });
    document.getElementById('sendBtn')?.addEventListener('click', () => {
        const text = document.getElementById('chatInput')?.value.trim();
        if (text && ws && ws.readyState === WebSocket.OPEN) {
            ws.send(JSON.stringify({ text }));
            document.getElementById('chatInput').value = '';
        }
    });
    document.getElementById('chatInput')?.addEventListener('keypress', e => {
        if (e.key === 'Enter') document.getElementById('sendBtn')?.click();
    });
}

async function renderProfile() {
    const app = document.getElementById('app');

    try {
        const res = await fetch(`${API_LARAVEL}/profile`, {
            headers: { 'Accept': 'application/json', 'X-CSRF-TOKEN': getCsrfToken() },
            credentials: 'include'
        });
        if (res.status === 401) {
            app.innerHTML = `<div class="loader">Для доступа к профилю нужно <a href="http://localhost:8080/login" target="_blank">войти</a> в основной проект. После входа обновите страницу.</div>`;
            return;
        }
        const profile = await res.json();

        const gamesRes = await fetch(`${API_LARAVEL}/games`, { headers: { 'Accept': 'application/json' }, credentials: 'include' });
        const games = await gamesRes.json();
        app.innerHTML = `
            <h1>👤 Личный кабинет стримера</h1>
            <div class="card">
                <h2>Генерация нового ключа</h2>
                <select id="gameSelect">
                    <option value="">-- Выберите игру --</option>
                    ${games.map(g => `<option value="${g.id}">${escapeHtml(g.name)} (${g.code})</option>`).join('')}
                </select>
                <input type="text" id="streamTitle" placeholder="Название стрима (опционально)">
                <button id="generateKeyBtn" class="btn">🚀 Сгенерировать ключ</button>
                <div id="streamKeyDisplay" style="display:none;" class="stream-key-box">
                    <strong>Ваш ключ:</strong> <span id="streamKeyValue"></span>
                </div>
                <div id="obsInfo" style="display:none;" class="obs-instruction">
                    <strong>Настройка OBS:</strong><br>
                    1. Сервер: <code id="rtmpUrl"></code><br>
                    2. Ключ потока: <code id="obsKey"></code><br>
                    3. Нажмите «Начать трансляцию».
                </div>
                <hr>
                <h3>🎨 Фон стрима</h3>
                <input type="file" id="backgroundFile" accept="image/*">
                <button id="uploadBgBtn" class="btn-secondary">Загрузить фон</button>
                <div id="bgPreview"></div>
            </div>
            <div class="card">
                <h2>Ваши ранее сгенерированные ключи</h2>
                <ul id="keysList"></ul>
            </div>
        `;

        const keysList = document.getElementById('keysList');
        if (profile.stream_keys && profile.stream_keys.length) {
            keysList.innerHTML = profile.stream_keys.map(k => `<li>${k.title} (игра: ${k.game.name}) – ключ ID: ${k.id}</li>`).join('');
        } else {
            keysList.innerHTML = '<li>Нет ключей</li>';
        }
        if (profile.background_url) {
            document.getElementById('bgPreview').innerHTML = `<img src="${profile.background_url}" style="max-width:200px; border-radius:8px;">`;
        }

        document.getElementById('generateKeyBtn')?.addEventListener('click', async () => {
            const gameId = document.getElementById('gameSelect').value;
            const title = document.getElementById('streamTitle').value.trim();
            if (!gameId) { alert('Выберите игру'); return; }
            try {
                const resp = await fetch(`${API_LARAVEL}/generate-key`, {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json', 'X-CSRF-TOKEN': getCsrfToken() },
                    credentials: 'include',
                    body: JSON.stringify({ game_id: gameId, title: title || undefined })
                });
                const data = await resp.json();
                if (resp.ok) {
                    document.getElementById('streamKeyValue').innerText = data.stream_key;
                    document.getElementById('rtmpUrl').innerText = data.rtmp_server;
                    document.getElementById('obsKey').innerText = data.stream_key;
                    document.getElementById('streamKeyDisplay').style.display = 'block';
                    document.getElementById('obsInfo').style.display = 'block';
                    alert(`Ключ сгенерирован!`);

                    renderProfile();
                } else {
                    alert('Ошибка: ' + (data.error || data.message));
                }
            } catch(e) { alert('Ошибка соединения'); }
        });
        document.getElementById('uploadBgBtn')?.addEventListener('click', async () => {
            const file = document.getElementById('backgroundFile').files[0];
            if (!file) { alert('Выберите файл'); return; }
            const formData = new FormData();
            formData.append('background', file);
            try {
                const resp = await fetch(`${API_LARAVEL}/upload-background`, {
                    method: 'POST',
                    headers: { 'X-CSRF-TOKEN': getCsrfToken() },
                    credentials: 'include',
                    body: formData
                });
                const data = await resp.json();
                if (resp.ok) {
                    alert('Фон загружен');
                    renderProfile();
                } else {
                    alert('Ошибка загрузки');
                }
            } catch(e) { alert('Ошибка'); }
        });
    } catch(e) {
        app.innerHTML = '<div class="loader">Ошибка загрузки профиля</div>';
        console.error(e);
    }
}

const routes = {
    '/': renderHome,
    '/games': renderGames,
    '/profile': renderProfile,
};

async function router() {
    const path = window.location.pathname;

    const gameMatch = path.match(/^\/game\/(.+)$/);
    const streamMatch = path.match(/^\/stream\/(.+)\/(.+)$/);
    if (streamMatch) {
        await renderStream(streamMatch[1], streamMatch[2]);
    } else if (gameMatch) {
        await renderGame(gameMatch[1]);
    } else if (routes[path]) {
        await routes[path]();
    } else {

        navigateTo('/');
    }
}

function navigateTo(url) {
    window.history.pushState({}, '', url);
    router();
}

window.addEventListener('popstate', router);
document.addEventListener('click', (e) => {
    const link = e.target.closest('[data-link]');
    if (link && link.href && link.href.startsWith(window.location.origin)) {
        e.preventDefault();
        navigateTo(link.getAttribute('href'));
    }
});

router();
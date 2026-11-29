import { CARD_TEMPLATES, DEFAULT_FB_URL } from './data.js';

export const online = {
  active: false,
  dbUrl: '',
  roomCode: '',
  mySide: 'player',
  pollTimer: null,
  connected: false
};

let deps = {};

export function initOnline(config) {
  deps = config;
}

export function mySideKey() {
  return online.active ? online.mySide : 'player';
}

export function oppSideKey() {
  return online.active ? (online.mySide === 'player' ? 'enemy' : 'player') : 'enemy';
}

export function setOnlineStatus(msg, isErr = false) {
  const { el } = deps;
  if (!el || !el.onlineStatus) return;
  el.onlineStatus.textContent = msg;
  el.onlineStatus.classList.toggle('error', !!isErr);
}

function generateRoomCode() {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let out = 'DUEL-';
  for (let i = 0; i < 4; i++) out += chars[Math.floor(Math.random() * chars.length)];
  return out;
}

export function stopOnlinePolling() {
  if (online.pollTimer) {
    clearInterval(online.pollTimer);
    online.pollTimer = null;
  }
}

function toArray(val) {
  if (Array.isArray(val)) return val.filter(Boolean);
  if (val && typeof val === 'object') return Object.values(val).filter(Boolean);
  return [];
}

function stripArtForSync(st) {
  const clone = JSON.parse(JSON.stringify(st));
  ['player', 'enemy'].forEach(side => {
    clone[side] = clone[side] || {};
    clone[side].deck = toArray(clone[side].deck);
    clone[side].hand = toArray(clone[side].hand);
    clone[side].board = toArray(clone[side].board);
    clone[side].deck.forEach(c => { delete c.art; });
    clone[side].hand.forEach(c => { delete c.art; });
    clone[side].board.forEach(u => { delete u.art; });
  });
  return clone;
}

function restoreArtFromSync(st) {
  const byKey = {};
  CARD_TEMPLATES.forEach(t => { byKey[t.key] = t; });
  ['player', 'enemy'].forEach(side => {
    st[side] = st[side] || {};
    st[side].deck = toArray(st[side].deck);
    st[side].hand = toArray(st[side].hand);
    st[side].board = toArray(st[side].board);
    st[side].deck.forEach(c => { if (byKey[c.key] && byKey[c.key].art) c.art = byKey[c.key].art; });
    st[side].hand.forEach(c => { if (byKey[c.key] && byKey[c.key].art) c.art = byKey[c.key].art; });
    st[side].board.forEach(u => { if (byKey[u.key] && byKey[u.key].art) u.art = byKey[u.key].art; });
  });
  return st;
}

export async function pushOnlineState() {
  const state = deps.getState();
  if (!online.active || !online.dbUrl || !online.roomCode || !state) return;
  state.rev = (state.rev || 0) + 1;
  try {
    const payload = {
      rev: state.rev,
      guestJoined: !!online.connected,
      state: stripArtForSync(state)
    };
    const res = await fetch(online.dbUrl + '/rooms/' + encodeURIComponent(online.roomCode) + '.json', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });
    if (!res.ok) throw new Error('HTTP ' + res.status);
  } catch (err) {
    deps.setBanner('Gagal sinkronisasi ke Firebase — cek koneksi / aturan database.');
  }
}

async function pollOnlineRoom() {
  if (!online.active || !online.dbUrl || !online.roomCode) return;
  try {
    const res = await fetch(online.dbUrl + '/rooms/' + encodeURIComponent(online.roomCode) + '.json');
    if (!res.ok) return;
    const data = await res.json();
    if (!data || !data.state) return;

    const { el } = deps;
    if (data.guestJoined && !online.connected) {
      online.connected = true;
      setOnlineStatus('Terhubung! Temanmu sudah bergabung di Room ' + online.roomCode + '.');
      el.onlineModal.classList.remove('open');
      deps.setBanner('Temanmu bergabung! Duel 1v1 dimulai — Giliran Pemain 1.');
      deps.render();
    }

    const curState = deps.getState();
    if ((data.rev || 0) > (curState.rev || 0)) {
      const prevHpMe = curState[mySideKey()].hp;
      const prevHpOpp = curState[oppSideKey()].hp;
      const nextState = restoreArtFromSync(data.state);
      nextState.rev = data.rev;
      deps.setState(nextState);
      deps.clearSelection();
      if (nextState[mySideKey()].hp < prevHpMe) {
        deps.SFX.hit();
        deps.floatNumber(el.playerCommander, '-' + (prevHpMe - nextState[mySideKey()].hp), 'dmg');
      }
      if (nextState[oppSideKey()].hp < prevHpOpp) {
        deps.SFX.hit();
        deps.floatNumber(el.enemyCommander, '-' + (prevHpOpp - nextState[oppSideKey()].hp), 'dmg');
      }
      deps.checkWinCondition();
      deps.render();
    }
  } catch (err) {}
}

export async function createOnlineRoom() {
  const { el } = deps;
  const dbUrl = DEFAULT_FB_URL;
  const code = generateRoomCode();
  setOnlineStatus('Membuat room ' + code + '...');

  online.active = true;
  online.dbUrl = dbUrl;
  online.roomCode = code;
  online.mySide = 'player';
  online.connected = false;

  deps.startGame(true);
  const state = deps.getState();
  state.rev = 1;
  state.banner = 'Menunggu teman bergabung ke Room ' + code + '...';

  try {
    const res = await fetch(dbUrl + '/rooms/' + encodeURIComponent(code) + '.json', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ rev: 1, guestJoined: false, state: stripArtForSync(state) })
    });
    if (!res.ok) throw new Error('HTTP ' + res.status);

    el.activeRoomCode.textContent = code;
    el.roomCodeBox.style.display = 'flex';
    el.leaveOnlineBtn.style.display = 'inline-flex';
    el.roomPillBar.textContent = '🌐 ' + code;
    el.roomPillBar.classList.add('visible');
    el.homeScreen.classList.add('hidden');
    setOnlineStatus('Room ' + code + ' aktif! Kirim kode atau klik "Salin Link" ke temanmu.');
    stopOnlinePolling();
    online.pollTimer = setInterval(pollOnlineRoom, 850);
    deps.render();
  } catch (err) {
    online.active = false;
    setOnlineStatus('Gagal menghubungi Firebase (' + err.message + '). Pastikan Realtime Database aktif & rules mengizinkan read/write.', true);
  }
}

export async function joinOnlineRoom() {
  const { el } = deps;
  const dbUrl = DEFAULT_FB_URL;
  const code = (el.roomCodeInput.value || '').trim().toUpperCase();
  if (!code) {
    setOnlineStatus('Masukkan Room ID terlebih dulu.', true);
    return;
  }
  setOnlineStatus('Menghubungkan ke Room ' + code + '...');

  try {
    const res = await fetch(dbUrl + '/rooms/' + encodeURIComponent(code) + '.json');
    if (!res.ok) throw new Error('HTTP ' + res.status);
    const data = await res.json();
    if (!data || !data.state) {
      setOnlineStatus('Room ' + code + ' tidak ditemukan. Cek kembali kode dari temanmu.', true);
      return;
    }

    online.active = true;
    online.dbUrl = dbUrl;
    online.roomCode = code;
    online.mySide = 'enemy';
    online.connected = true;

    const nextState = restoreArtFromSync(data.state);
    nextState.rev = (data.rev || 1) + 1;
    nextState.banner = 'Terhubung ke Room ' + code + '! Menunggu giliran Pemain 1.';
    deps.setState(nextState);

    await fetch(dbUrl + '/rooms/' + encodeURIComponent(code) + '.json', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ rev: nextState.rev, guestJoined: true, state: stripArtForSync(nextState) })
    });

    el.activeRoomCode.textContent = code;
    el.roomCodeBox.style.display = 'flex';
    el.leaveOnlineBtn.style.display = 'inline-flex';
    el.roomPillBar.textContent = '🌐 ' + code;
    el.roomPillBar.classList.add('visible');
    el.homeScreen.classList.add('hidden');
    el.onlineModal.classList.remove('open');
    setOnlineStatus('Terhubung sebagai Pemain 2 di Room ' + code + '.');
    stopOnlinePolling();
    online.pollTimer = setInterval(pollOnlineRoom, 850);
    deps.render();
  } catch (err) {
    setOnlineStatus('Gagal bergabung (' + err.message + '). Pastikan URL Firebase benar & terbuka.', true);
  }
}

export function leaveOnlineMode() {
  const { el } = deps;
  stopOnlinePolling();
  online.active = false;
  online.roomCode = '';
  online.mySide = 'player';
  online.connected = false;
  el.roomCodeBox.style.display = 'none';
  el.leaveOnlineBtn.style.display = 'none';
  el.roomPillBar.classList.remove('visible');
  setOnlineStatus('Mode saat ini: Lawan Bot.');
  el.onlineModal.classList.remove('open');
  deps.startGame(false);
}

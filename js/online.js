import { CARD_TEMPLATES, HERO_ART, DEFAULT_FB_URL } from './data.js';

export const TURN_DURATION_SEC = 45;
const ROOM_IDLE_TTL_MS = 2 * 60 * 1000; // Toleransi 2 menit tanpa aktivitas host
const ACTIVE_ROOM_TTL_MS = 30 * 60 * 1000; // Pembersihan room tanding yang ditinggal > 30 menit
const HEARTBEAT_INTERVAL_MS = 20 * 1000;

export const online = {
  active: false,
  dbUrl: DEFAULT_FB_URL,
  roomCode: '',
  mySide: 'player',
  pollTimer: null,
  connected: false,
  rematchSent: false,
  opponentLeft: false
};

let deps = {};
let lastHeartbeatAt = 0;
let lastEmoteAt = 0;
let lastActionAt = 0;
let rematchStarting = false;
let eventSource = null;
let heartbeatTimer = null;
let roomCache = {};

export function showEmoteBubble(anchorEl, text) {
  if (!anchorEl || !text) return;
  const rect = anchorEl.getBoundingClientRect();
  const bubble = document.createElement('div');
  bubble.className = 'emote-bubble';
  bubble.textContent = text;
  bubble.style.left = (rect.left + rect.width * 0.5) + 'px';
  bubble.style.top = (rect.top + rect.height * 0.35) + 'px';
  document.body.appendChild(bubble);
  setTimeout(() => bubble.remove(), 2150);
}

export function resignOnlineMatch() {
  if (!online.active || !online.connected || !online.dbUrl || !online.roomCode) return;
  const st = deps.getState ? deps.getState() : null;
  if (st && st.gameOver) return;
  fetch(online.dbUrl + '/rooms/' + encodeURIComponent(online.roomCode) + '.json', {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ resignedBy: online.mySide, leftBy: online.mySide, lastSeen: Date.now() }),
    keepalive: true
  }).catch(() => {});
}

export function notifyOnlineLeft() {
  if (!online.active || !online.connected || !online.dbUrl || !online.roomCode) return;
  const st = deps.getState ? deps.getState() : null;
  const body = (st && !st.gameOver)
    ? { resignedBy: online.mySide, leftBy: online.mySide, lastSeen: Date.now() }
    : { leftBy: online.mySide, ['rematch_' + online.mySide]: false, lastSeen: Date.now() };
  fetch(online.dbUrl + '/rooms/' + encodeURIComponent(online.roomCode) + '.json', {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
    keepalive: true
  }).catch(() => {});
}

export function requestOnlineRematch() {
  if (!online.active || !online.connected || online.opponentLeft || online.rematchSent) return;
  const { el } = deps;
  online.rematchSent = true;
  if (el && el.playAgainBtn) {
    el.playAgainBtn.disabled = true;
    el.playAgainBtn.textContent = '⏳ Menunggu Lawan...';
  }
  if (el && el.overRematchStatus) {
    el.overRematchStatus.classList.remove('left');
    el.overRematchStatus.classList.add('visible');
    el.overRematchStatus.textContent = 'Menunggu lawan menyetujui Duel Lagi...';
  }
  fetch(online.dbUrl + '/rooms/' + encodeURIComponent(online.roomCode) + '.json', {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      ['rematch_' + online.mySide]: true,
      lastSeen: Date.now()
    })
  }).catch(() => {});
}

export function sendOnlineEmote(text) {
  if (!online.active || !online.connected || !online.dbUrl || !online.roomCode) return;
  const { el } = deps;
  const now = Date.now();
  lastEmoteAt = now;
  if (el && el.playerCommander) showEmoteBubble(el.playerCommander, text);
  fetch(online.dbUrl + '/rooms/' + encodeURIComponent(online.roomCode) + '.json', {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      emote: { side: online.mySide, text, at: now },
      lastSeen: now
    })
  }).catch(() => {});
}

function deleteRoom(code, dbUrl = online.dbUrl || DEFAULT_FB_URL, keepalive = false) {
  if (!code || !dbUrl) return;
  fetch(dbUrl + '/rooms/' + encodeURIComponent(code) + '.json', {
    method: 'DELETE',
    keepalive
  }).catch(() => {});
}

function isRoomStale(room, now = Date.now()) {
  if (!room || !room.state) return true;
  const lastSeen = room.lastSeen || room.createdAt || 0;
  if (!lastSeen) return true;
  const ttl = room.guestJoined ? ACTIVE_ROOM_TTL_MS : ROOM_IDLE_TTL_MS;
  return (now - lastSeen) > ttl;
}

window.addEventListener('pagehide', () => {
  if (!online.active || !online.roomCode) return;
  if (!online.connected && online.mySide === 'player') {
    deleteRoom(online.roomCode, online.dbUrl, true);
  } else if (online.connected) {
    notifyOnlineLeft();
  }
});

document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible' && online.active && online.roomCode) {
    pollOnlineRoom();
  }
});

export function initOnline(config) {
  deps = config;
}

export function mySideKey() {
  return online.active ? online.mySide : 'player';
}

export function oppSideKey() {
  return online.active ? (online.mySide === 'player' ? 'enemy' : 'player') : 'enemy';
}

export function showOnlineView(view) {
  const { el } = deps;
  if (!el) return;
  el.onlineViewChoice.style.display = view === 'choice' ? 'block' : 'none';
  el.onlineViewHost.style.display = view === 'host' ? 'block' : 'none';
  el.onlineViewJoin.style.display = view === 'join' ? 'block' : 'none';
  el.onlineViewActive.style.display = view === 'active' ? 'block' : 'none';
  el.onlineChoiceFooter.style.display = view === 'choice' ? 'flex' : 'none';

  if (view === 'join' && el.joinStatus) {
    el.joinStatus.style.display = 'none';
  }
}

export function setOnlineStatus(msg, isErr = false, target = 'auto') {
  const { el } = deps;
  if (!el) return;

  let box = el.hostStatus;
  if (target === 'join' || (target === 'auto' && el.onlineViewJoin.style.display !== 'none')) {
    box = el.joinStatus;
  } else if (target === 'active' || (target === 'auto' && el.onlineViewActive.style.display !== 'none')) {
    box = el.activeOnlineStatus;
  }

  if (!box) return;
  box.style.display = 'block';
  box.textContent = msg;
  box.classList.toggle('error', !!isErr);
}

function generateRoomCode() {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let out = '';
  for (let i = 0; i < 4; i++) out += chars[Math.floor(Math.random() * chars.length)];
  return out;
}

export function stopOnlinePolling() {
  if (online.pollTimer) {
    clearInterval(online.pollTimer);
    online.pollTimer = null;
  }
  if (heartbeatTimer) {
    clearInterval(heartbeatTimer);
    heartbeatTimer = null;
  }
  if (eventSource) {
    eventSource.close();
    eventSource = null;
  }
  roomCache = {};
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
    st[side].deck.forEach(c => { if ((byKey[c.key] && byKey[c.key].art) || HERO_ART[c.key]) c.art = (byKey[c.key] && byKey[c.key].art) || HERO_ART[c.key]; });
    st[side].hand.forEach(c => { if ((byKey[c.key] && byKey[c.key].art) || HERO_ART[c.key]) c.art = (byKey[c.key] && byKey[c.key].art) || HERO_ART[c.key]; });
    st[side].board.forEach(u => { if ((byKey[u.key] && byKey[u.key].art) || HERO_ART[u.key]) u.art = (byKey[u.key] && byKey[u.key].art) || HERO_ART[u.key]; });
  });
  return st;
}

export async function pushOnlineState() {
  const state = deps.getState();
  if (!online.active || !online.dbUrl || !online.roomCode || !state) return;
  state.rev = (state.rev || 0) + 1;
  try {
    const now = Date.now();
    lastHeartbeatAt = now;
    const payload = {
      rev: state.rev,
      guestJoined: !!online.connected,
      createdAt: state.createdAt || now,
      lastSeen: now,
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

function sendHeartbeat() {
  if (!online.active || !online.dbUrl || !online.roomCode) return;
  const now = Date.now();
  if (now - lastHeartbeatAt < HEARTBEAT_INTERVAL_MS) return;
  lastHeartbeatAt = now;
  fetch(online.dbUrl + '/rooms/' + encodeURIComponent(online.roomCode) + '.json', {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ lastSeen: now })
  }).catch(() => {});
}

function applySsePatch(target, pathStr, value, isPatch) {
  const parts = (pathStr || '/').split('/').filter(Boolean);
  if (parts.length === 0) {
    if (isPatch && value && typeof value === 'object') {
      return Object.assign({}, target, value);
    }
    return value && typeof value === 'object' ? value : {};
  }
  const root = Object.assign({}, target);
  let cur = root;
  for (let i = 0; i < parts.length - 1; i++) {
    const k = parts[i];
    cur[k] = (cur[k] && typeof cur[k] === 'object') ? Object.assign({}, cur[k]) : {};
    cur = cur[k];
  }
  const last = parts[parts.length - 1];
  if (isPatch && value && typeof value === 'object' && cur[last] && typeof cur[last] === 'object') {
    cur[last] = Object.assign({}, cur[last], value);
  } else if (value === null) {
    delete cur[last];
  } else {
    cur[last] = value;
  }
  return root;
}

function replayRemoteAction(curState, nextState) {
  const { el } = deps;
  if (!el) return false;

  // Ledakkan partikel untuk kartu yang hancur sebelum render() menghapusnya
  ['player', 'enemy'].forEach((side) => {
    const prevBoard = (curState[side] && curState[side].board) || [];
    const nextIds = new Set(((nextState[side] && nextState[side].board) || []).map(u => u.id));
    prevBoard.forEach((u) => {
      if (!nextIds.has(u.id)) {
        const dom = document.querySelector('[data-unit-id="' + u.id + '"]');
        if (dom && deps.burstElement) {
          deps.burstElement(dom, ['#ef4444', '#f97316', '#fde047'], 24);
        }
      }
    });
  });

  const act = nextState.lastAction;
  if (!act || !act.at || act.at <= lastActionAt) return false;
  lastActionAt = act.at;

  const cmdFor = (side) => (side === mySideKey() ? el.playerCommander : el.enemyCommander);
  const unitOrCmd = (side, type, id) => {
    if (type === 'unit' && id) {
      return document.querySelector('[data-unit-id="' + id + '"]') || cmdFor(side);
    }
    return cmdFor(side);
  };

  if (act.type === 'attack') {
    const fromEl = document.querySelector('[data-unit-id="' + act.fromId + '"]') || cmdFor(act.side);
    const toEl = unitOrCmd(act.toSide, act.toType, act.toId);
    if (deps.flashBetweenElements) deps.flashBetweenElements(fromEl, toEl, '#ef4444');
    if (deps.SFX) deps.SFX.hit();
    if (toEl) {
      if (deps.floatNumber) deps.floatNumber(toEl, '-' + act.dmg, 'dmg');
      if (deps.burstElement) deps.burstElement(toEl, ['#ef4444', '#f97316', '#ffffff'], 20);
    }
    if (act.counterDmg > 0 && fromEl && deps.floatNumber) {
      deps.floatNumber(fromEl, '-' + act.counterDmg, 'dmg');
    }
    return true;
  }

  if (act.type === 'spell') {
    const fromEl = cmdFor(act.side);
    const targetSide = act.spellType === 'buff' ? act.side : (act.side === 'player' ? 'enemy' : 'player');
    if (act.spellType === 'aoe') {
      const targetBoard = (curState[targetSide] && curState[targetSide].board) || [];
      if (deps.SFX) deps.SFX.spell();
      targetBoard.forEach((u) => {
        const uEl = document.querySelector('[data-unit-id="' + u.id + '"]');
        if (deps.flashBetweenElements) deps.flashBetweenElements(fromEl, uEl || cmdFor(targetSide), '#f97316');
        if (deps.floatNumber) deps.floatNumber(uEl, '-' + act.val, 'dmg');
        if (deps.burstElement) deps.burstElement(uEl, ['#38bdf8', '#f97316', '#fde047'], 18);
      });
      showEmoteBubble(cmdFor(targetSide), (act.cardIcon || '🌩️') + ' ' + act.cardName);
      return true;
    }
    const toEl = unitOrCmd(targetSide, act.toType, act.toId);
    const color = act.spellType === 'buff' ? '#22c55e' : '#f97316';
    if (deps.flashBetweenElements) deps.flashBetweenElements(fromEl, toEl, color);
    if (deps.SFX) (act.spellType === 'buff' ? deps.SFX.heal() : deps.SFX.spell());
    if (toEl) {
      showEmoteBubble(toEl, (act.cardIcon || '✨') + ' ' + act.cardName);
      if (deps.floatNumber) {
        if (act.spellType === 'damage') deps.floatNumber(toEl, '-' + act.val, 'dmg');
        else if (act.toType === 'commander') deps.floatNumber(toEl, '+' + act.val, 'heal');
        else deps.floatNumber(toEl, String(act.val), 'buff');
      }
      if (deps.burstElement) {
        deps.burstElement(toEl, act.spellType === 'buff' ? ['#4ade80', '#fde047', '#ffffff'] : ['#f97316', '#ef4444', '#fde047'], 22);
      }
    }
    return true;
  }

  if (act.type === 'skill') {
    const fromEl = cmdFor(act.side);
    const toEl = cmdFor(act.toSide);
    if (act.skillType === 'nature') {
      if (deps.SFX) deps.SFX.heal();
      if (toEl) {
        showEmoteBubble(toEl, act.label || '💚 Pulih +3');
        if (deps.floatNumber) deps.floatNumber(toEl, '+3', 'heal');
        if (deps.burstElement) deps.burstElement(toEl, ['#4ade80', '#fde047', '#ffffff'], 20);
      }
    } else if (act.skillType === 'shadow') {
      if (deps.SFX) deps.SFX.summon();
      if (fromEl) showEmoteBubble(fromEl, act.label || '🐺 Panggil Serigala');
    } else {
      if (deps.flashBetweenElements) deps.flashBetweenElements(fromEl, toEl, '#38bdf8');
      if (deps.SFX) deps.SFX.spell();
      if (toEl) {
        showEmoteBubble(toEl, act.label || '⚡ Sinar');
        if (deps.floatNumber) deps.floatNumber(toEl, '-' + (act.dmg || 2), 'dmg');
        if (deps.burstElement) deps.burstElement(toEl, ['#38bdf8', '#fde047', '#ffffff'], 22);
      }
    }
    return true;
  }

  return false;
}

function handleRoomSnapshot(data) {
  if (!online.active || !data || !data.state) return;
  const { el } = deps;
  if (data.guestJoined && !online.connected) {
    online.connected = true;
    el.homeScreen.classList.add('hidden');
    el.onlineModal.classList.remove('open');
    el.activeRoomCode.textContent = online.roomCode;
    el.roomPillBar.textContent = '🌐 ' + online.roomCode;
    el.roomPillBar.classList.add('visible');
    if (el.emoteWrap) el.emoteWrap.classList.add('visible');
    if (el.onlineTimerTrack) el.onlineTimerTrack.classList.add('visible');
    if (el.playerTimerTrack) el.playerTimerTrack.classList.add('visible');
    deps.setBanner('Temanmu bergabung! Duel 1v1 dimulai — Giliran Pemain 1.');
    deps.render();
  }

  if (data.emote && data.emote.at > lastEmoteAt) {
    lastEmoteAt = data.emote.at;
    if (data.emote.side !== online.mySide && el.enemyCommander) {
      showEmoteBubble(el.enemyCommander, data.emote.text);
      if (deps.SFX) deps.SFX.turn();
    }
  }

  const curState = deps.getState();
  const oppLeft = (data.leftBy && data.leftBy !== online.mySide) || (data.resignedBy && data.resignedBy !== online.mySide);
  if (oppLeft && !online.opponentLeft) {
    online.opponentLeft = true;
    if (el.playAgainBtn) {
      el.playAgainBtn.disabled = true;
      el.playAgainBtn.textContent = 'Lawan Sudah Keluar';
    }
    if (el.overRematchStatus) {
      el.overRematchStatus.classList.add('visible', 'left');
      el.overRematchStatus.textContent = 'Lawan sudah meninggalkan room.';
    }
  }

  if (data.resignedBy && data.resignedBy !== online.mySide && curState && !curState.gameOver) {
    curState[oppSideKey()].hp = 0;
    deps.checkWinCondition('Lawan Online menyerah dan meninggalkan arena!');
    deps.render();
    return;
  }

  if (curState && curState.gameOver && !online.opponentLeft) {
    const myReady = !!data['rematch_' + online.mySide];
    const oppReady = !!data['rematch_' + oppSideKey()];
    if (myReady && oppReady) {
      if (online.mySide === 'player' && !rematchStarting) {
        rematchStarting = true;
        deps.startGame(true);
        const fresh = deps.getState();
        const nowTs = Date.now();
        fresh.rev = (data.rev || 1) + 1;
        fresh.turnStartedAt = nowTs;
        fresh.banner = 'Duel Ulang dimulai! Giliran Pemain 1.';
        online.rematchSent = false;
        if (el.overModal) el.overModal.classList.remove('open');
        if (el.playAgainBtn) {
          el.playAgainBtn.disabled = false;
          el.playAgainBtn.textContent = '⚔️ Duel Lagi';
        }
        if (el.overRematchStatus) {
          el.overRematchStatus.classList.remove('visible', 'left');
        }
        deps.render();
        fetch(online.dbUrl + '/rooms/' + encodeURIComponent(online.roomCode) + '.json', {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            rev: fresh.rev,
            guestJoined: true,
            createdAt: data.createdAt || nowTs,
            lastSeen: nowTs,
            rematch_player: false,
            rematch_enemy: false,
            state: stripArtForSync(fresh)
          })
        }).finally(() => { rematchStarting = false; });
      }
    } else if (oppReady && !myReady && el.overRematchStatus) {
      el.overRematchStatus.classList.remove('left');
      el.overRematchStatus.classList.add('visible');
      el.overRematchStatus.textContent = 'Lawan mengajak Duel Lagi! Tekan Duel Lagi untuk mulai.';
    }
  }

  if ((data.rev || 0) > (curState.rev || 0)) {
    const wasGameOver = !!curState.gameOver;
    const prevHpMe = curState[mySideKey()].hp;
    const prevHpOpp = curState[oppSideKey()].hp;
    const nextState = restoreArtFromSync(data.state);
    nextState.rev = data.rev;
    if (wasGameOver && !nextState.gameOver) {
      online.rematchSent = false;
      online.opponentLeft = false;
      rematchStarting = false;
      if (el.overModal) el.overModal.classList.remove('open');
      if (el.playAgainBtn) {
        el.playAgainBtn.disabled = false;
        el.playAgainBtn.textContent = '⚔️ Duel Lagi';
      }
      if (el.overRematchStatus) {
        el.overRematchStatus.classList.remove('visible', 'left');
      }
      deps.setState(nextState);
      deps.clearSelection();
      deps.render();
      return;
    }
    const replayed = replayRemoteAction(curState, nextState);
    if (!wasGameOver && nextState.gameOver) {
      nextState.gameOver = false;
    }
    deps.setState(nextState);
    deps.clearSelection();
    if (!replayed) {
      if (nextState[mySideKey()].hp < prevHpMe) {
        deps.SFX.hit();
        deps.floatNumber(el.playerCommander, '-' + (prevHpMe - nextState[mySideKey()].hp), 'dmg');
      }
      if (nextState[oppSideKey()].hp < prevHpOpp) {
        deps.SFX.hit();
        deps.floatNumber(el.enemyCommander, '-' + (prevHpOpp - nextState[oppSideKey()].hp), 'dmg');
      }
    }
    deps.checkWinCondition();
    deps.render();
  }
}

async function pollOnlineRoom() {
  if (!online.active || !online.dbUrl || !online.roomCode) return;
  try {
    sendHeartbeat();
    const res = await fetch(online.dbUrl + '/rooms/' + encodeURIComponent(online.roomCode) + '.json');
    if (!res.ok) return;
    const data = await res.json();
    handleRoomSnapshot(data);
  } catch (err) {}
}

function startOnlineSync() {
  stopOnlinePolling();
  heartbeatTimer = setInterval(sendHeartbeat, HEARTBEAT_INTERVAL_MS);

  if (typeof EventSource === 'undefined') {
    online.pollTimer = setInterval(pollOnlineRoom, 850);
    return;
  }

  const url = online.dbUrl + '/rooms/' + encodeURIComponent(online.roomCode) + '.json';
  eventSource = new EventSource(url);

  eventSource.addEventListener('put', (e) => {
    try {
      const msg = JSON.parse(e.data);
      roomCache = applySsePatch(roomCache, msg.path, msg.data, false);
      handleRoomSnapshot(roomCache);
    } catch {}
  });

  eventSource.addEventListener('patch', (e) => {
    try {
      const msg = JSON.parse(e.data);
      roomCache = applySsePatch(roomCache, msg.path, msg.data, true);
      handleRoomSnapshot(roomCache);
    } catch {}
  });

  eventSource.onerror = () => {
    // Jika koneksi SSE gagal/putus permanen (readyState === CLOSED), fallback ke polling
    if (eventSource && eventSource.readyState === EventSource.CLOSED && online.active && !online.pollTimer) {
      eventSource = null;
      online.pollTimer = setInterval(pollOnlineRoom, 850);
    }
  };
}

export async function createOnlineRoom() {
  const { el } = deps;
  const dbUrl = DEFAULT_FB_URL;
  const code = generateRoomCode();

  showOnlineView('host');
  el.hostRoomCode.textContent = '....';
  setOnlineStatus('Membuat room ' + code + '...', false, 'host');

  online.active = true;
  online.dbUrl = dbUrl;
  online.roomCode = code;
  online.mySide = 'player';
  online.connected = false;
  online.rematchSent = false;
  online.opponentLeft = false;
  rematchStarting = false;
  lastEmoteAt = Date.now();
  lastActionAt = Date.now();

  deps.startGame(true);
  const state = deps.getState();
  state.rev = 1;
  state.createdAt = Date.now();
  state.turnStartedAt = state.createdAt;
  state.banner = 'Menunggu teman bergabung ke Room ' + code + '...';

  try {
    lastHeartbeatAt = state.createdAt;
    const res = await fetch(dbUrl + '/rooms/' + encodeURIComponent(code) + '.json', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        rev: 1,
        guestJoined: false,
        createdAt: state.createdAt,
        lastSeen: state.createdAt,
        state: stripArtForSync(state)
      })
    });
    if (!res.ok) throw new Error('HTTP ' + res.status);

    el.hostRoomCode.textContent = code;
    el.activeRoomCode.textContent = code;
    setOnlineStatus('Menunggu teman bergabung ke Room ' + code + '...', false, 'host');
    startOnlineSync();
  } catch (err) {
    online.active = false;
    online.roomCode = '';
    el.hostRoomCode.textContent = '----';
    setOnlineStatus('Gagal menghubungi Firebase (' + err.message + '). Cek koneksi internetmu.', true, 'host');
  }
}

export async function cancelHostRoom() {
  const code = online.roomCode;
  const dbUrl = online.dbUrl || DEFAULT_FB_URL;
  stopOnlinePolling();
  online.active = false;
  online.roomCode = '';
  online.connected = false;

  if (code) {
    deleteRoom(code, dbUrl);
  }
  showOnlineView('choice');
}

export async function fetchActiveRooms() {
  const { el } = deps;
  if (!el || !el.roomList) return;
  el.roomList.innerHTML = '<div class="room-list-empty">Memuat daftar room...</div>';

  try {
    const res = await fetch(DEFAULT_FB_URL + '/rooms.json');
    if (!res.ok) throw new Error('HTTP ' + res.status);
    const data = await res.json();

    const now = Date.now();
    const rooms = [];

    if (data && typeof data === 'object') {
      Object.entries(data).forEach(([code, room]) => {
        if (isRoomStale(room, now)) {
          deleteRoom(code, DEFAULT_FB_URL);
          return;
        }
        if (room.guestJoined) return;
        rooms.push({ code, createdAt: room.createdAt || room.lastSeen || now });
      });
    }

    rooms.sort((a, b) => b.createdAt - a.createdAt);

    if (rooms.length === 0) {
      el.roomList.innerHTML = '<div class="room-list-empty">Belum ada room yang menunggu. Buat room baru atau masukkan kode dari teman!</div>';
      return;
    }

    el.roomList.innerHTML = '';
    rooms.forEach(({ code, createdAt }) => {
      const mins = Math.max(0, Math.floor((now - createdAt) / 60000));
      const timeLabel = mins === 0 ? 'Baru dibuat' : mins + ' menit lalu';

      const item = document.createElement('div');
      item.className = 'room-item';
      item.innerHTML =
        '<div class="room-item-info">' +
          '<span class="room-item-code">' + code + '</span>' +
          '<span class="room-item-meta">Menunggu lawan • ' + timeLabel + '</span>' +
        '</div>' +
        '<button class="btn btn-online" type="button">Gabung</button>';

      item.querySelector('button').addEventListener('click', () => joinOnlineRoom(code));
      el.roomList.appendChild(item);
    });
  } catch (err) {
    el.roomList.innerHTML = '<div class="room-list-empty">Gagal memuat daftar room. Coba muat ulang.</div>';
  }
}

export async function joinOnlineRoom(overrideCode) {
  const { el } = deps;
  const dbUrl = DEFAULT_FB_URL;
  const raw = typeof overrideCode === 'string' ? overrideCode : (el.roomCodeInput.value || '');
  const code = raw.trim().toUpperCase();

  if (!code) {
    setOnlineStatus('Masukkan Kode Room terlebih dulu.', true, 'join');
    return;
  }
  setOnlineStatus('Menghubungkan ke Room ' + code + '...', false, 'join');

  try {
    const res = await fetch(dbUrl + '/rooms/' + encodeURIComponent(code) + '.json');
    if (!res.ok) throw new Error('HTTP ' + res.status);
    const data = await res.json();
    if (!data || !data.state) {
      setOnlineStatus('Room ' + code + ' tidak ditemukan. Cek kembali kode dari temanmu.', true, 'join');
      return;
    }
    if (isRoomStale(data)) {
      deleteRoom(code, dbUrl);
      setOnlineStatus('Room ' + code + ' sudah kedaluwarsa karena tidak ada pemain.', true, 'join');
      return;
    }
    if (data.guestJoined) {
      setOnlineStatus('Room ' + code + ' sudah penuh / sedang bertanding.', true, 'join');
      return;
    }

    online.active = true;
    online.dbUrl = dbUrl;
    online.roomCode = code;
    online.mySide = 'enemy';
    online.connected = true;
    online.rematchSent = false;
    online.opponentLeft = false;
    rematchStarting = false;

    const joinNow = Date.now();
    lastHeartbeatAt = joinNow;
    lastEmoteAt = joinNow;
    lastActionAt = joinNow;

    const nextState = restoreArtFromSync(data.state);
    nextState.rev = (data.rev || 1) + 1;
    nextState.turnStartedAt = joinNow;
    nextState.enemy = nextState.enemy || {};
    nextState.enemy.commanderId = deps.getSelectedCommander ? deps.getSelectedCommander() : 'light';
    nextState.banner = 'Terhubung ke Room ' + code + '! Menunggu giliran Pemain 1.';
    deps.setState(nextState);

    await fetch(dbUrl + '/rooms/' + encodeURIComponent(code) + '.json', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        rev: nextState.rev,
        guestJoined: true,
        createdAt: data.createdAt || joinNow,
        lastSeen: joinNow,
        state: stripArtForSync(nextState)
      })
    });

    el.activeRoomCode.textContent = code;
    el.roomPillBar.textContent = '🌐 ' + code;
    el.roomPillBar.classList.add('visible');
    if (el.emoteWrap) el.emoteWrap.classList.add('visible');
    if (el.onlineTimerTrack) el.onlineTimerTrack.classList.add('visible');
    if (el.playerTimerTrack) el.playerTimerTrack.classList.add('visible');
    el.homeScreen.classList.add('hidden');
    el.onlineModal.classList.remove('open');
    startOnlineSync();
    deps.render();
  } catch (err) {
    setOnlineStatus('Gagal bergabung (' + err.message + '). Cek koneksi internetmu.', true, 'join');
  }
}

export function copyInviteLink() {
  const base = window.location.href.split('?')[0];
  const invite = base + '?room=' + encodeURIComponent(online.roomCode);
  if (navigator.clipboard && navigator.clipboard.writeText) {
    navigator.clipboard.writeText(invite).then(() => {
      setOnlineStatus('Link undangan disalin! Kirim ke temanmu.');
    }).catch(() => {
      setOnlineStatus('Kode Room: ' + online.roomCode + ' — kirim kode ini ke temanmu.');
    });
  } else {
    const ta = document.createElement('textarea');
    ta.value = invite;
    document.body.appendChild(ta);
    ta.select();
    try { document.execCommand('copy'); } catch (e) {}
    ta.remove();
    setOnlineStatus('Link undangan disalin! Kirim ke temanmu.');
  }
}

export function leaveOnlineMode() {
  const { el } = deps;
  notifyOnlineLeft();
  stopOnlinePolling();
  online.active = false;
  online.roomCode = '';
  online.mySide = 'player';
  online.connected = false;
  online.rematchSent = false;
  online.opponentLeft = false;
  rematchStarting = false;
  el.roomPillBar.classList.remove('visible');
  if (el.emoteWrap) el.emoteWrap.classList.remove('visible');
  if (el.emoteMenu) el.emoteMenu.classList.remove('open');
  if (el.onlineTimerTrack) el.onlineTimerTrack.classList.remove('visible', 'urgent');
  if (el.playerTimerTrack) el.playerTimerTrack.classList.remove('visible', 'urgent');
  lastActionAt = 0;
  el.onlineModal.classList.remove('open');
  deps.startGame(false);
}
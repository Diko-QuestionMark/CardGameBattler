import { HERO_ART, CARD_TEMPLATES, COMMANDERS, MAX_HP, MAX_BOARD, MAX_HAND } from './data.js';
import {
  initAudio, ensureAudio, SFX, MusicEngine,
  isSoundEnabled, isMusicEnabled,
  getSfxVolume, setSfxVolume, getMusicVolume, setMusicVolume,
  getMusicTheme, setMusicTheme
} from './audio.js';
import { initFx, resizeCanvas, burstElement, floatNumber, flashBetweenElements } from './fx.js';
import {
  online, initOnline, mySideKey, oppSideKey, showOnlineView, setOnlineStatus,
  stopOnlinePolling, pushOnlineState, createOnlineRoom, cancelHostRoom,
  fetchActiveRooms, joinOnlineRoom, copyInviteLink, leaveOnlineMode,
  TURN_DURATION_SEC, notifyOnlineLeft, requestOnlineRematch, sendOnlineEmote, showEmoteBubble
} from './online.js';
import { clearBotTimers, runBotTurnStep } from './bot.js';

let totalWins = 0;
try {
  totalWins = Math.max(0, Number(localStorage.getItem('duel_pahlawan_wins_v1')) || 0);
} catch (e) {}

function saveWins() {
  try {
    localStorage.setItem('duel_pahlawan_wins_v1', String(totalWins));
  } catch (e) {}
}

let uid = 1;
let state = null;
let dragState = null;

const el = {
  canvas: document.getElementById('fxCanvas'),
  turnPill: document.getElementById('turnPill'),
  homeScreen: document.getElementById('homeScreen'),
  homeWinsChip: document.getElementById('homeWinsChip'),
  commanderPicker: document.getElementById('commanderPicker'),
  playBotBtn: document.getElementById('playBotBtn'),
  homeSettingsBtn: document.getElementById('homeSettingsBtn'),
  homeBtn: document.getElementById('homeBtn'),
  roomPillBar: document.getElementById('roomPillBar'),
  onlineTimerTrack: document.getElementById('onlineTimerTrack'),
  onlineTimerFill: document.getElementById('onlineTimerFill'),
  playerTimerTrack: document.getElementById('playerTimerTrack'),
  playerTimerFill: document.getElementById('playerTimerFill'),
  emoteWrap: document.getElementById('emoteWrap'),
  emoteToggleBtn: document.getElementById('emoteToggleBtn'),
  emoteMenu: document.getElementById('emoteMenu'),
  onlineBtn: document.getElementById('onlineBtn'),
  enemyNameText: document.getElementById('enemyNameText'),
  playerNameText: document.getElementById('playerNameText'),
  onlineModal: document.getElementById('onlineModal'),
  onlineViewChoice: document.getElementById('onlineViewChoice'),
  chooseCreateBtn: document.getElementById('chooseCreateBtn'),
  chooseJoinBtn: document.getElementById('chooseJoinBtn'),
  onlineViewHost: document.getElementById('onlineViewHost'),
  hostRoomCode: document.getElementById('hostRoomCode'),
  copyInviteBtn: document.getElementById('copyInviteBtn'),
  hostStatus: document.getElementById('hostStatus'),
  cancelHostBtn: document.getElementById('cancelHostBtn'),
  onlineViewJoin: document.getElementById('onlineViewJoin'),
  roomCodeInput: document.getElementById('roomCodeInput'),
  joinRoomBtn: document.getElementById('joinRoomBtn'),
  refreshRoomsBtn: document.getElementById('refreshRoomsBtn'),
  roomList: document.getElementById('roomList'),
  joinStatus: document.getElementById('joinStatus'),
  backFromJoinBtn: document.getElementById('backFromJoinBtn'),
  onlineViewActive: document.getElementById('onlineViewActive'),
  activeRoomCode: document.getElementById('activeRoomCode'),
  copyInviteActiveBtn: document.getElementById('copyInviteActiveBtn'),
  activeOnlineStatus: document.getElementById('activeOnlineStatus'),
  leaveOnlineBtn: document.getElementById('leaveOnlineBtn'),
  closeActiveOnlineBtn: document.getElementById('closeActiveOnlineBtn'),
  onlineChoiceFooter: document.getElementById('onlineChoiceFooter'),
  closeOnlineBtn: document.getElementById('closeOnlineBtn'),
  rulesBtn: document.getElementById('rulesBtn'),
  settingsBtn: document.getElementById('settingsBtn'),
  settingsModal: document.getElementById('settingsModal'),
  closeSettingsBtn: document.getElementById('closeSettingsBtn'),
  sfxVolumeRange: document.getElementById('sfxVolumeRange'),
  sfxVolumeVal: document.getElementById('sfxVolumeVal'),
  musicVolumeRange: document.getElementById('musicVolumeRange'),
  musicVolumeVal: document.getElementById('musicVolumeVal'),
  musicThemePills: document.getElementById('musicThemePills'),
  enemyCommander: document.getElementById('enemyCommander'),
  enemyHpBar: document.getElementById('enemyHpBar'),
  enemyHpText: document.getElementById('enemyHpText'),
  enemyManaText: document.getElementById('enemyManaText'),
  enemyManaGems: document.getElementById('enemyManaGems'),
  enemyHandInfo: document.getElementById('enemyHandInfo'),
  enemyBoard: document.getElementById('enemyBoard'),
  playerBoard: document.getElementById('playerBoard'),
  playerCommander: document.getElementById('playerCommander'),
  playerHpBar: document.getElementById('playerHpBar'),
  playerHpText: document.getElementById('playerHpText'),
  playerManaText: document.getElementById('playerManaText'),
  playerManaGems: document.getElementById('playerManaGems'),
  playerDeckInfo: document.getElementById('playerDeckInfo'),
  playerHand: document.getElementById('playerHand'),
  skillBtn: document.getElementById('skillBtn'),
  endTurnBtn: document.getElementById('endTurnBtn'),
  rulesModal: document.getElementById('rulesModal'),
  closeRulesBtn: document.getElementById('closeRulesBtn'),
  confirmHomeModal: document.getElementById('confirmHomeModal'),
  confirmHomeDesc: document.getElementById('confirmHomeDesc'),
  cancelLeaveHomeBtn: document.getElementById('cancelLeaveHomeBtn'),
  confirmLeaveHomeBtn: document.getElementById('confirmLeaveHomeBtn'),
  overModal: document.getElementById('overModal'),
  overEmblem: document.getElementById('overEmblem'),
  overBadge: document.getElementById('overBadge'),
  overTitle: document.getElementById('overTitle'),
  overDesc: document.getElementById('overDesc'),
  overStatTurns: document.getElementById('overStatTurns'),
  overStatHp: document.getElementById('overStatHp'),
  overStatWins: document.getElementById('overStatWins'),
  overRematchStatus: document.getElementById('overRematchStatus'),
  overHomeBtn: document.getElementById('overHomeBtn'),
  playAgainBtn: document.getElementById('playAgainBtn')
};

// Populate home-fan art from HERO_ART (single source of truth)
document.querySelectorAll('.home-fan img[data-art]').forEach((img) => {
  const key = img.getAttribute('data-art');
  if (HERO_ART[key]) img.src = HERO_ART[key];
});

const CMD_KEY = 'duel_pahlawan_commander';
let selectedCommander = (() => {
  try {
    const saved = localStorage.getItem(CMD_KEY);
    return saved && COMMANDERS[saved] ? saved : 'light';
  } catch {
    return 'light';
  }
})();

export function getSelectedCommander() {
  return selectedCommander;
}

function syncCommanderPickerUI() {
  if (!el.commanderPicker) return;
  el.commanderPicker.querySelectorAll('.cmd-pick').forEach((btn) => {
    btn.classList.toggle('active', btn.getAttribute('data-cmd') === selectedCommander);
  });
}

if (el.commanderPicker) {
  syncCommanderPickerUI();
  el.commanderPicker.querySelectorAll('.cmd-pick').forEach((btn) => {
    btn.addEventListener('click', () => {
      const id = btn.getAttribute('data-cmd');
      if (!COMMANDERS[id]) return;
      selectedCommander = id;
      try { localStorage.setItem(CMD_KEY, id); } catch {}
      syncCommanderPickerUI();
      ensureAudio();
      SFX.turn();
    });
  });
}

function triggerScreenShake() {
  const app = document.querySelector('.app');
  if (!app) return;
  app.classList.remove('screen-shake');
  void app.offsetWidth;
  app.classList.add('screen-shake');
  setTimeout(() => app.classList.remove('screen-shake'), 340);
}

// ================= DECK & STATE =================
function buildDeck() {
  const counts = {
    archer: 3, assassin: 3, knight: 3, guardian: 3,
    mage: 2, dragon: 2, vampire: 2, fireball: 2, storm: 2, blessing: 2
  };
  const deck = [];
  for (const tpl of CARD_TEMPLATES) {
    const n = counts[tpl.key] || 2;
    for (let i = 0; i < n; i++) deck.push({ ...tpl, id: uid++ });
  }
  for (let i = deck.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [deck[i], deck[j]] = [deck[j], deck[i]];
  }
  return deck;
}

function startGame(keepOnline = false) {
  clearBotTimers();
  if (!keepOnline && online.active && online.mySide !== 'player') {
    setBanner('Hanya Host (Pemain 1) yang bisa memulai ulang duel online.');
    return;
  }
  state = {
    rev: 1,
    turnNumber: 1,
    activeSide: 'player',
    gameOver: false,
    selectedAttackerId: null,
    pendingSpellId: null,
    banner: 'Giliran 1 — Seret (drag & drop) atau klik kartu biru ke arena!',
    player: {
      hp: MAX_HP, maxMana: 2, mana: 2, skillUsed: false, commanderId: selectedCommander,
      deck: buildDeck(), hand: [], board: []
    },
    enemy: {
      hp: MAX_HP, maxMana: 1, mana: 1, skillUsed: false, commanderId: 'light',
      deck: buildDeck(), hand: [], board: []
    }
  };

  for (let i = 0; i < 4; i++) drawCard('player');
  for (let i = 0; i < 3; i++) drawCard('enemy');

  el.overModal.classList.remove('open');
  render();
  if (online.active && online.mySide === 'player' && online.connected) {
    pushOnlineState();
  }
}

function drawCard(side) {
  const actor = state[side];
  if (actor.deck.length === 0) actor.deck = buildDeck();
  if (actor.hand.length >= MAX_HAND) return null;
  const card = actor.deck.pop();
  actor.hand.push(card);
  return card;
}

function setBanner(msg) {
  if (state) state.banner = msg;
}

function hasGuard(side) {
  return state[side].board.some(u => u.guard && u.hp > 0);
}

function clearSelection() {
  state.selectedAttackerId = null;
  state.pendingSpellId = null;
}

// ================= PLAY CARDS & EFFECTS =================
function summonHero(side, card) {
  const actor = state[side];
  const oppSide = side === 'player' ? 'enemy' : 'player';
  const opp = state[oppSide];

  const unit = {
    id: uid++,
    key: card.key,
    name: card.name,
    art: card.art,
    atk: card.atk,
    hp: card.hp,
    maxHp: card.hp,
    guard: !!card.guard,
    rush: !!card.rush,
    canAttack: !!card.rush,
    frozen: false,
    justSummoned: true
  };

  actor.board.push(unit);
  SFX.summon();

  if (card.onPlay === 'snipe2') {
    opp.hp = Math.max(0, opp.hp - 2);
    SFX.spell();
    const cmdEl = oppSide === oppSideKey() ? el.enemyCommander : el.playerCommander;
    floatNumber(cmdEl, '-2', 'dmg');
    burstElement(cmdEl, ['#fde047', '#f97316', '#ffffff'], 20);
    setBanner(card.name + ' menembakkan panah surya (-2 HP Komandan)!');
  } else if (card.onPlay === 'heal3') {
    const healed = Math.min(MAX_HP - actor.hp, 3);
    actor.hp += healed;
    SFX.heal();
    const cmdEl = side === mySideKey() ? el.playerCommander : el.enemyCommander;
    floatNumber(cmdEl, '+' + (healed || 3), 'heal');
    burstElement(cmdEl, ['#4ade80', '#fde047', '#ffffff'], 18);
    setBanner(card.name + ' memulihkan +3 HP Komandan!');
  } else if (card.onPlay === 'freeze') {
    if (opp.board.length > 0) {
      const victim = opp.board[Math.floor(Math.random() * opp.board.length)];
      victim.frozen = true;
      victim.canAttack = false;
      victim.hp -= 1;
      SFX.freeze();
      setBanner(card.name + ' membekukan ' + victim.name + ' (-1 HP)!');
      cleanupDeadUnits();
    } else {
      setBanner(card.name + ' memasuki arena!');
    }
  } else if (card.onPlay === 'aoe2') {
    SFX.spell();
    opp.board.forEach(u => { u.hp -= 2; });
    burstElement(oppSide === oppSideKey() ? el.enemyBoard : el.playerBoard, ['#38bdf8', '#fde047', '#ffffff'], 34);
    setBanner('Naga Petir menyambar semua pahlawan musuh (-2 HP)!');
    cleanupDeadUnits();
  } else {
    setBanner((online.active ? (side === 'player' ? 'Pemain 1' : 'Pemain 2') : (side === 'player' ? 'Kamu' : 'Bot')) + ' memanggil ' + card.name + '!');
  }

  checkWinCondition();
}

function castSpell(side, card, targetType, targetId) {
  const actor = state[side];
  const oppSide = side === 'player' ? 'enemy' : 'player';
  const opp = state[oppSide];
  const fromCmdDom = side === mySideKey() ? el.playerCommander : el.enemyCommander;
  let spellTargetDom = null;

  if (card.spellType === 'aoe') {
    SFX.spell();
    triggerScreenShake();
    opp.board.forEach((u) => {
      u.hp -= card.power;
      const dom = document.querySelector('[data-unit-id="' + u.id + '"]');
      flashBetweenElements(fromCmdDom, dom || (oppSide === oppSideKey() ? el.enemyCommander : el.playerCommander), '#f97316');
      floatNumber(dom, '-' + card.power, 'dmg');
      burstElement(dom, ['#38bdf8', '#f97316', '#fde047'], 20);
    });
    spellTargetDom = oppSide === oppSideKey() ? el.enemyCommander : el.playerCommander;
    cleanupDeadUnits();
  } else if (card.spellType === 'damage') {
    SFX.spell();
    if (targetType === 'commander') {
      opp.hp = Math.max(0, opp.hp - card.power);
      const dom = oppSide === oppSideKey() ? el.enemyCommander : el.playerCommander;
      spellTargetDom = dom;
      flashBetweenElements(fromCmdDom, dom, '#f97316');
      floatNumber(dom, '-' + card.power, 'dmg');
      burstElement(dom, ['#f97316', '#ef4444', '#fde047'], 26);
      setBanner('Bola Api menghantam Komandan (-' + card.power + ' HP)!');
    } else {
      const unit = opp.board.find(u => u.id === targetId);
      if (unit) {
        unit.hp -= card.power;
        const dom = document.querySelector('[data-unit-id="' + unit.id + '"]');
        spellTargetDom = dom;
        flashBetweenElements(fromCmdDom, dom, '#f97316');
        floatNumber(dom, '-' + card.power, 'dmg');
        burstElement(dom, ['#f97316', '#ef4444', '#fde047'], 24);
        setBanner('Bola Api membakar ' + unit.name + ' (-' + card.power + ' HP)!');
        cleanupDeadUnits();
      }
    }
  } else if (card.spellType === 'buff') {
    SFX.heal();
    if (targetType === 'commander') {
      const healed = Math.min(MAX_HP - actor.hp, 4);
      actor.hp += healed;
      const dom = side === mySideKey() ? el.playerCommander : el.enemyCommander;
      spellTargetDom = dom;
      flashBetweenElements(fromCmdDom, dom, '#22c55e');
      floatNumber(dom, '+' + (healed || 4), 'heal');
      burstElement(dom, ['#4ade80', '#fde047', '#ffffff'], 22);
      setBanner('Berkah Cahaya memulihkan +4 HP Komandan!');
    } else {
      const unit = actor.board.find(u => u.id === targetId);
      if (unit) {
        unit.atk += 2;
        unit.hp += 2;
        unit.maxHp += 2;
        const dom = document.querySelector('[data-unit-id="' + unit.id + '"]');
        spellTargetDom = dom;
        flashBetweenElements(fromCmdDom, dom, '#22c55e');
        floatNumber(dom, '+2/+2', 'buff');
        burstElement(dom, ['#fde047', '#4ade80', '#ffffff'], 22);
        setBanner(unit.name + ' diperkuat oleh Berkah Cahaya (+2/+2)!');
      }
    }
  }

  if (side !== mySideKey() && spellTargetDom) {
    showEmoteBubble(spellTargetDom, (card.icon || '✨') + ' ' + card.name);
  }

  state.lastAction = {
    type: 'spell',
    side,
    cardName: card.name,
    cardIcon: card.icon || '✨',
    spellType: card.spellType,
    toType: targetType,
    toId: targetId,
    val: (card.spellType === 'damage' || card.spellType === 'aoe') ? card.power : (targetType === 'commander' ? 4 : '+2/+2'),
    at: Date.now()
  };

  checkWinCondition();
}

function executeAttack(attackerSide, attackerId, targetType, targetId) {
  const atkActor = state[attackerSide];
  const defSide = attackerSide === 'player' ? 'enemy' : 'player';
  const defActor = state[defSide];

  const attacker = atkActor.board.find(u => u.id === attackerId);
  if (!attacker || !attacker.canAttack || attacker.frozen) return;

  if (hasGuard(defSide)) {
    if (targetType === 'commander') {
      setBanner('Serang pahlawan Tameng musuh terlebih dulu!');
      return;
    }
    const tUnit = defActor.board.find(u => u.id === targetId);
    if (!tUnit || !tUnit.guard) {
      setBanner('Serang pahlawan Tameng musuh terlebih dulu!');
      return;
    }
  }

  attacker.canAttack = false;
  SFX.hit();

  const atkDom = document.querySelector('[data-unit-id="' + attacker.id + '"]');
  if (atkDom) {
    atkDom.classList.add(attackerSide === mySideKey() ? 'lunge-up' : 'lunge-down');
  }

  let counterDmg = 0;
  if (targetType === 'commander') {
    defActor.hp = Math.max(0, defActor.hp - attacker.atk);
    const cmdDom = defSide === oppSideKey() ? el.enemyCommander : el.playerCommander;
    flashBetweenElements(atkDom, cmdDom, '#ef4444');
    floatNumber(cmdDom, '-' + attacker.atk, 'dmg');
    burstElement(cmdDom, ['#ef4444', '#f97316', '#fde047'], 26);
    setBanner(attacker.name + ' menyerang Komandan (-' + attacker.atk + ' HP)!');
  } else {
    const defender = defActor.board.find(u => u.id === targetId);
    if (!defender) return;
    counterDmg = defender.atk;
    defender.hp -= attacker.atk;
    attacker.hp -= defender.atk;

    const defDom = document.querySelector('[data-unit-id="' + defender.id + '"]');
    flashBetweenElements(atkDom, defDom, '#ef4444');
    floatNumber(defDom, '-' + attacker.atk, 'dmg');
    floatNumber(atkDom, '-' + defender.atk, 'dmg');
    burstElement(defDom, ['#ef4444', '#f97316', '#ffffff'], 22);
    if (attacker.hp <= 0) burstElement(atkDom, ['#ef4444', '#f97316', '#ffffff'], 20);
    setBanner(attacker.name + ' bertarung melawan ' + defender.name + '!');
    cleanupDeadUnits();
  }

  if (attacker.atk >= 5) triggerScreenShake();

  if (attacker.lifesteal && attacker.atk > 0) {
    const healed = Math.min(MAX_HP - atkActor.hp, attacker.atk);
    atkActor.hp += healed;
    const atkCmdDom = attackerSide === mySideKey() ? el.playerCommander : el.enemyCommander;
    if (healed > 0) {
      floatNumber(atkCmdDom, '+' + healed, 'heal');
      burstElement(atkCmdDom, ['#4ade80', '#f43f5e', '#ffffff'], 16);
    }
  }

  state.lastAction = {
    type: 'attack',
    side: attackerSide,
    fromId: attacker.id,
    toSide: defSide,
    toType: targetType,
    toId: targetId,
    dmg: attacker.atk,
    counterDmg,
    at: Date.now()
  };

  clearSelection();
  checkWinCondition();
  render();
}

function cleanupDeadUnits() {
  for (const side of ['player', 'enemy']) {
    const dead = state[side].board.filter(u => u.hp <= 0);
    dead.forEach(u => {
      const dom = document.querySelector('[data-unit-id="' + u.id + '"]');
      burstElement(dom, ['#94a3b8', '#ef4444', '#fde047'], 20);
    });
    state[side].board = state[side].board.filter(u => u.hp > 0);
  }
}

function showOutcomeModal(isWin, oppLabel, customDesc = '') {
  triggerScreenShake();
  const me = mySideKey();
  el.overModal.classList.toggle('is-win', isWin);
  el.overModal.classList.toggle('is-lose', !isWin);
  el.overEmblem.textContent = isWin ? '🏆' : '💀';
  el.overBadge.textContent = isWin ? 'VICTORY' : 'DEFEAT';
  el.overTitle.textContent = isWin ? 'Kemenangan Mutlak!' : 'Kamu Terkalahkan';
  el.overDesc.textContent = customDesc || (isWin
    ? 'Kamu berhasil menaklukkan ' + oppLabel + ' di arena!'
    : oppLabel + ' berhasil menembus pertahananmu. Coba strategi baru!');
  el.overStatTurns.textContent = String(state.turnNumber);
  el.overStatHp.textContent = Math.max(0, state[me].hp) + ' HP';
  el.overStatWins.textContent = String(totalWins);

  if (online.active && online.opponentLeft) {
    el.playAgainBtn.disabled = true;
    el.playAgainBtn.textContent = 'Lawan Sudah Keluar';
    el.overRematchStatus.classList.add('visible', 'left');
    el.overRematchStatus.textContent = 'Lawan sudah meninggalkan room.';
  } else {
    el.playAgainBtn.disabled = false;
    el.playAgainBtn.textContent = '⚔️ Duel Lagi';
    el.overRematchStatus.classList.remove('visible', 'left');
    el.overRematchStatus.textContent = '';
  }

  el.overModal.classList.add('open');
}

function checkWinCondition(customDesc = '') {
  if (state.gameOver) return;
  const me = mySideKey();
  const opp = oppSideKey();
  const oppLabel = online.active ? 'Lawan Online' : 'Raja Kegelapan';
  if (state[opp].hp <= 0) {
    state.gameOver = true;
    clearBotTimers();
    totalWins += 1;
    saveWins();
    SFX.win();
    MusicEngine.playOutcomeCadence(true);
    burstElement(el.enemyCommander, ['#fde047', '#22c55e', '#38bdf8', '#f97316'], 55);
    showOutcomeModal(true, oppLabel, customDesc);
  } else if (state[me].hp <= 0) {
    state.gameOver = true;
    clearBotTimers();
    SFX.lose();
    MusicEngine.playOutcomeCadence(false);
    burstElement(el.playerCommander, ['#ef4444', '#a855f7', '#94a3b8'], 45);
    showOutcomeModal(false, oppLabel, customDesc);
  }
}

// ================= TURN MANAGEMENT =================
const botCtx = {
  getState: () => state,
  el, summonHero, castSpell, executeAttack,
  checkWinCondition, startPlayerTurn, render, setBanner,
  SFX, floatNumber, burstElement, flashBetweenElements, showEmoteBubble
};

function advanceTurnState(nextSide) {
  if (nextSide === 'player') state.turnNumber += 1;
  state.activeSide = nextSide;
  SFX.turn();

  const nextActor = state[nextSide];
  nextActor.maxMana = Math.min(10, nextActor.maxMana + 1);
  nextActor.mana = nextActor.maxMana;
  nextActor.skillUsed = false;
  drawCard(nextSide);
  nextActor.board.forEach(u => {
    u.justSummoned = false;
    if (u.frozen) {
      u.frozen = false;
      u.canAttack = false;
    } else {
      u.canAttack = true;
    }
  });
}

function endPlayerTurn() {
  const me = mySideKey();
  const opp = oppSideKey();
  if (state.gameOver || state.activeSide !== me) return;
  if (online.active && !online.connected) {
    setBanner('Menunggu teman bergabung ke Room ' + online.roomCode + '...');
    return;
  }
  clearSelection();
  advanceTurnState(opp);

  if (online.active) {
    state.turnStartedAt = Date.now();
    state.banner = '';
    render();
    pushOnlineState();
  } else {
    setBanner('Giliran Raja Kegelapan (Bot)...');
    render();
    runBotTurnStep(botCtx);
  }
}

function forcePassToMe() {
  const me = mySideKey();
  if (!online.active || !online.connected || state.gameOver || state.activeSide === me) return;
  clearSelection();
  advanceTurnState(me);
  state.turnStartedAt = Date.now();
  state.banner = '';
  render();
  pushOnlineState();
}

function startPlayerTurn() {
  if (state.gameOver) return;
  state.activeSide = 'player';
  state.turnNumber += 1;
  const p = state.player;
  p.maxMana = Math.min(10, p.maxMana + 1);
  p.mana = p.maxMana;
  p.skillUsed = false;
  drawCard('player');
  p.board.forEach(u => {
    u.justSummoned = false;
    if (u.frozen) {
      u.frozen = false;
      u.canAttack = false;
    } else {
      u.canAttack = true;
    }
  });
  SFX.turn();
  setBanner('Giliran ' + state.turnNumber + ' — Giliran Kamu! Mana terisi ' + p.mana + '/' + p.maxMana + '.');
  render();
}

// ================= PLAYER INTERACTIONS =================
function onHandCardClick(card) {
  const me = mySideKey();
  if (state.gameOver || state.activeSide !== me) return;
  if (online.active && !online.connected) return;
  ensureAudio();
  const actor = state[me];

  if (card.cost > actor.mana) {
    setBanner('Mana tidak cukup! Butuh ' + card.cost + ' Mana.');
    return;
  }

  if (card.kind === 'hero') {
    if (actor.board.length >= MAX_BOARD) {
      setBanner('Arena penuh (maks 4 pahlawan)! Serang dulu atau pakai Sihir.');
      return;
    }
    clearSelection();
    actor.mana -= card.cost;
    actor.hand = actor.hand.filter(c => c.id !== card.id);
    summonHero(me, card);
    render();
    if (online.active) pushOnlineState();
  } else if (card.spellType === 'aoe') {
    clearSelection();
    actor.mana -= card.cost;
    actor.hand = actor.hand.filter(c => c.id !== card.id);
    castSpell(me, card, 'aoe', null);
    render();
    if (online.active) pushOnlineState();
  } else {
    if (state.pendingSpellId === card.id) {
      clearSelection();
      setBanner('Pemilihan target dibatalkan.');
    } else {
      state.selectedAttackerId = null;
      state.pendingSpellId = card.id;
      setBanner(
        card.spellType === 'damage'
          ? 'Pilih musuh atau Komandan musuh untuk ' + card.name + '!'
          : 'Pilih pahlawanmu (+2/+2) atau Komandanmu (+4 HP)!'
      );
    }
    render();
  }
}

function onPlayerUnitClick(unit) {
  const me = mySideKey();
  const opp = oppSideKey();
  if (state.gameOver || state.activeSide !== me) return;
  ensureAudio();
  const actor = state[me];

  if (state.pendingSpellId) {
    const spell = actor.hand.find(c => c.id === state.pendingSpellId);
    if (spell && spell.spellType === 'buff') {
      actor.mana -= spell.cost;
      actor.hand = actor.hand.filter(c => c.id !== spell.id);
      clearSelection();
      castSpell(me, spell, 'unit', unit.id);
      render();
      if (online.active) pushOnlineState();
      return;
    }
  }

  if (unit.frozen) {
    setBanner(unit.name + ' sedang beku di giliran ini!');
    return;
  }
  if (!unit.canAttack) {
    setBanner(unit.name + ' belum siap menyerang di giliran ini.');
    return;
  }

  if (state.selectedAttackerId === unit.id) {
    state.selectedAttackerId = null;
    setBanner('Batal memilih penyerang.');
  } else {
    state.pendingSpellId = null;
    state.selectedAttackerId = unit.id;
    setBanner(
      hasGuard(opp)
        ? unit.name + ' siap! Klik pahlawan Tameng musuh untuk menyerang.'
        : unit.name + ' siap! Klik pahlawan musuh atau Komandan musuh.'
    );
  }
  render();
}

function onEnemyUnitClick(unit) {
  const me = mySideKey();
  if (state.gameOver || state.activeSide !== me) return;
  ensureAudio();
  const actor = state[me];

  if (state.pendingSpellId) {
    const spell = actor.hand.find(c => c.id === state.pendingSpellId);
    if (spell && spell.spellType === 'damage') {
      actor.mana -= spell.cost;
      actor.hand = actor.hand.filter(c => c.id !== spell.id);
      clearSelection();
      castSpell(me, spell, 'unit', unit.id);
      render();
      if (online.active) pushOnlineState();
    }
    return;
  }

  if (state.selectedAttackerId) {
    executeAttack(me, state.selectedAttackerId, 'unit', unit.id);
    if (online.active) pushOnlineState();
  }
}

el.enemyCommander.addEventListener('click', () => {
  const me = mySideKey();
  if (state.gameOver || state.activeSide !== me) return;
  ensureAudio();
  const actor = state[me];

  if (state.pendingSpellId) {
    const spell = actor.hand.find(c => c.id === state.pendingSpellId);
    if (spell && spell.spellType === 'damage') {
      actor.mana -= spell.cost;
      actor.hand = actor.hand.filter(c => c.id !== spell.id);
      clearSelection();
      castSpell(me, spell, 'commander', null);
      render();
      if (online.active) pushOnlineState();
    }
    return;
  }

  if (state.selectedAttackerId) {
    executeAttack(me, state.selectedAttackerId, 'commander', null);
    if (online.active) pushOnlineState();
  }
});

el.playerCommander.addEventListener('click', () => {
  const me = mySideKey();
  if (state.gameOver || state.activeSide !== me) return;
  ensureAudio();
  const actor = state[me];

  if (state.pendingSpellId) {
    const spell = actor.hand.find(c => c.id === state.pendingSpellId);
    if (spell && spell.spellType === 'buff') {
      actor.mana -= spell.cost;
      actor.hand = actor.hand.filter(c => c.id !== spell.id);
      clearSelection();
      castSpell(me, spell, 'commander', null);
      render();
      if (online.active) pushOnlineState();
    }
  }
});

el.skillBtn.addEventListener('click', () => {
  const me = mySideKey();
  const opp = oppSideKey();
  if (state.gameOver || state.activeSide !== me) return;
  if (online.active && !online.connected) return;
  ensureAudio();
  const actor = state[me];
  if (actor.skillUsed || actor.mana < 2) return;

  const cmdId = actor.commanderId || 'light';
  if (cmdId === 'shadow' && actor.board.length >= MAX_BOARD) {
    showTurnToast('Arena Penuh!', true);
    return;
  }

  clearSelection();
  actor.skillUsed = true;
  actor.mana -= 2;

  if (cmdId === 'nature') {
    const healed = Math.min(MAX_HP - actor.hp, 3);
    actor.hp += healed;
    SFX.heal();
    floatNumber(el.playerCommander, '+' + (healed || 3), 'heal');
    burstElement(el.playerCommander, ['#4ade80', '#fde047', '#ffffff'], 22);
    state.lastAction = {
      type: 'skill',
      skillType: 'nature',
      label: '💚 Pulih +3',
      side: me,
      toSide: me,
      dmg: 0,
      at: Date.now()
    };
  } else if (cmdId === 'shadow') {
    summonHero(me, {
      key: 'wolf',
      name: 'Serigala Bayangan',
      kind: 'hero',
      cost: 0,
      atk: 2,
      hp: 1,
      rush: true,
      art: HERO_ART.wolf
    });
    state.lastAction = {
      type: 'skill',
      skillType: 'shadow',
      label: '🐺 Panggil Serigala',
      side: me,
      toSide: me,
      dmg: 0,
      at: Date.now()
    };
  } else {
    state[opp].hp = Math.max(0, state[opp].hp - 2);
    SFX.spell();
    flashBetweenElements(el.playerCommander, el.enemyCommander, '#38bdf8');
    floatNumber(el.enemyCommander, '-2', 'dmg');
    burstElement(el.enemyCommander, ['#38bdf8', '#fde047', '#ffffff'], 24);
    state.lastAction = {
      type: 'skill',
      skillType: 'light',
      label: '⚡ Sinar',
      side: me,
      toSide: opp,
      dmg: 2,
      at: Date.now()
    };
  }

  checkWinCondition();
  render();
  if (online.active) pushOnlineState();
});

let localTurnStartMs = Date.now();
let lastTurnKey = '';

function updateOnlineTurnTimer() {
  const homeVisible = el.homeScreen && !el.homeScreen.classList.contains('hidden');
  if (homeVisible || !state || state.gameOver || (online.active && !online.connected)) {
    lastTurnKey = '';
    el.onlineTimerTrack.classList.remove('visible', 'urgent');
    if (el.playerTimerTrack) el.playerTimerTrack.classList.remove('visible', 'urgent');
    return;
  }
  el.onlineTimerTrack.classList.add('visible');
  if (el.playerTimerTrack) el.playerTimerTrack.classList.add('visible');

  const isMyTurn = state.activeSide === mySideKey();

  // Saat lawan Bot: bar biru statis 100% sebagai penanda giliran tanpa hitung mundur
  if (!online.active) {
    lastTurnKey = '';
    el.onlineTimerTrack.classList.remove('urgent');
    if (el.playerTimerTrack) el.playerTimerTrack.classList.remove('urgent');
    if (isMyTurn) {
      if (el.playerTimerFill) el.playerTimerFill.style.width = '100%';
      el.onlineTimerFill.style.width = '0%';
    } else {
      el.onlineTimerFill.style.width = '100%';
      if (el.playerTimerFill) el.playerTimerFill.style.width = '0%';
    }
    return;
  }

  const turnKey = state.turnNumber + ':' + state.activeSide + ':' + online.roomCode;
  if (turnKey !== lastTurnKey) {
    lastTurnKey = turnKey;
    localTurnStartMs = Date.now();
  }

  const totalMs = TURN_DURATION_SEC * 1000;
  const elapsedMs = Date.now() - localTurnStartMs;
  const remMs = totalMs - elapsedMs;
  const pct = Math.max(0, Math.min(100, (remMs / totalMs) * 100)).toFixed(1) + '%';
  const isUrgent = remMs <= 10000;

  if (isMyTurn) {
    if (el.playerTimerFill) el.playerTimerFill.style.width = pct;
    if (el.playerTimerTrack) el.playerTimerTrack.classList.toggle('urgent', isUrgent);
    el.onlineTimerFill.style.width = '0%';
    el.onlineTimerTrack.classList.remove('urgent');
  } else {
    el.onlineTimerFill.style.width = pct;
    el.onlineTimerTrack.classList.toggle('urgent', isUrgent);
    if (el.playerTimerFill) el.playerTimerFill.style.width = '0%';
    if (el.playerTimerTrack) el.playerTimerTrack.classList.remove('urgent');
  }

  if (remMs <= 0 && isMyTurn) {
    endPlayerTurn();
  } else if (remMs <= -3000 && !isMyTurn) {
    forcePassToMe();
  }
}

setInterval(updateOnlineTurnTimer, 500);

el.emoteToggleBtn.addEventListener('click', (e) => {
  e.stopPropagation();
  ensureAudio();
  el.emoteMenu.classList.toggle('open');
});

el.emoteMenu.querySelectorAll('.emote-opt').forEach((btn) => {
  btn.addEventListener('click', (e) => {
    e.stopPropagation();
    ensureAudio();
    const text = btn.getAttribute('data-emote');
    if (online.active && online.connected) {
      sendOnlineEmote(text);
    } else {
      showEmoteBubble(el.playerCommander, text);
      const botReplies = ['👹 Menarik!', '🔥 Seru!', '😈 Hati-hati!', '🤝 GG'];
      const reply = botReplies[Math.floor(Math.random() * botReplies.length)];
      setTimeout(() => {
        if (!online.active && !state.gameOver && el.homeScreen.classList.contains('hidden')) {
          showEmoteBubble(el.enemyCommander, reply);
          SFX.turn();
        }
      }, 750);
    }
    el.emoteMenu.classList.remove('open');
  });
});

document.addEventListener('click', (e) => {
  if (el.emoteMenu.classList.contains('open') && !e.target.closest('.emote-wrap')) {
    el.emoteMenu.classList.remove('open');
  }
  if (suppressNextClick) return;
  if (!state.selectedAttackerId && !state.pendingSpellId) return;
  if (e.target.closest('.unit-card, #enemyCommander, #playerCommander, .hand-card, button, .modal-backdrop')) return;
  clearSelection();
  setBanner('Pemilihan target dibatalkan.');
  render();
});

el.endTurnBtn.addEventListener('click', () => {
  ensureAudio();
  endPlayerTurn();
});

el.rulesBtn.addEventListener('click', () => {
  ensureAudio();
  el.rulesModal.classList.add('open');
  MusicEngine.syncToGameState();
});
el.closeRulesBtn.addEventListener('click', () => {
  el.rulesModal.classList.remove('open');
  MusicEngine.syncToGameState();
});
el.rulesModal.addEventListener('click', (e) => {
  if (e.target === el.rulesModal) {
    el.rulesModal.classList.remove('open');
    MusicEngine.syncToGameState();
  }
});

function syncSettingsUI() {
  const sfxPct = Math.round(getSfxVolume() * 100);
  const musicPct = Math.round(getMusicVolume() * 100);
  const activeTheme = getMusicTheme();
  if (el.sfxVolumeRange) el.sfxVolumeRange.value = String(sfxPct);
  if (el.sfxVolumeVal) el.sfxVolumeVal.textContent = sfxPct + '%';
  if (el.musicVolumeRange) el.musicVolumeRange.value = String(musicPct);
  if (el.musicVolumeVal) el.musicVolumeVal.textContent = musicPct + '%';
  if (el.musicThemePills) {
    el.musicThemePills.querySelectorAll('.theme-pill').forEach((btn) => {
      btn.classList.toggle('active', btn.getAttribute('data-theme') === activeTheme);
    });
  }
}

syncSettingsUI();

function openSettingsModal() {
  ensureAudio();
  syncSettingsUI();
  el.settingsModal.classList.add('open');
}

el.settingsBtn.addEventListener('click', openSettingsModal);
el.closeSettingsBtn.addEventListener('click', () => {
  el.settingsModal.classList.remove('open');
});
el.settingsModal.addEventListener('click', (e) => {
  if (e.target === el.settingsModal) el.settingsModal.classList.remove('open');
});

el.sfxVolumeRange.addEventListener('input', (e) => {
  const pct = Number(e.target.value);
  setSfxVolume(pct / 100);
  el.sfxVolumeVal.textContent = pct + '%';
});
el.sfxVolumeRange.addEventListener('change', () => {
  if (isSoundEnabled()) {
    ensureAudio();
    SFX.turn();
  }
});

el.musicVolumeRange.addEventListener('input', (e) => {
  const pct = Number(e.target.value);
  ensureAudio();
  setMusicVolume(pct / 100);
  el.musicVolumeVal.textContent = pct + '%';
});

if (el.musicThemePills) {
  el.musicThemePills.querySelectorAll('.theme-pill').forEach((btn) => {
    btn.addEventListener('click', () => {
      ensureAudio();
      setMusicTheme(btn.getAttribute('data-theme'));
      syncSettingsUI();
      SFX.turn();
    });
  });
}

el.playAgainBtn.addEventListener('click', () => {
  ensureAudio();
  if (online.active && online.connected) {
    requestOnlineRematch();
    return;
  }
  startGame(false);
});

document.addEventListener('keydown', (e) => {
  if (el.rulesModal.classList.contains('open')) {
    if (e.key === 'Escape') el.rulesModal.classList.remove('open');
    return;
  }
  if (el.settingsModal.classList.contains('open')) {
    if (e.key === 'Escape') el.settingsModal.classList.remove('open');
    return;
  }
  if (el.confirmHomeModal.classList.contains('open')) {
    if (e.key === 'Escape') el.confirmHomeModal.classList.remove('open');
    return;
  }
  if (el.overModal.classList.contains('open')) return;
  if (e.key === 'Escape') {
    clearSelection();
    render();
  } else if (e.key.toLowerCase() === 'e' && state.activeSide === mySideKey()) {
    ensureAudio();
    endPlayerTurn();
  }
});

// ================= DRAG & DROP (MOUSE + TOUCH) =================
let suppressNextClick = false;

function cleanupDragVisuals() {
  if (dragState && dragState.ghostEl) dragState.ghostEl.remove();
  if (dragState && dragState.sourceEl) dragState.sourceEl.classList.remove('dragging');
  el.playerBoard.classList.remove('drop-ready', 'drop-hover');
  el.playerHand.classList.remove('is-dragging');
  dragState = null;
}

window.addEventListener('dragstart', (e) => e.preventDefault());

function startCardDrag(e, card, sourceEl) {
  if (e.button !== undefined && e.button !== 0) return;
  if (e.pointerType !== 'touch') e.preventDefault();
  const me = mySideKey();
  if (state.gameOver || state.activeSide !== me) return;
  if (online.active && !online.connected) return;
  if (card.cost > state[me].mana) return;
  if (card.kind === 'hero' && state[me].board.length >= MAX_BOARD) return;

  ensureAudio();
  const rect = sourceEl.getBoundingClientRect();
  const isDirectDrop = card.kind === 'hero' || card.spellType === 'aoe';
  dragState = {
    mode: isDirectDrop ? 'summon' : 'spell',
    isHandCard: true,
    pointerType: e.pointerType || 'mouse',
    card, sourceEl, ghostEl: null, pointerId: e.pointerId,
    downX: e.clientX, downY: e.clientY,
    startX: rect.left + rect.width / 2, startY: rect.top + rect.height / 2,
    curX: e.clientX, curY: e.clientY,
    active: false,
    arrowColor: card.spellType === 'buff' ? '#22c55e' : '#f97316'
  };
}

function startUnitDrag(e, unit, sourceEl) {
  if (e.button !== undefined && e.button !== 0) return;
  e.preventDefault();
  if (state.gameOver || state.activeSide !== mySideKey()) return;
  if (state.pendingSpellId) return;
  if (!unit.canAttack || unit.frozen) return;

  ensureAudio();
  const rect = sourceEl.getBoundingClientRect();
  dragState = {
    mode: 'attack',
    isHandCard: false,
    pointerType: e.pointerType || 'mouse',
    unit, sourceEl, ghostEl: null, pointerId: e.pointerId,
    downX: e.clientX, downY: e.clientY,
    startX: rect.left + rect.width / 2, startY: rect.top + rect.height / 2,
    curX: e.clientX, curY: e.clientY,
    active: false,
    arrowColor: '#ef4444'
  };
}

function isPointInRect(x, y, rect) {
  return x >= rect.left && x <= rect.right && y >= rect.top && y <= rect.bottom;
}

function findDropTarget(x, y) {
  const stack = document.elementsFromPoint(x, y);
  for (const node of stack) {
    if (node.classList && node.classList.contains('unit-card')) {
      const unitId = Number(node.getAttribute('data-unit-id'));
      const isEnemy = !!node.closest('#enemyBoard');
      return { type: 'unit', side: isEnemy ? 'enemy' : 'player', id: unitId };
    }
    if (node.id === 'enemyCommander' || (node.closest && node.closest('#enemyCommander'))) {
      return { type: 'commander', side: 'enemy', id: null };
    }
    if (node.id === 'playerCommander' || (node.closest && node.closest('#playerCommander'))) {
      return { type: 'commander', side: 'player', id: null };
    }
  }
  return null;
}

window.addEventListener('pointermove', (e) => {
  if (!dragState || e.pointerId !== dragState.pointerId) return;
  dragState.curX = e.clientX;
  dragState.curY = e.clientY;

  if (!dragState.active) {
    const dx = e.clientX - dragState.downX;
    const dy = e.clientY - dragState.downY;
    const dist = Math.hypot(dx, dy);

    if (dragState.isHandCard && dragState.pointerType === 'touch') {
      if (dist < 10) return;
      // Geser kiri/kanan (atau ke bawah) -> biarkan browser scroll daftar kartu
      if (Math.abs(dx) > Math.abs(dy) || dy >= 0) {
        cleanupDragVisuals();
        return;
      }
      el.playerHand.classList.add('is-dragging');
    } else if (dist < 8) {
      return;
    }

    dragState.active = true;
    suppressNextClick = true;

    if (dragState.mode === 'summon') {
      dragState.sourceEl.classList.add('dragging');
      const ghost = dragState.sourceEl.cloneNode(true);
      ghost.classList.remove('dragging', 'playable');
      ghost.classList.add('drag-ghost');
      ghost.style.left = e.clientX + 'px';
      ghost.style.top = e.clientY + 'px';
      document.body.appendChild(ghost);
      dragState.ghostEl = ghost;
      el.playerBoard.classList.add('drop-ready');
      setBanner('Lepaskan ' + dragState.card.name + ' di arena untuk memanggil!');
    } else if (dragState.mode === 'spell') {
      state.selectedAttackerId = null;
      state.pendingSpellId = dragState.card.id;
      render();
      setBanner('Arahkan ' + dragState.card.name + ' ke target yang menyala lalu lepaskan!');
    } else if (dragState.mode === 'attack') {
      state.pendingSpellId = null;
      state.selectedAttackerId = dragState.unit.id;
      render();
      setBanner('Arahkan ' + dragState.unit.name + ' ke target musuh lalu lepaskan!');
    }
  }

  if (dragState.mode === 'summon' && dragState.ghostEl) {
    dragState.ghostEl.style.left = e.clientX + 'px';
    dragState.ghostEl.style.top = e.clientY + 'px';
    const bfRect = document.querySelector('.battlefield').getBoundingClientRect();
    const overArena = isPointInRect(e.clientX, e.clientY, bfRect);
    el.playerBoard.classList.toggle('drop-hover', overArena);
  }
});

window.addEventListener('pointerup', (e) => {
  if (!dragState || e.pointerId !== dragState.pointerId) return;
  const ds = dragState;
  const wasActive = ds.active;
  cleanupDragVisuals();
  if (!wasActive) return;

  setTimeout(() => { suppressNextClick = false; }, 40);

  const me = mySideKey();
  const actor = state[me];

  if (ds.mode === 'summon') {
    const bfRect = document.querySelector('.battlefield').getBoundingClientRect();
    if (isPointInRect(e.clientX, e.clientY, bfRect)) {
      if (ds.card.kind === 'hero' && actor.mana >= ds.card.cost && actor.board.length < MAX_BOARD) {
        clearSelection();
        actor.mana -= ds.card.cost;
        actor.hand = actor.hand.filter(c => c.id !== ds.card.id);
        summonHero(me, ds.card);
        render();
        if (online.active) pushOnlineState();
      } else if (ds.card.spellType === 'aoe' && actor.mana >= ds.card.cost) {
        clearSelection();
        actor.mana -= ds.card.cost;
        actor.hand = actor.hand.filter(c => c.id !== ds.card.id);
        castSpell(me, ds.card, 'aoe', null);
        render();
        if (online.active) pushOnlineState();
      }
    } else {
      render();
    }
    return;
  }

  const target = findDropTarget(e.clientX, e.clientY);

  if (ds.mode === 'spell') {
    const spell = actor.hand.find(c => c.id === ds.card.id);
    clearSelection();
    if (spell && target) {
      if (spell.spellType === 'damage' && target.side === 'enemy') {
        actor.mana -= spell.cost;
        actor.hand = actor.hand.filter(c => c.id !== spell.id);
        castSpell(me, spell, target.type, target.id);
        render();
        if (online.active) pushOnlineState();
        return;
      }
      if (spell.spellType === 'buff' && target.side === 'player') {
        actor.mana -= spell.cost;
        actor.hand = actor.hand.filter(c => c.id !== spell.id);
        castSpell(me, spell, target.type, target.id);
        render();
        if (online.active) pushOnlineState();
        return;
      }
    }
    setBanner('Sihir dibatalkan — lepaskan di target yang menyala.');
    render();
    return;
  }

  if (ds.mode === 'attack') {
    if (target && target.side === 'enemy') {
      executeAttack(me, ds.unit.id, target.type, target.id);
      if (online.active) pushOnlineState();
    } else {
      clearSelection();
      setBanner('Serangan dibatalkan.');
      render();
    }
  }
});

window.addEventListener('pointercancel', (e) => {
  if (!dragState || e.pointerId !== dragState.pointerId) return;
  const wasActive = dragState.active;
  cleanupDragVisuals();
  if (wasActive) {
    clearSelection();
    render();
  }
});

// ================= RENDERING =================
function renderGems(container, mana, maxMana) {
  container.innerHTML = '';
  for (let i = 0; i < maxMana; i++) {
    const g = document.createElement('span');
    g.className = 'gem' + (i < mana ? ' full' : '');
    container.appendChild(g);
  }
}

function buildUnitEl(unit, side) {
  const div = document.createElement('div');
  const me = mySideKey();
  const opp = oppSideKey();
  const isPlayer = side === 'player';
  const isMyTurn = state.activeSide === me && !state.gameOver && (!online.active || online.connected);
  const enemyGuardActive = hasGuard(opp);
  const pendingSpell = state.pendingSpellId
    ? state[me].hand.find(c => c.id === state.pendingSpellId)
    : null;

  let cls = 'unit-card';
  if (unit.guard) cls += ' guard';
  if (unit.frozen) cls += ' frozen';
  if (unit.justSummoned) cls += ' summon-pop';

  if (isPlayer && isMyTurn) {
    if (pendingSpell && pendingSpell.spellType === 'buff') cls += ' heal-targetable';
    else if (unit.canAttack && !unit.frozen) cls += ' ready';
    else if (!unit.canAttack && !unit.frozen) cls += ' tired';
    if (state.selectedAttackerId === unit.id) cls += ' selected';
  }

  if (!isPlayer && isMyTurn) {
    if (pendingSpell && pendingSpell.spellType === 'damage') cls += ' targetable';
    else if (state.selectedAttackerId && (!enemyGuardActive || unit.guard)) cls += ' targetable';
    else if (enemyGuardActive && !unit.guard) cls += ' tired';
  }

  div.className = cls;
  div.setAttribute('data-unit-id', String(unit.id));

  const tags = [];
  if (unit.guard) tags.push('<span class="tag tag-guard" title="Tameng: Wajib diserang dulu">🛡️</span>');
  if (unit.rush && unit.justSummoned) tags.push('<span class="tag tag-rush" title="Kilat: Langsung bisa menyerang">⚡</span>');
  if (unit.lifesteal) tags.push('<span class="tag tag-lifesteal" title="Serap: Pulihkan HP Komandan">🩸</span>');
  if (unit.frozen) tags.push('<span class="tag tag-frozen" title="Beku: Tidak bisa menyerang">❄️</span>');

  div.innerHTML =
    '<img class="unit-art" draggable="false" src="' + unit.art + '" alt="' + unit.name + '" />' +
    '<div class="unit-body">' +
      '<div class="unit-tags">' + tags.join('') + '</div>' +
    '</div>' +
    '<div class="stat-orb atk" title="Serangan">' + unit.atk + '</div>' +
    '<div class="stat-orb hp' + (unit.hp > unit.maxHp - 0 && unit.maxHp > 5 ? ' buffed' : '') + '" title="HP">' + unit.hp + '</div>';

  if (isPlayer && isMyTurn && unit.canAttack && !unit.frozen) {
    div.addEventListener('pointerdown', (e) => startUnitDrag(e, unit, div));
  }

  div.addEventListener('click', () => {
    if (suppressNextClick) return;
    if (isPlayer) onPlayerUnitClick(unit);
    else onEnemyUnitClick(unit);
  });

  return div;
}

let prevTurnAnnounceKey = '';

function showTurnToast(label, isOpp = false) {
  document.querySelectorAll('.turn-toast').forEach(n => n.remove());
  const toast = document.createElement('div');
  toast.className = 'turn-toast' + (isOpp ? ' opp' : '');
  toast.textContent = label;
  const host = document.querySelector('.board-divider') || document.body;
  host.appendChild(toast);
  setTimeout(() => toast.remove(), 1180);
}

function render() {
  const me = mySideKey();
  const opp = oppSideKey();
  const p = state[me];
  const e = state[opp];
  const isMyTurn = state.activeSide === me && !state.gameOver && (!online.active || online.connected);
  const pendingSpell = state.pendingSpellId && Array.isArray(p.hand)
    ? p.hand.find(c => c.id === state.pendingSpellId)
    : null;

  el.enemyNameText.textContent = online.active
    ? (online.mySide === 'player' ? 'Pemain 2 (Online)' : 'Pemain 1 (Host)')
    : 'Raja Kegelapan (Bot)';
  el.playerNameText.textContent = online.active
    ? (online.mySide === 'player' ? 'Kamu (Pemain 1)' : 'Kamu (Pemain 2)')
    : 'Komandan Kamu';

  el.turnPill.textContent = 'Giliran ' + state.turnNumber + ' • ' + (isMyTurn ? 'Giliran Kamu' : (online.active ? 'Giliran Lawan' : 'Giliran Bot'));

  const homeVisible = el.homeScreen && !el.homeScreen.classList.contains('hidden');
  const inMatch = !homeVisible && !state.gameOver && (!online.active || online.connected);
  if (el.emoteWrap) {
    el.emoteWrap.classList.toggle('visible', !homeVisible && (!online.active || online.connected));
  }
  if (inMatch) {
    const announceKey = state.turnNumber + ':' + state.activeSide + ':' + (online.active ? online.roomCode : 'bot');
    if (announceKey !== prevTurnAnnounceKey) {
      prevTurnAnnounceKey = announceKey;
      if (isMyTurn) {
        showTurnToast('⚔️ GILIRANMU!', false);
      } else {
        showTurnToast(online.active ? '⏳ GILIRAN LAWAN' : '🤖 GILIRAN BOT', true);
      }
    }
  } else {
    prevTurnAnnounceKey = '';
  }

  el.enemyHpText.textContent = e.hp + ' / ' + MAX_HP;
  el.enemyHpBar.style.width = Math.max(0, (e.hp / MAX_HP) * 100) + '%';
  el.enemyManaText.textContent = e.mana + '/' + e.maxMana;
  renderGems(el.enemyManaGems, e.mana, e.maxMana);
  el.enemyHandInfo.textContent = 'Tangan: ' + (e.hand ? e.hand.length : 0) + ' • Dek: ' + (e.deck ? e.deck.length : 0);

  const enemyCmdTargetable = isMyTurn && (
    (pendingSpell && pendingSpell.spellType === 'damage') ||
    (state.selectedAttackerId && !hasGuard(opp))
  );
  el.enemyCommander.classList.toggle('active-turn', state.activeSide === opp && !state.gameOver);
  el.enemyCommander.classList.toggle('targetable', !!enemyCmdTargetable);

  el.playerHpText.textContent = p.hp + ' / ' + MAX_HP;
  el.playerHpBar.style.width = Math.max(0, (p.hp / MAX_HP) * 100) + '%';
  el.playerManaText.textContent = p.mana + '/' + p.maxMana;
  renderGems(el.playerManaGems, p.mana, p.maxMana);
  el.playerDeckInfo.textContent = 'Dek: ' + (p.deck ? p.deck.length : 0) + ' • Menang: ' + totalWins;
  if (el.homeWinsChip) el.homeWinsChip.textContent = '🏆 Total Kemenangan: ' + totalWins;

  const playerCmdHeal = isMyTurn && pendingSpell && pendingSpell.spellType === 'buff';
  el.playerCommander.classList.toggle('active-turn', isMyTurn);
  el.playerCommander.classList.toggle('heal-targetable', !!playerCmdHeal);

  el.enemyBoard.innerHTML = '';
  (e.board || []).forEach(u => el.enemyBoard.appendChild(buildUnitEl(u, 'enemy')));

  el.playerBoard.innerHTML = '';
  (p.board || []).forEach(u => el.playerBoard.appendChild(buildUnitEl(u, 'player')));

  el.playerHand.innerHTML = '';
  (p.hand || []).forEach(card => {
    const canAfford = isMyTurn && card.cost <= p.mana && (card.kind === 'spell' || p.board.length < MAX_BOARD);
    const div = document.createElement('div');
    div.className = 'hand-card ' + (canAfford ? 'playable' : 'unplayable') + (state.pendingSpellId === card.id ? ' selected' : '');

    const artHtml = card.kind === 'hero'
      ? '<img class="hand-art" draggable="false" src="' + card.art + '" alt="' + card.name + '" />'
      : '<div class="spell-art ' + card.css + '">' + card.icon + '</div>';

    const statsHtml = card.kind === 'hero'
      ? '<span class="s-atk">⚔ ' + card.atk + '</span><span class="s-hp">❤ ' + card.hp + '</span>'
      : '<span class="s-spell">SIHIR</span>';

    div.innerHTML =
      '<div class="cost-orb">' + card.cost + '</div>' +
      artHtml +
      '<div class="hand-body">' +
        '<div class="hand-name">' + card.name + '</div>' +
        '<div class="hand-desc">' + card.desc + '</div>' +
        '<div class="hand-stats">' + statsHtml + '</div>' +
      '</div>';

    if (canAfford) {
      div.addEventListener('pointerdown', (e) => startCardDrag(e, card, div));
    }
    div.addEventListener('click', () => {
      if (suppressNextClick) return;
      onHandCardClick(card);
    });
    el.playerHand.appendChild(div);
  });

  const myCmd = COMMANDERS[p.commanderId || 'light'] || COMMANDERS.light;
  const oppCmd = COMMANDERS[e.commanderId || 'light'] || COMMANDERS.light;
  const pAvatar = el.playerCommander.querySelector('.cmd-avatar');
  const eAvatar = el.enemyCommander.querySelector('.cmd-avatar');
  if (pAvatar) pAvatar.textContent = myCmd.icon;
  if (eAvatar) eAvatar.textContent = online.active ? oppCmd.icon : '👹';

  el.skillBtn.disabled = !isMyTurn || p.skillUsed || p.mana < 2 || (myCmd.id === 'shadow' && p.board.length >= MAX_BOARD);
  el.skillBtn.textContent = p.skillUsed ? myCmd.skillUsedLabel : myCmd.skillLabel;
  el.skillBtn.title = myCmd.skillDesc;
  el.endTurnBtn.disabled = !isMyTurn;
  el.endTurnBtn.textContent = isMyTurn ? 'Akhiri Giliran' : (online.active ? '⏳ Giliran Lawan' : '⏳ Giliran Bot');
  MusicEngine.syncToGameState();
}

// ================= BOOT & EVENTS =================
initAudio({ getState: () => state, getMySideKey: mySideKey, el });
initOnline({
  el,
  getState: () => state,
  setState: (s) => { state = s; },
  startGame, clearSelection, checkWinCondition, render, setBanner, SFX, floatNumber, burstElement, flashBetweenElements, getSelectedCommander
});

window.addEventListener('resize', resizeCanvas);

el.playBotBtn.addEventListener('click', () => {
  ensureAudio();
  if (online.active) leaveOnlineMode();
  el.homeScreen.classList.add('hidden');
  startGame(false);
});

function goToHome() {
  ensureAudio();
  el.confirmHomeModal.classList.remove('open');
  el.overModal.classList.remove('open');
  if (online.active) {
    notifyOnlineLeft();
    stopOnlinePolling();
    online.active = false;
    online.roomCode = '';
    online.connected = false;
    online.rematchSent = false;
    online.opponentLeft = false;
    el.roomPillBar.classList.remove('visible');
    el.emoteWrap.classList.remove('visible');
    el.emoteMenu.classList.remove('open');
    el.onlineTimerTrack.classList.remove('visible', 'urgent');
    if (el.playerTimerTrack) el.playerTimerTrack.classList.remove('visible', 'urgent');
  }
  clearBotTimers();
  el.homeScreen.classList.remove('hidden');
  MusicEngine.syncToGameState();
}

el.homeBtn.addEventListener('click', () => {
  ensureAudio();
  if (state.gameOver) {
    goToHome();
    return;
  }
  el.confirmHomeDesc.textContent = online.active
    ? 'Kamu akan keluar dari room online dan pertandingan saat ini akan dihentikan.'
    : 'Pertandingan yang sedang berlangsung akan berakhir dan progres duel ini tidak disimpan.';
  el.confirmHomeModal.classList.add('open');
});
el.cancelLeaveHomeBtn.addEventListener('click', () => el.confirmHomeModal.classList.remove('open'));
el.confirmLeaveHomeBtn.addEventListener('click', goToHome);
el.confirmHomeModal.addEventListener('click', (e) => {
  if (e.target === el.confirmHomeModal) el.confirmHomeModal.classList.remove('open');
});
el.overHomeBtn.addEventListener('click', goToHome);

el.homeSettingsBtn.addEventListener('click', openSettingsModal);

el.roomPillBar.addEventListener('click', () => {
  ensureAudio();
  showOnlineView('active');
  el.onlineModal.classList.add('open');
  MusicEngine.syncToGameState();
});

el.onlineBtn.addEventListener('click', () => {
  ensureAudio();
  if (online.active && online.connected) {
    showOnlineView('active');
  } else if (online.active) {
    showOnlineView('host');
  } else {
    showOnlineView('choice');
  }
  el.onlineModal.classList.add('open');
  MusicEngine.syncToGameState();
});

el.chooseCreateBtn.addEventListener('click', () => {
  ensureAudio();
  createOnlineRoom();
});

el.chooseJoinBtn.addEventListener('click', () => {
  ensureAudio();
  showOnlineView('join');
  fetchActiveRooms();
});

el.cancelHostBtn.addEventListener('click', () => {
  ensureAudio();
  cancelHostRoom();
});

el.backFromJoinBtn.addEventListener('click', () => {
  showOnlineView('choice');
});

el.refreshRoomsBtn.addEventListener('click', () => {
  ensureAudio();
  fetchActiveRooms();
});

el.joinRoomBtn.addEventListener('click', () => {
  ensureAudio();
  joinOnlineRoom();
});

el.copyInviteBtn.addEventListener('click', copyInviteLink);
el.copyInviteActiveBtn.addEventListener('click', copyInviteLink);
el.leaveOnlineBtn.addEventListener('click', leaveOnlineMode);

function closeOnlineModal() {
  el.onlineModal.classList.remove('open');
  MusicEngine.syncToGameState();
}

el.closeOnlineBtn.addEventListener('click', closeOnlineModal);
el.closeActiveOnlineBtn.addEventListener('click', closeOnlineModal);
el.onlineModal.addEventListener('click', (e) => {
  if (e.target === el.onlineModal && el.onlineViewHost.style.display === 'none') {
    closeOnlineModal();
  }
});

window.addEventListener('load', () => {
  initFx(el.canvas, () => dragState);
  startGame(false);

  try {
    const params = new URLSearchParams(window.location.search);
    const room = params.get('room');
    if (room) {
      el.roomCodeInput.value = room.toUpperCase();
      showOnlineView('join');
      el.onlineModal.classList.add('open');
      fetchActiveRooms();
      setOnlineStatus('Link undangan terdeteksi! Klik "Gabung" untuk masuk ke Room ' + room.toUpperCase() + '.', false, 'join');
    }
  } catch (e) {}
});
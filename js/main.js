import { HERO_ART, CARD_TEMPLATES, MAX_HP, MAX_BOARD, MAX_HAND } from './data.js';
import { initAudio, ensureAudio, SFX, MusicEngine, isSoundEnabled, setSoundEnabled, isMusicEnabled } from './audio.js';
import { initFx, resizeCanvas, burstElement, floatNumber } from './fx.js';
import {
  online, initOnline, mySideKey, oppSideKey, setOnlineStatus,
  stopOnlinePolling, pushOnlineState, createOnlineRoom, joinOnlineRoom, leaveOnlineMode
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
  playBotBtn: document.getElementById('playBotBtn'),
  homeMusicBtn: document.getElementById('homeMusicBtn'),
  homeBtn: document.getElementById('homeBtn'),
  roomPillBar: document.getElementById('roomPillBar'),
  onlineBtn: document.getElementById('onlineBtn'),
  enemyNameText: document.getElementById('enemyNameText'),
  playerNameText: document.getElementById('playerNameText'),
  onlineModal: document.getElementById('onlineModal'),
  roomCodeInput: document.getElementById('roomCodeInput'),
  createRoomBtn: document.getElementById('createRoomBtn'),
  joinRoomBtn: document.getElementById('joinRoomBtn'),
  roomCodeBox: document.getElementById('roomCodeBox'),
  activeRoomCode: document.getElementById('activeRoomCode'),
  copyInviteBtn: document.getElementById('copyInviteBtn'),
  onlineStatus: document.getElementById('onlineStatus'),
  leaveOnlineBtn: document.getElementById('leaveOnlineBtn'),
  closeOnlineBtn: document.getElementById('closeOnlineBtn'),
  musicBtn: document.getElementById('musicBtn'),
  soundBtn: document.getElementById('soundBtn'),
  rulesBtn: document.getElementById('rulesBtn'),
  restartBtn: document.getElementById('restartBtn'),
  enemyCommander: document.getElementById('enemyCommander'),
  enemyHpBar: document.getElementById('enemyHpBar'),
  enemyHpText: document.getElementById('enemyHpText'),
  enemyManaText: document.getElementById('enemyManaText'),
  enemyManaGems: document.getElementById('enemyManaGems'),
  enemyHandInfo: document.getElementById('enemyHandInfo'),
  enemyBoard: document.getElementById('enemyBoard'),
  statusBanner: document.getElementById('statusBanner'),
  playerBoard: document.getElementById('playerBoard'),
  playerCommander: document.getElementById('playerCommander'),
  playerHpBar: document.getElementById('playerHpBar'),
  playerHpText: document.getElementById('playerHpText'),
  playerManaText: document.getElementById('playerManaText'),
  playerManaGems: document.getElementById('playerManaGems'),
  playerDeckInfo: document.getElementById('playerDeckInfo'),
  playerHand: document.getElementById('playerHand'),
  skillBtn: document.getElementById('skillBtn'),
  cancelTargetBtn: document.getElementById('cancelTargetBtn'),
  endTurnBtn: document.getElementById('endTurnBtn'),
  rulesModal: document.getElementById('rulesModal'),
  closeRulesBtn: document.getElementById('closeRulesBtn'),
  overModal: document.getElementById('overModal'),
  overTitle: document.getElementById('overTitle'),
  overDesc: document.getElementById('overDesc'),
  playAgainBtn: document.getElementById('playAgainBtn')
};

// Populate home-fan art from HERO_ART (single source of truth)
document.querySelectorAll('.home-fan img[data-art]').forEach((img) => {
  const key = img.getAttribute('data-art');
  if (HERO_ART[key]) img.src = HERO_ART[key];
});

// ================= DECK & STATE =================
function buildDeck() {
  const counts = {
    archer: 3, assassin: 3, knight: 3, guardian: 3,
    mage: 2, dragon: 2, fireball: 2, blessing: 2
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
      hp: MAX_HP, maxMana: 2, mana: 2, skillUsed: false,
      deck: buildDeck(), hand: [], board: []
    },
    enemy: {
      hp: MAX_HP, maxMana: 1, mana: 1, skillUsed: false,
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
  state.banner = msg;
  el.statusBanner.textContent = msg;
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

  if (card.spellType === 'damage') {
    SFX.spell();
    if (targetType === 'commander') {
      opp.hp = Math.max(0, opp.hp - card.power);
      const dom = oppSide === oppSideKey() ? el.enemyCommander : el.playerCommander;
      floatNumber(dom, '-' + card.power, 'dmg');
      burstElement(dom, ['#f97316', '#ef4444', '#fde047'], 26);
      setBanner('Bola Api menghantam Komandan (-' + card.power + ' HP)!');
    } else {
      const unit = opp.board.find(u => u.id === targetId);
      if (unit) {
        unit.hp -= card.power;
        const dom = document.querySelector('[data-unit-id="' + unit.id + '"]');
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
        floatNumber(dom, '+2/+2', 'buff');
        burstElement(dom, ['#fde047', '#4ade80', '#ffffff'], 22);
        setBanner(unit.name + ' diperkuat oleh Berkah Cahaya (+2/+2)!');
      }
    }
  }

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

  if (targetType === 'commander') {
    defActor.hp = Math.max(0, defActor.hp - attacker.atk);
    const cmdDom = defSide === oppSideKey() ? el.enemyCommander : el.playerCommander;
    floatNumber(cmdDom, '-' + attacker.atk, 'dmg');
    burstElement(cmdDom, ['#ef4444', '#f97316', '#fde047'], 26);
    setBanner(attacker.name + ' menyerang Komandan (-' + attacker.atk + ' HP)!');
  } else {
    const defender = defActor.board.find(u => u.id === targetId);
    if (!defender) return;
    defender.hp -= attacker.atk;
    attacker.hp -= defender.atk;

    const defDom = document.querySelector('[data-unit-id="' + defender.id + '"]');
    floatNumber(defDom, '-' + attacker.atk, 'dmg');
    floatNumber(atkDom, '-' + defender.atk, 'dmg');
    burstElement(defDom, ['#ef4444', '#f97316', '#ffffff'], 22);
    setBanner(attacker.name + ' bertarung melawan ' + defender.name + '!');
    cleanupDeadUnits();
  }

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

function checkWinCondition() {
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
    el.overTitle.textContent = 'Kemenangan Mutlak! 🏆';
    el.overDesc.textContent = 'Kamu berhasil mengalahkan ' + oppLabel + ' dalam ' + state.turnNumber + ' giliran! Total kemenanganmu sekarang: ' + totalWins + '.';
    el.overModal.classList.add('open');
  } else if (state[me].hp <= 0) {
    state.gameOver = true;
    clearBotTimers();
    SFX.lose();
    MusicEngine.playOutcomeCadence(false);
    burstElement(el.playerCommander, ['#ef4444', '#a855f7', '#94a3b8'], 45);
    el.overTitle.textContent = 'Kamu Terkalahkan 💀';
    el.overDesc.textContent = oppLabel + ' menembus pertahananmu di giliran ' + state.turnNumber + '. Atur strategi Tameng dan Sihir untuk membalas!';
    el.overModal.classList.add('open');
  }
}

// ================= TURN MANAGEMENT =================
const botCtx = {
  getState: () => state,
  el, summonHero, castSpell, executeAttack,
  checkWinCondition, startPlayerTurn, render, setBanner,
  SFX, floatNumber, burstElement
};

function endPlayerTurn() {
  const me = mySideKey();
  const opp = oppSideKey();
  if (state.gameOver || state.activeSide !== me) return;
  if (online.active && !online.connected) {
    setBanner('Menunggu teman bergabung ke Room ' + online.roomCode + '...');
    return;
  }
  clearSelection();
  state.activeSide = opp;
  if (opp === 'player') state.turnNumber += 1;
  SFX.turn();

  const nextActor = state[opp];
  nextActor.maxMana = Math.min(10, nextActor.maxMana + 1);
  nextActor.mana = nextActor.maxMana;
  nextActor.skillUsed = false;
  drawCard(opp);
  nextActor.board.forEach(u => {
    u.justSummoned = false;
    if (u.frozen) {
      u.frozen = false;
      u.canAttack = false;
    } else {
      u.canAttack = true;
    }
  });

  if (online.active) {
    setBanner('Giliran Lawan Online...');
    render();
    pushOnlineState();
  } else {
    setBanner('Giliran Raja Kegelapan (Bot)...');
    render();
    runBotTurnStep(botCtx);
  }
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
  clearSelection();
  actor.skillUsed = true;
  actor.mana -= 2;
  state[opp].hp = Math.max(0, state[opp].hp - 2);
  SFX.spell();
  floatNumber(el.enemyCommander, '-2', 'dmg');
  burstElement(el.enemyCommander, ['#38bdf8', '#fde047', '#ffffff'], 24);
  setBanner('Sinar Taktis mengenai Komandan lawan (-2 HP)!');
  checkWinCondition();
  render();
  if (online.active) pushOnlineState();
});

el.cancelTargetBtn.addEventListener('click', () => {
  clearSelection();
  setBanner('Pemilihan target dibatalkan.');
  render();
});

el.endTurnBtn.addEventListener('click', () => {
  ensureAudio();
  endPlayerTurn();
});

el.musicBtn.addEventListener('click', () => MusicEngine.setEnabled(!isMusicEnabled()));

el.soundBtn.addEventListener('click', () => {
  const next = !isSoundEnabled();
  setSoundEnabled(next);
  el.soundBtn.textContent = next ? 'Suara: Nyala' : 'Suara: Bisu';
  if (next) { ensureAudio(); SFX.turn(); }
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

el.restartBtn.addEventListener('click', () => { ensureAudio(); startGame(); });
el.playAgainBtn.addEventListener('click', () => { ensureAudio(); startGame(); });

document.addEventListener('keydown', (e) => {
  if (el.rulesModal.classList.contains('open')) {
    if (e.key === 'Escape') el.rulesModal.classList.remove('open');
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
  dragState = null;
}

window.addEventListener('dragstart', (e) => e.preventDefault());

function startCardDrag(e, card, sourceEl) {
  if (e.button !== undefined && e.button !== 0) return;
  e.preventDefault();
  const me = mySideKey();
  if (state.gameOver || state.activeSide !== me) return;
  if (online.active && !online.connected) return;
  if (card.cost > state[me].mana) return;
  if (card.kind === 'hero' && state[me].board.length >= MAX_BOARD) return;

  ensureAudio();
  const rect = sourceEl.getBoundingClientRect();
  dragState = {
    mode: card.kind === 'hero' ? 'summon' : 'spell',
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
  if (!dragState) return;
  dragState.curX = e.clientX;
  dragState.curY = e.clientY;

  if (!dragState.active) {
    const dist = Math.hypot(e.clientX - dragState.downX, e.clientY - dragState.downY);
    if (dist < 8) return;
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
  if (!dragState) return;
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
      if (actor.mana >= ds.card.cost && actor.board.length < MAX_BOARD) {
        clearSelection();
        actor.mana -= ds.card.cost;
        actor.hand = actor.hand.filter(c => c.id !== ds.card.id);
        summonHero(me, ds.card);
        render();
        if (online.active) pushOnlineState();
      }
    } else {
      setBanner('Pemanggilan dibatalkan.');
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

window.addEventListener('pointercancel', () => {
  if (!dragState) return;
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
    if (state.selectedAttackerId === unit.id) cls += ' selected';
  }

  if (!isPlayer && isMyTurn) {
    if (pendingSpell && pendingSpell.spellType === 'damage') cls += ' targetable';
    else if (state.selectedAttackerId && (!enemyGuardActive || unit.guard)) cls += ' targetable';
  }

  div.className = cls;
  div.setAttribute('data-unit-id', String(unit.id));

  const tags = [];
  if (unit.guard) tags.push('<span class="tag tag-guard">Tameng</span>');
  if (unit.rush && unit.justSummoned) tags.push('<span class="tag tag-rush">Kilat</span>');
  if (!unit.canAttack && !unit.frozen && isPlayer && isMyTurn) {
    tags.push('<span class="tag tag-sleep">Selesai</span>');
  }

  div.innerHTML =
    '<img class="unit-art" draggable="false" src="' + unit.art + '" alt="' + unit.name + '" />' +
    '<div class="unit-body">' +
      '<div class="unit-name">' + unit.name + '</div>' +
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

function render() {
  const me = mySideKey();
  const opp = oppSideKey();
  const p = state[me];
  const e = state[opp];
  const isMyTurn = state.activeSide === me && !state.gameOver && (!online.active || online.connected);
  const pendingSpell = state.pendingSpellId
    ? p.hand.find(c => c.id === state.pendingSpellId)
    : null;

  el.enemyNameText.textContent = online.active
    ? (online.mySide === 'player' ? 'Pemain 2 (Online)' : 'Pemain 1 (Host)')
    : 'Raja Kegelapan (Bot)';
  el.playerNameText.textContent = online.active
    ? (online.mySide === 'player' ? 'Kamu (Pemain 1)' : 'Kamu (Pemain 2)')
    : 'Komandan Kamu';

  el.turnPill.textContent = 'Giliran ' + state.turnNumber + ' • ' + (isMyTurn ? 'Giliran Kamu' : (online.active ? 'Giliran Lawan' : 'Giliran Bot'));
  el.statusBanner.textContent = state.banner;

  el.enemyHpText.textContent = e.hp + ' / ' + MAX_HP;
  el.enemyHpBar.style.width = Math.max(0, (e.hp / MAX_HP) * 100) + '%';
  el.enemyManaText.textContent = e.mana + '/' + e.maxMana;
  renderGems(el.enemyManaGems, e.mana, e.maxMana);
  el.enemyHandInfo.textContent = 'Tangan: ' + e.hand.length + ' • Dek: ' + e.deck.length;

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
  el.playerDeckInfo.textContent = 'Dek: ' + p.deck.length + ' • Menang: ' + totalWins;
  if (el.homeWinsChip) el.homeWinsChip.textContent = '🏆 Total Kemenangan: ' + totalWins;

  const playerCmdHeal = isMyTurn && pendingSpell && pendingSpell.spellType === 'buff';
  el.playerCommander.classList.toggle('active-turn', isMyTurn);
  el.playerCommander.classList.toggle('heal-targetable', !!playerCmdHeal);

  el.enemyBoard.innerHTML = '';
  if (e.board.length === 0) {
    el.enemyBoard.innerHTML = '<div class="empty-board-hint">Arena musuh kosong — serang langsung Komandannya!</div>';
  } else {
    e.board.forEach(u => el.enemyBoard.appendChild(buildUnitEl(u, 'enemy')));
  }

  el.playerBoard.innerHTML = '';
  if (p.board.length === 0) {
    el.playerBoard.innerHTML = '<div class="empty-board-hint">Seret atau klik kartu pahlawan di bawah ke arena ini</div>';
  } else {
    p.board.forEach(u => el.playerBoard.appendChild(buildUnitEl(u, 'player')));
  }

  el.playerHand.innerHTML = '';
  p.hand.forEach(card => {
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

  el.skillBtn.disabled = !isMyTurn || p.skillUsed || p.mana < 2;
  el.skillBtn.textContent = p.skillUsed ? '⚡ Sinar (Terpakai)' : '⚡ Sinar (2💎)';
  el.endTurnBtn.disabled = !isMyTurn;
  el.cancelTargetBtn.style.display = (state.selectedAttackerId || state.pendingSpellId) ? 'inline-flex' : 'none';
  MusicEngine.syncToGameState();
}

// ================= BOOT & EVENTS =================
initAudio({ getState: () => state, getMySideKey: mySideKey, el });
initOnline({
  el,
  getState: () => state,
  setState: (s) => { state = s; },
  startGame, clearSelection, checkWinCondition, render, setBanner, SFX, floatNumber
});

window.addEventListener('resize', resizeCanvas);

el.playBotBtn.addEventListener('click', () => {
  ensureAudio();
  if (online.active) leaveOnlineMode();
  el.homeScreen.classList.add('hidden');
  startGame(false);
});

el.homeBtn.addEventListener('click', () => {
  ensureAudio();
  if (online.active) {
    stopOnlinePolling();
    online.active = false;
    online.roomCode = '';
    online.connected = false;
    el.roomCodeBox.style.display = 'none';
    el.leaveOnlineBtn.style.display = 'none';
    el.roomPillBar.classList.remove('visible');
  }
  clearBotTimers();
  el.homeScreen.classList.remove('hidden');
  MusicEngine.syncToGameState();
});

el.homeMusicBtn.addEventListener('click', () => MusicEngine.setEnabled(!isMusicEnabled()));

el.roomPillBar.addEventListener('click', () => {
  ensureAudio();
  el.onlineModal.classList.add('open');
});

el.onlineBtn.addEventListener('click', () => {
  ensureAudio();
  el.onlineModal.classList.add('open');
});

el.closeOnlineBtn.addEventListener('click', () => el.onlineModal.classList.remove('open'));
el.onlineModal.addEventListener('click', (e) => {
  if (e.target === el.onlineModal) el.onlineModal.classList.remove('open');
});
el.createRoomBtn.addEventListener('click', createOnlineRoom);
el.joinRoomBtn.addEventListener('click', joinOnlineRoom);
el.leaveOnlineBtn.addEventListener('click', leaveOnlineMode);

el.copyInviteBtn.addEventListener('click', () => {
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
});

window.addEventListener('load', () => {
  initFx(el.canvas, () => dragState);
  startGame(false);

  try {
    const params = new URLSearchParams(window.location.search);
    const room = params.get('room');
    if (room) {
      el.roomCodeInput.value = room.toUpperCase();
      el.onlineModal.classList.add('open');
      setOnlineStatus('Link undangan terdeteksi! Klik "Gabung" untuk masuk ke Room ' + room.toUpperCase() + '.');
    }
  } catch (e) {}
});

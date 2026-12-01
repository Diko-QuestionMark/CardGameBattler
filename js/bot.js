import { MAX_BOARD } from './data.js';

let botTimers = [];

export function clearBotTimers() {
  botTimers.forEach(t => clearTimeout(t));
  botTimers = [];
}

export function scheduleBot(fn, ms) {
  const id = setTimeout(fn, ms);
  botTimers.push(id);
}

export function runBotTurnStep(ctx) {
  const state = ctx.getState();
  if (!state || state.gameOver || state.activeSide !== 'enemy') return;

  scheduleBot(() => {
    const st = ctx.getState();
    if (!st || st.gameOver || st.activeSide !== 'enemy') return;
    const bot = st.enemy;
    const p = st.player;

    // 1. Try playing an affordable card
    const playable = bot.hand.filter(c => {
      if (c.cost > bot.mana) return false;
      if (c.kind === 'hero' && bot.board.length >= MAX_BOARD) return false;
      return true;
    });

    if (playable.length > 0) {
      playable.sort((a, b) => {
        const score = (c) => {
          let s = c.cost * 10;
          if (bot.hp <= 12 && c.guard) s += 25;
          if (c.key === 'dragon' && p.board.length >= 2) s += 30;
          if (c.key === 'fireball' && p.board.some(u => u.hp <= 3)) s += 18;
          return s;
        };
        return score(b) - score(a);
      });

      const card = playable[0];
      bot.mana -= card.cost;
      bot.hand = bot.hand.filter(c => c.id !== card.id);

      if (card.kind === 'hero') {
        ctx.summonHero('enemy', card);
      } else if (card.spellType === 'aoe') {
        ctx.castSpell('enemy', card, 'aoe', null);
      } else if (card.spellType === 'damage') {
        const killable = p.board.find(u => u.hp <= card.power);
        if (p.hp <= card.power) {
          ctx.castSpell('enemy', card, 'commander', null);
        } else if (killable) {
          ctx.castSpell('enemy', card, 'unit', killable.id);
        } else {
          ctx.castSpell('enemy', card, 'commander', null);
        }
      } else if (card.spellType === 'buff') {
        if (bot.board.length > 0 && bot.hp > 10) {
          ctx.castSpell('enemy', card, 'unit', bot.board[0].id);
        } else {
          ctx.castSpell('enemy', card, 'commander', null);
        }
      }

      ctx.render();
      if (!st.gameOver) runBotTurnStep(ctx);
      return;
    }

    // 2. Use Bot Commander Skill if 2+ mana left
    if (!bot.skillUsed && bot.mana >= 2) {
      bot.skillUsed = true;
      bot.mana -= 2;
      p.hp = Math.max(0, p.hp - 2);
      ctx.SFX.spell();
      if (ctx.flashBetweenElements) ctx.flashBetweenElements(ctx.el.enemyCommander, ctx.el.playerCommander, '#a855f7');
      if (ctx.showEmoteBubble) ctx.showEmoteBubble(ctx.el.playerCommander, '⚡ Sinar Gelap');
      ctx.floatNumber(ctx.el.playerCommander, '-2', 'dmg');
      ctx.burstElement(ctx.el.playerCommander, ['#a855f7', '#ef4444', '#ffffff'], 22);
      ctx.setBanner('Raja Kegelapan memakai Sinar Gelap (-2 HP Komandan)!');
      ctx.checkWinCondition();
      ctx.render();
      if (!st.gameOver) runBotTurnStep(ctx);
      return;
    }

    // 3. Attack with ready units
    const readyUnit = bot.board.find(u => u.canAttack && !u.frozen);
    if (readyUnit) {
      const playerGuards = p.board.filter(u => u.guard);
      if (playerGuards.length > 0) {
        ctx.executeAttack('enemy', readyUnit.id, 'unit', playerGuards[0].id);
      } else if (p.hp <= readyUnit.atk || p.board.length === 0) {
        ctx.executeAttack('enemy', readyUnit.id, 'commander', null);
      } else {
        const goodTarget = p.board.find(u => u.hp <= readyUnit.atk && (u.atk < readyUnit.hp || u.atk >= 4));
        if (goodTarget) {
          ctx.executeAttack('enemy', readyUnit.id, 'unit', goodTarget.id);
        } else {
          ctx.executeAttack('enemy', readyUnit.id, 'commander', null);
        }
      }
      if (!st.gameOver) runBotTurnStep(ctx);
      return;
    }

    // 4. End bot turn
    scheduleBot(() => ctx.startPlayerTurn(), 420);
  }, 620);
}

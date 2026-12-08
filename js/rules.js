// =====================================================================
//  8-top kuralları (WPA tabanlı, sadeleştirilmiş)
// =====================================================================
import { rackBalls, respotBall, HEAD_X } from './physics.js';

export const isSolid = id => id >= 1 && id <= 7;
export const isStripe = id => id >= 9 && id <= 15;
export const groupOf = id => isSolid(id) ? 'solid' : isStripe(id) ? 'stripe' : null;
export const GROUP_NAME = { solid: 'Düz', stripe: 'Çizgili' };

export function newGame(players) {
  return {
    balls: rackBalls(),
    players,                // [{name, type:'human'|'bot', level}]
    turn: 0,
    groups: [null, null],
    breakShot: true,
    ballInHand: true,
    kitchen: true,
    winner: null,
    calledPocket: null,
    shotNo: 0,
    lastMsg: '',
  };
}

export function groupBallsLeft(game, group) {
  return game.balls.filter(b => b.on && groupOf(b.id) === group).length;
}

export function isOnEight(game, p) {
  const g = game.groups[p];
  return !!g && groupBallsLeft(game, g) === 0;
}

export function legalTargets(game, p = game.turn) {
  const g = game.groups[p];
  if (!g) return game.balls.filter(b => b.on && b.id !== 0 && b.id !== 8).map(b => b.id);
  if (isOnEight(game, p)) return [8];
  return game.balls.filter(b => b.on && groupOf(b.id) === g).map(b => b.id);
}

// res: simulate() sonucu. Oyunu (game) günceller ve sonucu döndürür.
export function applyShot(game, res) {
  const p = game.turn, o = 1 - p;
  const pname = game.players[p].name;
  const wasBreak = game.breakShot;
  const onEight = isOnEight(game, p);
  const targets = legalTargets(game, p);
  const objPocketed = res.pocketed.filter(x => x.id !== 0);
  const eight = objPocketed.find(x => x.id === 8);
  const nonEight = objPocketed.filter(x => x.id !== 8);
  const out = { foul: false, reason: '', keepTurn: false, winner: null, msg: '', assigned: false };

  game.balls = res.balls;
  game.shotNo++;
  game.breakShot = false;

  // ---- faul kontrolü ----
  if (res.cueScratch) { out.foul = true; out.reason = 'Beyaz top cebe girdi'; }
  else if (res.firstHit === null) { out.foul = true; out.reason = 'Hiçbir topa vurulmadı'; }
  else if (!wasBreak && !targets.includes(res.firstHit)) {
    out.foul = true;
    out.reason = res.firstHit === 8 ? 'Önce 8 numaraya vuruldu'
      : `Önce rakip gruba vuruldu (${res.firstHit})`;
  } else if (!wasBreak && objPocketed.length === 0 && !res.railAfterHit) {
    out.foul = true; out.reason = 'Temastan sonra hiçbir top banda değmedi';
  }

  if (wasBreak) {
    const legal = objPocketed.length > 0 || res.cushionBalls.size >= 4;
    if (eight) { respotBall(game.balls, 8); out.respot8 = true; }
    if (out.foul) {
      out.msg = `Kırışta faul: ${out.reason}. ${game.players[o].name} elde topla oynar.`;
    } else if (!legal) {
      out.msg = `Geçersiz kırış (en az 4 top banda değmeli). Sıra: ${game.players[o].name}.`;
    } else if (nonEight.length > 0 || eight) {
      out.keepTurn = true;
      out.msg = `İyi kırış! ${objPocketed.length} top girdi${eight ? ' (8 yeniden yerleştirildi)' : ''}. Masa açık.`;
    } else {
      out.msg = `Kırış yapıldı, top girmedi. Sıra: ${game.players[o].name}.`;
    }
    return finish(game, out, p, o);
  }

  // ---- 8 numara girdi ----
  if (eight) {
    if (onEight && !out.foul && eight.pocket === game.calledPocket) {
      out.winner = p; out.msg = `${pname} 8 numarayı çağrılan cebe soktu ve kazandı!`;
    } else {
      out.winner = o;
      const why = !onEight ? '8 numara erken girdi'
        : out.foul ? `8 girerken faul (${out.reason})`
        : '8 numara çağrılan cebe girmedi';
      out.msg = `${why}. ${game.players[o].name} kazandı!`;
    }
    game.winner = out.winner;
    return out;
  }

  if (out.foul) {
    out.msg = `Faul: ${out.reason}. ${game.players[o].name} elde topla oynar.`;
    return finish(game, out, p, o);
  }

  // ---- grup ataması / devam ----
  if (!game.groups[p] && nonEight.length > 0) {
    const g = groupOf(nonEight[0].id);
    game.groups[p] = g; game.groups[o] = g === 'solid' ? 'stripe' : 'solid';
    out.assigned = true; out.keepTurn = true;
    out.msg = `${pname}: ${GROUP_NAME[g]} toplar.`;
  } else if (game.groups[p] && nonEight.some(x => groupOf(x.id) === game.groups[p])) {
    out.keepTurn = true;
    const n = nonEight.filter(x => groupOf(x.id) === game.groups[p]).length;
    out.msg = `${n} top girdi, ${pname} devam ediyor.`;
  } else {
    out.msg = `Sıra: ${game.players[o].name}.`;
  }
  return finish(game, out, p, o);
}

function finish(game, out, p, o) {
  if (out.foul) {
    game.ballInHand = true;
    game.kitchen = false;
  } else {
    game.ballInHand = false; game.kitchen = false;
  }
  if (!game.balls[0].on) {
    // beyazı geri koy (yerleşimi oyuncu yapacak)
    Object.assign(game.balls[0], { on: true, pocket: -1, x: HEAD_X, y: 0, vx: 0, vy: 0, wx: 0, wy: 0, wz: 0 });
  }
  game.turn = out.keepTurn ? p : o;
  game.calledPocket = null;
  if (isOnEight(game, game.turn)) out.msg += ` ${game.players[game.turn].name} 8 numaraya oynuyor — cep çağırmalı.`;
  return out;
}

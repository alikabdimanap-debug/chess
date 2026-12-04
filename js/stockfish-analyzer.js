// Chess.com-style Game Review Analyzer powered by Stockfish 10 (Web Worker)
// with seamless fallback to the built-in JS ChessGame engine if offline.

import { ChessGame, PIECE_NAMES_RU, analyzeGamePGN } from './chess-engine.js?v=5';

const STOCKFISH_CDN = 'https://cdnjs.cloudflare.com/ajax/libs/stockfish.js/10.0.2/stockfish.js';

const PIECE_ACC_RU = {
  p: 'пешку',
  n: 'коня',
  b: 'слона',
  r: 'ладью',
  q: 'ферзя',
  k: 'короля',
};

// Standard Lichess / Chess.com logistic win-probability curve (White perspective, 0..100)
export function cpToWinPct(cp) {
  const clamped = Math.max(-1500, Math.min(1500, cp));
  return 50 + 50 * (2 / (1 + Math.exp(-0.00368208 * clamped)) - 1);
}

// Per-move accuracy (0..100) from win-probability drop (0..100)
function winDropToAccuracy(drop) {
  if (drop <= 0.5) return 100;
  const acc = 103.1668 * Math.exp(-0.04354 * drop) - 3.1669;
  return Math.max(0, Math.min(100, acc));
}

// Convert UCI PV array into readable SAN string (first 4 plies)
function pvToSanList(fen, uciMoves, maxPlies = 4) {
  if (!uciMoves || !uciMoves.length) return [];
  const g = new ChessGame(fen);
  const out = [];
  for (let i = 0; i < Math.min(maxPlies, uciMoves.length); i++) {
    const res = g.move(uciMoves[i]);
    if (!res) break;
    out.push(res.san);
  }
  return out;
}

class StockfishWorker {
  constructor() {
    this.worker = null;
    this.ready = false;
  }

  async init(timeoutMs = 5000) {
    if (this.ready && this.worker) return true;
    return new Promise((resolve) => {
      let settled = false;
      const done = (ok) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        this.ready = ok;
        if (!ok && this.worker) {
          try { this.worker.terminate(); } catch (_) {}
          this.worker = null;
        }
        resolve(ok);
      };

      const timer = setTimeout(() => done(false), timeoutMs);

      try {
        const blobCode = `importScripts('${STOCKFISH_CDN}');`;
        const blobUrl = URL.createObjectURL(new Blob([blobCode], { type: 'application/javascript' }));
        this.worker = new Worker(blobUrl);
        this.worker.onerror = () => done(false);
        this.worker.onmessage = (e) => {
          const line = typeof e.data === 'string' ? e.data : '';
          if (line.includes('uciok')) {
            this.worker.postMessage('isready');
          } else if (line.includes('readyok')) {
            done(true);
          }
        };
        this.worker.postMessage('uci');
      } catch (_) {
        done(false);
      }
    });
  }

  evaluateFen(fen, depth = 10, timeoutMs = 4500) {
    return new Promise((resolve) => {
      if (!this.worker || !this.ready) {
        resolve(null);
        return;
      }

      const turn = fen.split(' ')[1] || 'w';
      let lastCp = 0;
      let lastMate = null;
      let lastPv = [];
      let finished = false;

      const finish = (bestUci) => {
        if (finished) return;
        finished = true;
        clearTimeout(timer);
        // Convert score from side-to-move perspective to White's perspective
        let whiteCp = lastCp;
        if (lastMate !== null) {
          const sign = lastMate > 0 ? 1 : -1;
          whiteCp = sign * (90000 - Math.min(50, Math.abs(lastMate)) * 100);
        }
        if (turn === 'b') whiteCp = -whiteCp;
        resolve({
          cp: whiteCp,
          mate: lastMate !== null ? (turn === 'b' ? -lastMate : lastMate) : null,
          bestUci: bestUci && bestUci !== '(none)' ? bestUci : (lastPv[0] || null),
          pv: lastPv,
        });
      };

      const timer = setTimeout(() => finish(lastPv[0] || null), timeoutMs);

      this.worker.onmessage = (e) => {
        const line = typeof e.data === 'string' ? e.data : '';
        if (line.startsWith('info ') && line.includes(' score ')) {
          const mateM = line.match(/score mate (-?\d+)/);
          const cpM = line.match(/score cp (-?\d+)/);
          if (mateM) {
            lastMate = parseInt(mateM[1], 10);
          } else if (cpM) {
            lastMate = null;
            lastCp = parseInt(cpM[1], 10);
          }
          const pvM = line.match(/\spv\s+(.+)$/);
          if (pvM) {
            lastPv = pvM[1].trim().split(/\s+/);
          }
        } else if (line.startsWith('bestmove ')) {
          const parts = line.split(/\s+/);
          finish(parts[1] || null);
        }
      };

      this.worker.postMessage('stop');
      this.worker.postMessage(`position fen ${fen}`);
      this.worker.postMessage(`go depth ${depth}`);
    });
  }

  terminate() {
    if (this.worker) {
      try { this.worker.terminate(); } catch (_) {}
      this.worker = null;
      this.ready = false;
    }
  }
}

function explainMoveBetter(gameBefore, bestMove, bestSan, hangingBefore, refutationSan, pvLine) {
  if (!bestMove || !bestSan) return '';
  let text = '';
  if (bestSan.endsWith('#')) {
    text = `Ход ${bestSan} ставит немедленный мат!`;
  } else if (bestMove.castle) {
    text = `Ход ${bestSan} (рокировка) уводит короля в безопасность и подключает ладью.`;
  } else if (bestMove.promotion) {
    text = `Ход ${bestSan} проводит пешку в ферзя и решает партию.`;
  } else if (bestMove.captured) {
    const capName = PIECE_ACC_RU[bestMove.captured] || 'фигуру';
    text = `Ход ${bestSan} выигрывает материал — забирает ${capName} на ${bestMove.toSq}${bestSan.includes('+') ? ' с шахом' : ''}.`;
  } else {
    const saved = hangingBefore.find(h => h.sq === bestMove.fromSq);
    if (saved) {
      text = `Ход ${bestSan} спасает твою незащищённую фигуру (${PIECE_ACC_RU[saved.piece]} с ${saved.sq}) из-под боя.`;
    } else if (bestSan.includes('+')) {
      text = `Ход ${bestSan} даёт сильный шах и перехватывает инициативу.`;
    } else if (refutationSan) {
      text = `Ход ${bestSan} защищает позицию от ответа соперника (${refutationSan}) и удерживает преимущество.`;
    } else {
      text = `Ход ${bestSan} сильнее активизирует фигуры и улучшает позицию.`;
    }
  }
  if (pvLine && pvLine.length >= 2) {
    text += ` Примерная линия: ${pvLine.join(' ')}.`;
  }
  return text;
}

// Main async Chess.com-style Game Review analyzer
export async function analyzeGamePro(parsed, playerColor = 'w', onProgress = () => {}) {
  const sf = new StockfishWorker();
  onProgress(0, parsed.moves.length, 'Подключаем Stockfish 10...');
  const sfOk = await sf.init(4500);

  if (!sfOk) {
    // Graceful fallback to local JS engine with accuracy & counts added
    onProgress(1, 1, 'Офлайн-режим: используем встроенный движок...');
    const fallback = analyzeGamePGN(parsed, playerColor, 2);
    return enrichFallbackAnalysis(parsed, fallback, playerColor);
  }

  try {
    const depth = parsed.moves.length > 70 ? 8 : 10;
    const fens = [parsed.startFen, ...parsed.moves.map(m => m.fenAfter)];
    const evals = [];

    for (let i = 0; i < fens.length; i++) {
      onProgress(i, fens.length - 1, `Stockfish 10 (глубина ${depth}): ход ${i} из ${fens.length - 1}...`);
      const gCheck = new ChessGame(fens[i]);
      if (gCheck.isCheckmate()) {
        const whiteWon = gCheck.turn === 'b';
        evals.push({ cp: whiteWon ? 90000 : -90000, mate: whiteWon ? 0 : 0, bestUci: null, pv: [] });
      } else if (gCheck.isStalemate() || gCheck.isInsufficientMaterial()) {
        evals.push({ cp: 0, mate: null, bestUci: null, pv: [] });
      } else {
        const res = await sf.evaluateFen(fens[i], depth);
        evals.push(res || { cp: 0, mate: null, bestUci: null, pv: [] });
      }
    }

    return buildGameReviewResult(parsed, evals, playerColor, `Stockfish 10 · глубина ${depth}`);
  } finally {
    sf.terminate();
  }
}

function buildGameReviewResult(parsed, evals, playerColor, engineLabel) {
  const game = new ChessGame(parsed.startFen);
  const plies = [];

  const counts = {
    w: { best: 0, excellent: 0, good: 0, inaccuracy: 0, mistake: 0, blunder: 0, miss: 0 },
    b: { best: 0, excellent: 0, good: 0, inaccuracy: 0, mistake: 0, blunder: 0, miss: 0 },
  };
  const accList = { w: [], b: [] };

  let castledBy10 = false;
  let earlyQueenOut = false;
  let hangingCount = 0;

  for (let i = 0; i < parsed.moves.length; i++) {
    const m = parsed.moves[i];
    const fenBefore = game.fen();
    const gameBefore = game.clone();
    const hangingBefore = gameBefore.findHangingPieces(m.color).filter(h => h.piece !== 'p');

    const evBefore = evals[i];
    const evAfter = evals[i + 1];

    const bestUci = evBefore.bestUci;
    let bestMoveObj = null;
    let bestSan = null;
    if (bestUci) {
      const legal = gameBefore.legalMoves();
      bestMoveObj = legal.find(lm => lm.uci === bestUci) || null;
      if (bestMoveObj) bestSan = gameBefore.moveToSan(bestMoveObj, legal);
    }
    const pvBestSan = pvToSanList(fenBefore, evBefore.pv, 4);

    // Apply played move
    game.move(m.uci);

    const refUci = evAfter.bestUci;
    let refMoveObj = null;
    let refSan = null;
    if (refUci) {
      const legalAfter = game.legalMoves();
      refMoveObj = legalAfter.find(lm => lm.uci === refUci) || null;
      if (refMoveObj) refSan = game.moveToSan(refMoveObj, legalAfter);
    }
    const pvRefSan = pvToSanList(m.fenAfter, evAfter.pv, 4);

    // Win probability from the mover's perspective (0..100)
    const winBeforeWhite = cpToWinPct(evBefore.cp);
    const winAfterWhite = cpToWinPct(evAfter.cp);
    const winBeforeMover = m.color === 'w' ? winBeforeWhite : 100 - winBeforeWhite;
    const winAfterMover = m.color === 'w' ? winAfterWhite : 100 - winAfterWhite;
    const winDrop = Math.max(0, winBeforeMover - winAfterMover);

    const moveAcc = winDropToAccuracy(winDrop);
    accList[m.color].push(moveAcc);

    const cpLoss = Math.max(0, m.color === 'w' ? (evBefore.cp - evAfter.cp) : (evAfter.cp - evBefore.cp));
    const oppMate = m.color === 'w' ? evAfter.cp <= -80000 : evAfter.cp >= 80000;
    const missedMate = m.color === 'w' ? (evBefore.cp >= 80000 && evAfter.cp < 80000) : (evBefore.cp <= -80000 && evAfter.cp > -80000);
    const leftHanging = game.findHangingPieces(m.color).filter(h => h.piece !== 'p');

    let tag = 'good';
    if (bestUci === m.uci || winDrop <= 1.2) {
      tag = 'best';
    } else if (oppMate || winDrop > 21) {
      tag = 'blunder';
    } else if (missedMate || (winBeforeMover >= 85 && winAfterMover <= 58)) {
      tag = 'miss';
    } else if (winDrop > 12.5) {
      tag = 'mistake';
    } else if (winDrop > 6.5) {
      tag = 'inaccuracy';
    } else if (winDrop <= 3.5) {
      tag = 'excellent';
    } else {
      tag = 'good';
    }

    counts[m.color][tag]++;

    let whyBad = '';
    let whyBetter = '';
    let comment = '';

    if (tag === 'best') {
      if (m.castle) comment = 'Лучший ход! Рокировка вовремя защищает короля и включает ладью.';
      else if (m.captured) comment = `Лучший ход! Точное взятие (${PIECE_ACC_RU[m.captured]} на ${m.toSq}) по первой линии Stockfish.`;
      else comment = 'Лучший ход — полностью совпадает с сильнейшей линией Stockfish.';
    } else if (tag === 'excellent') {
      comment = `Отличный ход — почти на уровне первой линии${bestSan ? ` (${bestSan})` : ''}.`;
    } else if (tag === 'good') {
      comment = `Хороший, крепкий ход.${bestSan ? ` Чуть точнее было ${bestSan}.` : ''}`;
    } else {
      // Blunder / Miss / Mistake / Inaccuracy
      if (oppMate && refSan) {
        whyBad = refSan.endsWith('#')
          ? `Ты зевнул мат в 1 ход! Соперник немедленно ставит ${refSan}.`
          : `Ты попал под форсированный мат! Соперник начинает решающую атаку ходом ${refSan}${pvRefSan.length > 1 ? ` (${pvRefSan.join(' ')})` : ''}.`;
      } else if (tag === 'miss') {
        whyBad = missedMate
          ? `Упущенный мат! В этой позиции у тебя был форсированный выигрыш.`
          : `Упущенная победа! Ты отпустил решающее преимущество (вероятность победы упала на ${Math.round(winDrop)}%).`;
      } else if (refMoveObj && refMoveObj.captured && refMoveObj.captured !== 'p') {
        if (m.color === playerColor && leftHanging.length > 0) hangingCount++;
        whyBad = `После твоего хода соперник отвечает ${refSan} и выигрывает ${PIECE_ACC_RU[refMoveObj.captured]} на ${refMoveObj.toSq}!${pvRefSan.length > 1 ? ` Линия: ${pvRefSan.join(' ')}.` : ''}`;
      } else if (leftHanging.length > 0) {
        if (m.color === playerColor) hangingCount++;
        const h = leftHanging[0];
        whyBad = `Фигура (${PIECE_NAMES_RU[h.piece]} на ${h.sq}) осталась без защиты под боем соперника.${refSan ? ` Сильнейший ответ: ${refSan}.` : ''}`;
      } else if (bestMoveObj && bestMoveObj.captured && bestMoveObj.captured !== 'p') {
        whyBad = `Ты упустил выгодное взятие (${PIECE_ACC_RU[bestMoveObj.captured]} на ${bestMoveObj.toSq}).`;
      } else if (refSan && refSan.includes('+')) {
        whyBad = `Твой ход отдаёт инициативу — соперник отвечает с шахом ${refSan} (шансы на победу упали на ${Math.round(winDrop)}%).`;
      } else {
        whyBad = `${tag === 'inaccuracy' ? 'Неточность' : 'Потеря преимущества'} (вероятность победы снизилась на ${Math.round(winDrop)}%)${refSan ? `: у соперника сильный ответ ${refSan}` : ''}.`;
      }

      whyBetter = explainMoveBetter(gameBefore, bestMoveObj, bestSan, hangingBefore, refSan, pvBestSan);
      comment = `${whyBad} ${whyBetter}`.trim();
    }

    if (m.color === playerColor) {
      if (m.castle && m.moveNum <= 10) castledBy10 = true;
      if (m.piece === 'q' && m.moveNum <= 5 && !m.captured) earlyQueenOut = true;
    }

    plies.push({
      ...m,
      fenBefore,
      evalAfter: evAfter.cp,
      mateAfter: evAfter.mate,
      winPctWhite: Math.round(winAfterWhite),
      bestMove: bestMoveObj ? { fromSq: bestMoveObj.fromSq, toSq: bestMoveObj.toSq, san: bestSan } : null,
      refutationMove: refMoveObj ? { fromSq: refMoveObj.fromSq, toSq: refMoveObj.toSq, san: refSan } : null,
      pvBest: pvBestSan,
      pvRef: pvRefSan,
      loss: Math.round(cpLoss),
      winDrop: Math.round(winDrop),
      tag,
      whyBad,
      whyBetter,
      comment,
      hanging: leftHanging,
    });
  }

  const avg = (arr) => arr.length ? Math.round((arr.reduce((a, b) => a + b, 0) / arr.length) * 10) / 10 : 0;
  const accuracy = { w: avg(accList.w), b: avg(accList.b) };
  const estElo = (acc) => Math.round(Math.max(400, Math.min(2200, 350 + acc * 14.5)) / 50) * 50;

  const pCounts = counts[playerColor];
  const tips = [];
  if (pCounts.blunder > 0 || pCounts.miss > 0) {
    tips.push(`В партии было ${pCounts.blunder} зевк(ов) и ${pCounts.miss} упущенных побед. Кликни по красным точкам на графике оценки, чтобы разобрать переломные моменты.`);
  } else {
    tips.push('Отличная игра без грубых зевков! Именно такая стабильность выводит рейтинг выше 1000–1200 Эло.');
  }
  if (!castledBy10 && parsed.moves.length >= 20) {
    tips.push('Рокировка не была сделана в первые 10 ходов — старайся прятать короля раньше.');
  }
  if (earlyQueenOut) {
    tips.push('Ранний выход ферзя (до 5-го хода) позволяет сопернику развивать фигуры с нападением на него.');
  }
  if (hangingCount > 0) {
    tips.push(`Оставлено незащищённых фигур: ${hangingCount}. Продолжай закреплять чек-лист ШВН перед каждым ходом.`);
  }

  return {
    engineLabel,
    plies,
    accuracy,
    estElo: { w: estElo(accuracy.w), b: estElo(accuracy.b) },
    counts,
    summary: {
      blunders: pCounts.blunder,
      mistakes: pCounts.mistake,
      inaccuracies: pCounts.inaccuracy,
      goodMoves: pCounts.best + pCounts.excellent + pCounts.good,
      castledBy10,
      earlyQueenOut,
      tips,
    },
  };
}

function enrichFallbackAnalysis(parsed, fallback, playerColor) {
  const counts = {
    w: { best: 0, excellent: 0, good: 0, inaccuracy: 0, mistake: 0, blunder: 0, miss: 0 },
    b: { best: 0, excellent: 0, good: 0, inaccuracy: 0, mistake: 0, blunder: 0, miss: 0 },
  };
  const accList = { w: [], b: [] };

  const plies = fallback.plies.map(p => {
    const t = p.tag in counts[p.color] ? p.tag : 'good';
    counts[p.color][t]++;
    const approxDrop = Math.min(40, p.loss / 15);
    accList[p.color].push(winDropToAccuracy(approxDrop));
    return {
      ...p,
      winPctWhite: Math.round(cpToWinPct(p.evalAfter)),
      pvBest: p.bestMove ? [p.bestMove.san] : [],
      pvRef: p.refutationMove ? [p.refutationMove.san] : [],
    };
  });

  const avg = (arr) => arr.length ? Math.round((arr.reduce((a, b) => a + b, 0) / arr.length) * 10) / 10 : 0;
  const accuracy = { w: avg(accList.w), b: avg(accList.b) };
  const estElo = (acc) => Math.round(Math.max(400, Math.min(2200, 350 + acc * 14.5)) / 50) * 50;

  return {
    ...fallback,
    engineLabel: 'Встроенный движок (офлайн)',
    plies,
    accuracy,
    estElo: { w: estElo(accuracy.w), b: estElo(accuracy.b) },
    counts,
  };
}

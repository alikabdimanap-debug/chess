// Chess.com-style Game Review Analyzer powered by Stockfish 10 (Web Worker)
// with seamless fallback to the built-in JS ChessGame engine if offline.

import { ChessGame, PIECE_NAMES_RU, analyzeGamePGN } from './chess-engine.js?v=8';

const SF16_BASE = 'https://cdn.jsdelivr.net/npm/stockfish@16.0.0/src/';
const SF16_JS = SF16_BASE + 'stockfish-nnue-16-single.js';
const SF16_WASM = SF16_BASE + 'stockfish-nnue-16-single.wasm';
const SF10_JS = 'https://cdnjs.cloudflare.com/ajax/libs/stockfish.js/10.0.2/stockfish.js';

// Common opening theory book (prefix UCI sequences -> Russian opening name)
// Just like Chess.com Game Review: standard theory moves are marked as 📖 Book!
const BOOK_LINES = [
  { name: 'Итальянская партия', moves: ['e2e4','e7e5','g1f3','b8c6','f1c4','f8c5','c2c3','g8f6','d2d3','d7d6','e1g1'] },
  { name: 'Итальянская (Защита двух коней)', moves: ['e2e4','e7e5','g1f3','b8c6','f1c4','g8f6','d2d3','f8c5','e1g1'] },
  { name: 'Итальянская (Атака на f7)', moves: ['e2e4','e7e5','g1f3','b8c6','f1c4','g8f6','f3g5','d7d5','e4d5'] },
  { name: 'Испанская партия (Ruy Lopez)', moves: ['e2e4','e7e5','g1f3','b8c6','f1b5','a7a6','b5a4','g8f6','e1g1'] },
  { name: 'Шотландская партия', moves: ['e2e4','e7e5','g1f3','b8c6','d2d4','e5d4','f3d4'] },
  { name: 'Дебют четырёх коней', moves: ['e2e4','e7e5','g1f3','b8c6','b1c3','g8f6','f1b5'] },
  { name: 'Защита Филидора', moves: ['e2e4','e7e5','g1f3','d7d6','d2d4','g8f6','b1c3'] },
  { name: 'Защита Филидора (Сc4)', moves: ['e2e4','e7e5','g1f3','d7d6','f1c4','f8e7','d2d4'] },
  { name: 'Русская партия (Петрова)', moves: ['e2e4','e7e5','g1f3','g8f6','f3e5','d7d6','e5f3','f6e4'] },
  { name: 'Венская партия', moves: ['e2e4','e7e5','b1c3','g8f6','f1c4'] },
  { name: 'Королевский гамбит', moves: ['e2e4','e7e5','f2f4','e5f4','g1f3'] },
  { name: 'Защита Каро-Канн (Классика)', moves: ['e2e4','c7c6','d2d4','d7d5','b1c3','d5e4','c3e4','c8f5','e4g3','f5g6'] },
  { name: 'Защита Каро-Канн (Закрытый)', moves: ['e2e4','c7c6','d2d4','d7d5','e4e5','c8f5','g1f3','e7e6','f1e2','c6c5'] },
  { name: 'Защита Каро-Канн (Разменный)', moves: ['e2e4','c7c6','d2d4','d7d5','e4d5','c6d5','f1d3','b8c6'] },
  { name: 'Сицилианская защита', moves: ['e2e4','c7c5','g1f3','d7d6','d2d4','c5d4','f3d4','g8f6','b1c3'] },
  { name: 'Сицилианская (2...Кc6)', moves: ['e2e4','c7c5','g1f3','b8c6','d2d4','c5d4','f3d4'] },
  { name: 'Сицилианская (2...e6)', moves: ['e2e4','c7c5','g1f3','e7e6','d2d4','c5d4','f3d4'] },
  { name: 'Французская защита', moves: ['e2e4','e7e6','d2d4','d7d5','b1c3','g8f6','e4e5'] },
  { name: 'Французская (Закрытый)', moves: ['e2e4','e7e6','d2d4','d7d5','e4e5','c7c5','c2c3','b8c6'] },
  { name: 'Скандинавская защита', moves: ['e2e4','d7d5','e4d5','d8d5','b1c3','d5a5'] },
  { name: 'Защита Пирца-Уфимцева', moves: ['e2e4','d7d6','d2d4','g8f6','b1c3','g7g6'] },
  { name: 'Ферзевый гамбит', moves: ['d2d4','d7d5','c2c4','e7e6','b1c3','g8f6'] },
  { name: 'Славянская защита', moves: ['d2d4','d7d5','c2c4','c7c6','g1f3','g8f6'] },
  { name: 'Лондонская система', moves: ['d2d4','d7d5','c1f4','g8f6','e2e3','e7e6','g1f3','f8d6'] },
  { name: 'Лондонская система (1...Кf6)', moves: ['d2d4','g8f6','c1f4','d7d5','e2e3','c7c5','c2c3'] },
  { name: 'Староиндийская защита', moves: ['d2d4','g8f6','c2c4','g7g6','b1c3','f8g7','e2e4','d7d6'] },
  { name: 'Английское начало', moves: ['c2c4','e7e5','b1c3','g8f6','g1f3','b8c6'] },
  { name: 'Дебют Рети', moves: ['g1f3','d7d5','d2d4','g8f6','c2c4'] },
];

function findBookOpeningName(playedUcis) {
  for (const line of BOOK_LINES) {
    if (playedUcis.length <= line.moves.length) {
      let match = true;
      for (let i = 0; i < playedUcis.length; i++) {
        if (playedUcis[i] !== line.moves[i]) { match = false; break; }
      }
      if (match) return line.name;
    }
  }
  return null;
}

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
    this.engineName = 'Stockfish 16 NNUE';
  }

  _tryStartWorker(blobCode, hashSuffix, timeoutMs) {
    return new Promise((resolve) => {
      let settled = false;
      let w = null;
      const done = (ok) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        if (!ok && w) {
          try { w.terminate(); } catch (_) {}
          w = null;
        }
        resolve(ok ? w : null);
      };

      const timer = setTimeout(() => done(false), timeoutMs);

      try {
        const blobUrl = URL.createObjectURL(new Blob([blobCode], { type: 'application/javascript' }));
        w = new Worker(hashSuffix ? `${blobUrl}#${hashSuffix}` : blobUrl);
        w.onerror = () => done(false);
        w.onmessage = (e) => {
          const line = typeof e.data === 'string' ? e.data : '';
          if (line.includes('uciok')) {
            w.postMessage('isready');
          } else if (line.includes('readyok')) {
            done(true);
          }
        };
        w.postMessage('uci');
      } catch (_) {
        done(false);
      }
    });
  }

  async init(onStatus = () => {}) {
    if (this.ready && this.worker) return true;

    // Tier 1: Stockfish 16 NNUE (single-threaded WASM, no COOP/COEP needed)
    onStatus('Загружаем Stockfish 16 NNUE...');
    const sf16Code = `
      self.Module = {
        locateFile: function(path) {
          if (path.endsWith('.wasm')) return '${SF16_WASM}';
          return '${SF16_BASE}' + path;
        }
      };
      importScripts('${SF16_JS}');
    `;
    const w16 = await this._tryStartWorker(sf16Code, `${SF16_WASM},worker`, 12000);
    if (w16) {
      this.worker = w16;
      this.ready = true;
      this.engineName = 'Stockfish 16 NNUE';
      return true;
    }

    // Tier 2: Stockfish 10 JS fallback
    onStatus('Переключаемся на Stockfish 10...');
    const sf10Code = `importScripts('${SF10_JS}');`;
    const w10 = await this._tryStartWorker(sf10Code, '', 5000);
    if (w10) {
      this.worker = w10;
      this.ready = true;
      this.engineName = 'Stockfish 10';
      return true;
    }

    return false;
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
      let hasExactScore = false;
      let searching = false;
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

      const timer = setTimeout(() => {
        try { this.worker.postMessage('stop'); } catch (_) {}
        finish(lastPv[0] || null);
      }, timeoutMs);

      this.worker.onmessage = (e) => {
        const line = typeof e.data === 'string' ? e.data : '';
        if (!searching) {
          if (line.includes('readyok')) {
            searching = true;
            this.worker.postMessage(`position fen ${fen}`);
            this.worker.postMessage(`go depth ${depth}`);
          }
          return;
        }
        if (line.startsWith('info ') && line.includes(' score ')) {
          const isBound = line.includes('lowerbound') || line.includes('upperbound');
          if (isBound && hasExactScore) return;
          const mateM = line.match(/score mate (-?\d+)/);
          const cpM = line.match(/score cp (-?\d+)/);
          if (mateM) {
            lastMate = parseInt(mateM[1], 10);
            if (!isBound) hasExactScore = true;
          } else if (cpM) {
            lastMate = null;
            lastCp = parseInt(cpM[1], 10);
            if (!isBound) hasExactScore = true;
          }
          const pvM = line.match(/\spv\s+(.+)$/);
          if (pvM && (!isBound || !lastPv.length)) {
            lastPv = pvM[1].trim().split(/\s+/);
          }
        } else if (line.startsWith('bestmove ')) {
          const parts = line.split(/\s+/);
          finish(parts[1] || null);
        }
      };

      this.worker.postMessage('stop');
      this.worker.postMessage('isready');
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
export async function analyzeGamePro(parsed, playerColor = 'w', onProgress = () => {}, requestedDepth = 10) {
  const sf = new StockfishWorker();
  const sfOk = await sf.init((msg) => onProgress(0, parsed.moves.length, msg));

  if (!sfOk) {
    // Graceful fallback to local JS engine with accuracy & counts added
    onProgress(1, 1, 'Офлайн-режим: используем встроенный движок...');
    const fallback = analyzeGamePGN(parsed, playerColor, 2);
    return enrichFallbackAnalysis(parsed, fallback, playerColor);
  }

  try {
    const depth = Math.max(8, Math.min(14, Number(requestedDepth) || 10));
    const fens = [parsed.startFen, ...parsed.moves.map(m => m.fenAfter)];
    const evals = [];

    for (let i = 0; i < fens.length; i++) {
      onProgress(i, fens.length - 1, `${sf.engineName} (глубина ${depth}): ход ${i} из ${fens.length - 1}...`);
      const gCheck = new ChessGame(fens[i]);
      if (gCheck.isCheckmate()) {
        const whiteWon = gCheck.turn === 'b';
        evals.push({ cp: whiteWon ? 90000 : -90000, mate: 0, bestUci: null, pv: [] });
      } else if (gCheck.isStalemate() || gCheck.isInsufficientMaterial()) {
        evals.push({ cp: 0, mate: null, bestUci: null, pv: [] });
      } else {
        const res = await sf.evaluateFen(fens[i], depth, depth >= 12 ? 8000 : 5000);
        evals.push(res || { cp: 0, mate: null, bestUci: null, pv: [] });
      }
    }

    return buildGameReviewResult(parsed, evals, playerColor, `${sf.engineName} · глубина ${depth}`);
  } finally {
    sf.terminate();
  }
}

function buildGameReviewResult(parsed, evals, playerColor, engineLabel) {
  const game = new ChessGame(parsed.startFen);
  const plies = [];

  const counts = {
    w: { book: 0, best: 0, excellent: 0, good: 0, inaccuracy: 0, mistake: 0, blunder: 0, miss: 0 },
    b: { book: 0, best: 0, excellent: 0, good: 0, inaccuracy: 0, mistake: 0, blunder: 0, miss: 0 },
  };
  const accList = { w: [], b: [] };
  const playedPrefix = [];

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
    playedPrefix.push(m.uci);
    const bookName = findBookOpeningName(playedPrefix);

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
    const winDrop = bookName ? 0 : Math.max(0, winBeforeMover - winAfterMover);

    const moveAcc = bookName ? 100 : winDropToAccuracy(winDrop);
    accList[m.color].push(moveAcc);

    const cpLoss = Math.max(0, m.color === 'w' ? (evBefore.cp - evAfter.cp) : (evAfter.cp - evBefore.cp));
    const oppMate = m.color === 'w' ? evAfter.cp <= -80000 : evAfter.cp >= 80000;
    const missedMate = m.color === 'w' ? (evBefore.cp >= 80000 && evAfter.cp < 80000) : (evBefore.cp <= -80000 && evAfter.cp > -80000);
    const leftHanging = game.findHangingPieces(m.color).filter(h => h.piece !== 'p');

    let tag = 'good';
    if (bookName) {
      tag = 'book';
    } else if (bestUci === m.uci || winDrop <= 1.5) {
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

    if (tag === 'book') {
      comment = `Книжный ход — стандартная дебютная теория (${bookName}).`;
    } else if (tag === 'best') {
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
      goodMoves: pCounts.book + pCounts.best + pCounts.excellent + pCounts.good,
      castledBy10,
      earlyQueenOut,
      tips,
    },
  };
}

function enrichFallbackAnalysis(parsed, fallback, playerColor) {
  const counts = {
    w: { book: 0, best: 0, excellent: 0, good: 0, inaccuracy: 0, mistake: 0, blunder: 0, miss: 0 },
    b: { book: 0, best: 0, excellent: 0, good: 0, inaccuracy: 0, mistake: 0, blunder: 0, miss: 0 },
  };
  const accList = { w: [], b: [] };
  const playedPrefix = [];

  const plies = fallback.plies.map(p => {
    playedPrefix.push(p.uci);
    const bookName = findBookOpeningName(playedPrefix);
    const t = bookName ? 'book' : (p.tag in counts[p.color] ? p.tag : 'good');
    counts[p.color][t]++;
    const approxDrop = bookName ? 0 : Math.min(40, p.loss / 15);
    accList[p.color].push(bookName ? 100 : winDropToAccuracy(approxDrop));
    return {
      ...p,
      tag: t,
      comment: bookName ? `Книжный ход — стандартная дебютная теория (${bookName}).` : p.comment,
      whyBad: bookName ? '' : p.whyBad,
      whyBetter: bookName ? '' : p.whyBetter,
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

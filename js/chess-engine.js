// Complete Chess Rules, FEN/SAN/PGN Parser, Hanging-Piece Detector & Alpha-Beta Search Engine
// Zero external dependencies — runs fast in any modern browser.

export const FILES = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'];
export const RANKS = ['8', '7', '6', '5', '4', '3', '2', '1'];
export const START_FEN = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';

export const PIECE_VALUES = {
  p: 100,
  n: 320,
  b: 330,
  r: 500,
  q: 900,
  k: 20000,
};

export const PIECE_NAMES_RU = {
  p: 'Пешка',
  n: 'Конь',
  b: 'Слон',
  r: 'Ладья',
  q: 'Ферзь',
  k: 'Король',
};

// Piece-square tables (from White's perspective, index 0 = a8, 63 = h1)
const PST = {
  p: [
    0,  0,  0,  0,  0,  0,  0,  0,
    50, 50, 50, 50, 50, 50, 50, 50,
    10, 10, 20, 30, 30, 20, 10, 10,
     5,  5, 10, 27, 27, 10,  5,  5,
     0,  0,  0, 24, 24,  0,  0,  0,
     5, -5,-10,  0,  0,-10, -5,  5,
     5, 10, 10,-20,-20, 10, 10,  5,
     0,  0,  0,  0,  0,  0,  0,  0
  ],
  n: [
    -50,-40,-30,-30,-30,-30,-40,-50,
    -40,-20,  0,  0,  0,  0,-20,-40,
    -30,  0, 10, 15, 15, 10,  0,-30,
    -30,  5, 15, 20, 20, 15,  5,-30,
    -30,  0, 15, 20, 20, 15,  0,-30,
    -30,  5, 10, 15, 15, 10,  5,-30,
    -40,-20,  0,  5,  5,  0,-20,-40,
    -50,-40,-30,-30,-30,-30,-40,-50
  ],
  b: [
    -20,-10,-10,-10,-10,-10,-10,-20,
    -10,  0,  0,  0,  0,  0,  0,-10,
    -10,  0,  5, 10, 10,  5,  0,-10,
    -10,  5,  5, 10, 10,  5,  5,-10,
    -10,  0, 10, 10, 10, 10,  0,-10,
    -10, 10, 10, 10, 10, 10, 10,-10,
    -10,  5,  0,  0,  0,  0,  5,-10,
    -20,-10,-10,-10,-10,-10,-10,-20
  ],
  r: [
     0,  0,  0,  0,  0,  0,  0,  0,
     5, 10, 10, 10, 10, 10, 10,  5,
    -5,  0,  0,  0,  0,  0,  0, -5,
    -5,  0,  0,  0,  0,  0,  0, -5,
    -5,  0,  0,  0,  0,  0,  0, -5,
    -5,  0,  0,  0,  0,  0,  0, -5,
    -5,  0,  0,  0,  0,  0,  0, -5,
     0,  0,  0,  5,  5,  0,  0,  0
  ],
  q: [
    -20,-10,-10, -5, -5,-10,-10,-20,
    -10,  0,  0,  0,  0,  0,  0,-10,
    -10,  0,  5,  5,  5,  5,  0,-10,
     -5,  0,  5,  5,  5,  5,  0, -5,
      0,  0,  5,  5,  5,  5,  0, -5,
    -10,  5,  5,  5,  5,  5,  0,-10,
    -10,  0,  5,  0,  0,  0,  0,-10,
    -20,-10,-10, -5, -5,-10,-10,-20
  ],
  k_mid: [
    -30,-40,-40,-50,-50,-40,-40,-30,
    -30,-40,-40,-50,-50,-40,-40,-30,
    -30,-40,-40,-50,-50,-40,-40,-30,
    -30,-40,-40,-50,-50,-40,-40,-30,
    -20,-30,-30,-40,-40,-30,-30,-20,
    -10,-20,-20,-20,-20,-20,-20,-10,
     20, 20,  0,  0,  0,  0, 20, 20,
     20, 30, 10,  0,  0, 10, 30, 20
  ],
  k_end: [
    -50,-40,-30,-20,-20,-30,-40,-50,
    -30,-20,-10,  0,  0,-10,-20,-30,
    -30,-10, 20, 30, 30, 20,-10,-30,
    -30,-10, 30, 40, 40, 30,-10,-30,
    -30,-10, 30, 40, 40, 30,-10,-30,
    -30,-10, 20, 30, 30, 20,-10,-30,
    -30,-30,  0,  0,  0,  0,-30,-30,
    -50,-30,-30,-30,-30,-30,-30,-50
  ],
};

export function sqToRC(sq) {
  const f = FILES.indexOf(sq[0]);
  const r = RANKS.indexOf(sq[1]);
  return [r, f];
}

export function rcToSq(r, c) {
  if (r < 0 || r > 7 || c < 0 || c > 7) return null;
  return FILES[c] + RANKS[r];
}

export function idxToRC(idx) {
  return [Math.floor(idx / 8), idx % 8];
}

export function rcToIdx(r, c) {
  return r * 8 + c;
}

export function sqToIdx(sq) {
  const [r, c] = sqToRC(sq);
  return r * 8 + c;
}

export function idxToSq(idx) {
  return rcToSq(Math.floor(idx / 8), idx % 8);
}

export class ChessGame {
  constructor(fen = START_FEN) {
    this.load(fen);
  }

  load(fen = START_FEN) {
    const parts = fen.trim().split(/\s+/);
    const boardPart = parts[0];
    this.board = new Array(64).fill(null);

    let r = 0, c = 0;
    for (const ch of boardPart) {
      if (ch === '/') {
        r++;
        c = 0;
      } else if (ch >= '1' && ch <= '8') {
        c += parseInt(ch, 10);
      } else {
        const color = ch === ch.toUpperCase() ? 'w' : 'b';
        const type = ch.toLowerCase();
        this.board[r * 8 + c] = { type, color };
        c++;
      }
    }

    this.turn = parts[1] || 'w';
    const castling = parts[2] || '-';
    this.castling = {
      wK: castling.includes('K'),
      wQ: castling.includes('Q'),
      bK: castling.includes('k'),
      bQ: castling.includes('q'),
    };
    this.epSquare = parts[3] && parts[3] !== '-' ? sqToIdx(parts[3]) : null;
    this.halfmove = parseInt(parts[4] || '0', 10);
    this.fullmove = parseInt(parts[5] || '1', 10);
    this.history = [];
    return true;
  }

  clone() {
    const g = new ChessGame(this.fen());
    return g;
  }

  fen() {
    let out = '';
    for (let r = 0; r < 8; r++) {
      let empty = 0;
      for (let c = 0; c < 8; c++) {
        const p = this.board[r * 8 + c];
        if (!p) {
          empty++;
        } else {
          if (empty > 0) { out += empty; empty = 0; }
          out += p.color === 'w' ? p.type.toUpperCase() : p.type;
        }
      }
      if (empty > 0) out += empty;
      if (r < 7) out += '/';
    }
    let cast = '';
    if (this.castling.wK) cast += 'K';
    if (this.castling.wQ) cast += 'Q';
    if (this.castling.bK) cast += 'k';
    if (this.castling.bQ) cast += 'q';
    if (!cast) cast = '-';
    const ep = this.epSquare !== null ? idxToSq(this.epSquare) : '-';
    return `${out} ${this.turn} ${cast} ${ep} ${this.halfmove} ${this.fullmove}`;
  }

  get(sq) {
    return this.board[sqToIdx(sq)];
  }

  findKing(color) {
    for (let i = 0; i < 64; i++) {
      const p = this.board[i];
      if (p && p.color === color && p.type === 'k') return i;
    }
    return -1;
  }

  isSquareAttacked(idx, byColor) {
    const r = Math.floor(idx / 8);
    const c = idx % 8;

    // Pawn attacks
    const pawnDir = byColor === 'w' ? 1 : -1;
    for (const dc of [-1, 1]) {
      const pr = r + pawnDir;
      const pc = c + dc;
      if (pr >= 0 && pr < 8 && pc >= 0 && pc < 8) {
        const p = this.board[pr * 8 + pc];
        if (p && p.color === byColor && p.type === 'p') return true;
      }
    }

    // Knight attacks
    const kn = [[-2,-1],[-2,1],[-1,-2],[-1,2],[1,-2],[1,2],[2,-1],[2,1]];
    for (const [dr, dc] of kn) {
      const nr = r + dr, nc = c + dc;
      if (nr >= 0 && nr < 8 && nc >= 0 && nc < 8) {
        const p = this.board[nr * 8 + nc];
        if (p && p.color === byColor && p.type === 'n') return true;
      }
    }

    // King attacks
    for (let dr = -1; dr <= 1; dr++) {
      for (let dc = -1; dc <= 1; dc++) {
        if (dr === 0 && dc === 0) continue;
        const kr = r + dr, kc = c + dc;
        if (kr >= 0 && kr < 8 && kc >= 0 && kc < 8) {
          const p = this.board[kr * 8 + kc];
          if (p && p.color === byColor && p.type === 'k') return true;
        }
      }
    }

    // Orthogonal (Rook / Queen)
    const ortho = [[-1,0],[1,0],[0,-1],[0,1]];
    for (const [dr, dc] of ortho) {
      let nr = r + dr, nc = c + dc;
      while (nr >= 0 && nr < 8 && nc >= 0 && nc < 8) {
        const p = this.board[nr * 8 + nc];
        if (p) {
          if (p.color === byColor && (p.type === 'r' || p.type === 'q')) return true;
          break;
        }
        nr += dr; nc += dc;
      }
    }

    // Diagonal (Bishop / Queen)
    const diag = [[-1,-1],[-1,1],[1,-1],[1,1]];
    for (const [dr, dc] of diag) {
      let nr = r + dr, nc = c + dc;
      while (nr >= 0 && nr < 8 && nc >= 0 && nc < 8) {
        const p = this.board[nr * 8 + nc];
        if (p) {
          if (p.color === byColor && (p.type === 'b' || p.type === 'q')) return true;
          break;
        }
        nr += dr; nc += dc;
      }
    }

    return false;
  }

  inCheck(color = this.turn) {
    const kIdx = this.findKing(color);
    if (kIdx === -1) return false;
    return this.isSquareAttacked(kIdx, color === 'w' ? 'b' : 'w');
  }

  generatePseudoMoves(color = this.turn) {
    const moves = [];
    const opp = color === 'w' ? 'b' : 'w';

    for (let i = 0; i < 64; i++) {
      const p = this.board[i];
      if (!p || p.color !== color) continue;
      const r = Math.floor(i / 8);
      const c = i % 8;

      if (p.type === 'p') {
        const dir = color === 'w' ? -1 : 1;
        const startRow = color === 'w' ? 6 : 1;
        const promoRow = color === 'w' ? 0 : 7;

        const r1 = r + dir;
        if (r1 >= 0 && r1 < 8 && !this.board[r1 * 8 + c]) {
          if (r1 === promoRow) {
            for (const pr of ['q', 'r', 'b', 'n']) {
              moves.push({ from: i, to: r1 * 8 + c, piece: 'p', promotion: pr });
            }
          } else {
            moves.push({ from: i, to: r1 * 8 + c, piece: 'p' });
            const r2 = r + 2 * dir;
            if (r === startRow && !this.board[r2 * 8 + c]) {
              moves.push({ from: i, to: r2 * 8 + c, piece: 'p', doublePawn: true });
            }
          }
        }

        // Captures
        for (const dc of [-1, 1]) {
          const nc = c + dc;
          if (nc >= 0 && nc < 8 && r1 >= 0 && r1 < 8) {
            const targetIdx = r1 * 8 + nc;
            const target = this.board[targetIdx];
            if (target && target.color === opp) {
              if (r1 === promoRow) {
                for (const pr of ['q', 'r', 'b', 'n']) {
                  moves.push({ from: i, to: targetIdx, piece: 'p', captured: target.type, promotion: pr });
                }
              } else {
                moves.push({ from: i, to: targetIdx, piece: 'p', captured: target.type });
              }
            } else if (targetIdx === this.epSquare) {
              moves.push({ from: i, to: targetIdx, piece: 'p', captured: 'p', enPassant: true });
            }
          }
        }
      } else if (p.type === 'n') {
        const kn = [[-2,-1],[-2,1],[-1,-2],[-1,2],[1,-2],[1,2],[2,-1],[2,1]];
        for (const [dr, dc] of kn) {
          const nr = r + dr, nc = c + dc;
          if (nr >= 0 && nr < 8 && nc >= 0 && nc < 8) {
            const tIdx = nr * 8 + nc;
            const target = this.board[tIdx];
            if (!target || target.color === opp) {
              moves.push({ from: i, to: tIdx, piece: 'n', captured: target ? target.type : undefined });
            }
          }
        }
      } else if (p.type === 'b' || p.type === 'r' || p.type === 'q') {
        const dirs = [];
        if (p.type !== 'r') dirs.push([-1,-1],[-1,1],[1,-1],[1,1]);
        if (p.type !== 'b') dirs.push([-1,0],[1,0],[0,-1],[0,1]);
        for (const [dr, dc] of dirs) {
          let nr = r + dr, nc = c + dc;
          while (nr >= 0 && nr < 8 && nc >= 0 && nc < 8) {
            const tIdx = nr * 8 + nc;
            const target = this.board[tIdx];
            if (!target) {
              moves.push({ from: i, to: tIdx, piece: p.type });
            } else {
              if (target.color === opp) {
                moves.push({ from: i, to: tIdx, piece: p.type, captured: target.type });
              }
              break;
            }
            nr += dr; nc += dc;
          }
        }
      } else if (p.type === 'k') {
        for (let dr = -1; dr <= 1; dr++) {
          for (let dc = -1; dc <= 1; dc++) {
            if (dr === 0 && dc === 0) continue;
            const nr = r + dr, nc = c + dc;
            if (nr >= 0 && nr < 8 && nc >= 0 && nc < 8) {
              const tIdx = nr * 8 + nc;
              const target = this.board[tIdx];
              if (!target || target.color === opp) {
                moves.push({ from: i, to: tIdx, piece: 'k', captured: target ? target.type : undefined });
              }
            }
          }
        }
        // Castling
        if (color === 'w' && i === 60 && !this.isSquareAttacked(60, 'b')) {
          if (this.castling.wK && !this.board[61] && !this.board[62] &&
              this.board[63]?.type === 'r' && this.board[63]?.color === 'w' &&
              !this.isSquareAttacked(61, 'b') && !this.isSquareAttacked(62, 'b')) {
            moves.push({ from: 60, to: 62, piece: 'k', castle: 'K' });
          }
          if (this.castling.wQ && !this.board[59] && !this.board[58] && !this.board[57] &&
              this.board[56]?.type === 'r' && this.board[56]?.color === 'w' &&
              !this.isSquareAttacked(59, 'b') && !this.isSquareAttacked(58, 'b')) {
            moves.push({ from: 60, to: 58, piece: 'k', castle: 'Q' });
          }
        } else if (color === 'b' && i === 4 && !this.isSquareAttacked(4, 'w')) {
          if (this.castling.bK && !this.board[5] && !this.board[6] &&
              this.board[7]?.type === 'r' && this.board[7]?.color === 'b' &&
              !this.isSquareAttacked(5, 'w') && !this.isSquareAttacked(6, 'w')) {
            moves.push({ from: 4, to: 6, piece: 'k', castle: 'K' });
          }
          if (this.castling.bQ && !this.board[3] && !this.board[2] && !this.board[1] &&
              this.board[0]?.type === 'r' && this.board[0]?.color === 'b' &&
              !this.isSquareAttacked(3, 'w') && !this.isSquareAttacked(2, 'w')) {
            moves.push({ from: 4, to: 2, piece: 'k', castle: 'Q' });
          }
        }
      }
    }
    return moves;
  }

  makeMoveRaw(move) {
    const prev = {
      capturedPiece: this.board[move.to],
      castling: { ...this.castling },
      epSquare: this.epSquare,
      halfmove: this.halfmove,
      fullmove: this.fullmove,
      turn: this.turn,
      epCapturedIdx: null,
    };

    const moving = this.board[move.from];
    this.board[move.to] = move.promotion ? { type: move.promotion, color: moving.color } : moving;
    this.board[move.from] = null;

    if (move.enPassant) {
      const capIdx = moving.color === 'w' ? move.to + 8 : move.to - 8;
      prev.epCapturedIdx = capIdx;
      prev.capturedPiece = this.board[capIdx];
      this.board[capIdx] = null;
    }

    if (move.castle) {
      if (moving.color === 'w') {
        if (move.castle === 'K') { this.board[61] = this.board[63]; this.board[63] = null; }
        else { this.board[59] = this.board[56]; this.board[56] = null; }
      } else {
        if (move.castle === 'K') { this.board[5] = this.board[7]; this.board[7] = null; }
        else { this.board[3] = this.board[0]; this.board[0] = null; }
      }
    }

    // Update castling rights
    if (move.from === 60 || move.to === 60) { this.castling.wK = false; this.castling.wQ = false; }
    if (move.from === 4 || move.to === 4) { this.castling.bK = false; this.castling.bQ = false; }
    if (move.from === 63 || move.to === 63) this.castling.wK = false;
    if (move.from === 56 || move.to === 56) this.castling.wQ = false;
    if (move.from === 7 || move.to === 7) this.castling.bK = false;
    if (move.from === 0 || move.to === 0) this.castling.bQ = false;

    this.epSquare = move.doublePawn ? (move.from + move.to) / 2 : null;
    this.halfmove = (moving.type === 'p' || move.captured) ? 0 : this.halfmove + 1;
    if (this.turn === 'b') this.fullmove++;
    this.turn = this.turn === 'w' ? 'b' : 'w';

    return prev;
  }

  unmakeMoveRaw(move, prev) {
    this.turn = prev.turn;
    this.castling = prev.castling;
    this.epSquare = prev.epSquare;
    this.halfmove = prev.halfmove;
    this.fullmove = prev.fullmove;

    const movedPiece = move.promotion ? { type: 'p', color: this.turn } : this.board[move.to];
    this.board[move.from] = movedPiece;

    if (move.enPassant) {
      this.board[move.to] = null;
      this.board[prev.epCapturedIdx] = prev.capturedPiece;
    } else {
      this.board[move.to] = prev.capturedPiece;
    }

    if (move.castle) {
      if (this.turn === 'w') {
        if (move.castle === 'K') { this.board[63] = this.board[61]; this.board[61] = null; }
        else { this.board[56] = this.board[59]; this.board[59] = null; }
      } else {
        if (move.castle === 'K') { this.board[7] = this.board[5]; this.board[5] = null; }
        else { this.board[0] = this.board[3]; this.board[3] = null; }
      }
    }
  }

  legalMoves(fromSq = null) {
    const pseudo = this.generatePseudoMoves(this.turn);
    const legal = [];
    const mover = this.turn;
    const filterIdx = fromSq ? sqToIdx(fromSq) : null;

    for (const m of pseudo) {
      if (filterIdx !== null && m.from !== filterIdx) continue;
      const prev = this.makeMoveRaw(m);
      if (!this.inCheck(mover)) {
        legal.push({
          ...m,
          fromSq: idxToSq(m.from),
          toSq: idxToSq(m.to),
          uci: idxToSq(m.from) + idxToSq(m.to) + (m.promotion || ''),
        });
      }
      this.unmakeMoveRaw(m, prev);
    }
    return legal;
  }

  moveToSan(move, allLegal = null) {
    if (move.castle === 'K') return 'O-O';
    if (move.castle === 'Q') return 'O-O-O';

    const legal = allLegal || this.legalMoves();
    let san = '';
    if (move.piece === 'p') {
      if (move.captured) san += idxToSq(move.from)[0] + 'x';
      san += idxToSq(move.to);
      if (move.promotion) san += '=' + move.promotion.toUpperCase();
    } else {
      san += move.piece.toUpperCase();
      const others = legal.filter(
        m => m.piece === move.piece && m.to === move.to && m.from !== move.from
      );
      if (others.length > 0) {
        const fromFile = idxToSq(move.from)[0];
        const fromRank = idxToSq(move.from)[1];
        const sameFile = others.some(m => idxToSq(m.from)[0] === fromFile);
        const sameRank = others.some(m => idxToSq(m.from)[1] === fromRank);
        if (!sameFile) san += fromFile;
        else if (!sameRank) san += fromRank;
        else san += fromFile + fromRank;
      }
      if (move.captured) san += 'x';
      san += idxToSq(move.to);
    }

    const prev = this.makeMoveRaw(move);
    if (this.inCheck(this.turn)) {
      const oppMoves = this.legalMoves();
      san += oppMoves.length === 0 ? '#' : '+';
    }
    this.unmakeMoveRaw(move, prev);
    return san;
  }

  move(spec) {
    const legal = this.legalMoves();
    let chosen = null;

    if (typeof spec === 'string') {
      const clean = spec.trim().replace(/[+#!?]+$/g, '');
      // Try UCI first (e.g. e2e4 or e7e8q)
      if (/^[a-h][1-8][a-h][1-8][qrbn]?$/i.test(clean)) {
        chosen = legal.find(m => m.uci === clean.toLowerCase());
      }
      if (!chosen) {
        // Try SAN
        for (const m of legal) {
          const san = this.moveToSan(m, legal).replace(/[+#]+$/g, '');
          if (san === clean || san.replace(/0/g, 'O') === clean.replace(/0/g, 'O')) {
            chosen = m;
            break;
          }
        }
      }
    } else if (spec && typeof spec === 'object') {
      const fromIdx = typeof spec.from === 'string' ? sqToIdx(spec.from) : spec.from;
      const toIdx = typeof spec.to === 'string' ? sqToIdx(spec.to) : spec.to;
      chosen = legal.find(
        m => m.from === fromIdx && m.to === toIdx && (!spec.promotion || m.promotion === spec.promotion)
      );
      if (!chosen && !spec.promotion) {
        chosen = legal.find(m => m.from === fromIdx && m.to === toIdx && m.promotion === 'q');
      }
    }

    if (!chosen) return null;
    const san = this.moveToSan(chosen, legal);
    const prev = this.makeMoveRaw(chosen);
    const record = { ...chosen, san, prev, fenAfter: this.fen() };
    this.history.push(record);
    return record;
  }

  undo() {
    if (this.history.length === 0) return null;
    const last = this.history.pop();
    this.unmakeMoveRaw(last, last.prev);
    return last;
  }

  isCheckmate() {
    return this.inCheck(this.turn) && this.legalMoves().length === 0;
  }

  isStalemate() {
    return !this.inCheck(this.turn) && this.legalMoves().length === 0;
  }

  isInsufficientMaterial() {
    const pieces = [];
    for (let i = 0; i < 64; i++) {
      const p = this.board[i];
      if (p && p.type !== 'k') pieces.push(p);
    }
    if (pieces.length === 0) return true;
    if (pieces.length === 1 && (pieces[0].type === 'n' || pieces[0].type === 'b')) return true;
    return false;
  }

  isGameOver() {
    return this.legalMoves().length === 0 || this.isInsufficientMaterial() || this.halfmove >= 100;
  }

  // Count material balance (positive = White ahead)
  materialBalance() {
    let score = 0;
    for (let i = 0; i < 64; i++) {
      const p = this.board[i];
      if (!p || p.type === 'k') continue;
      const val = PIECE_VALUES[p.type] / 100;
      score += p.color === 'w' ? val : -val;
    }
    return Math.round(score * 10) / 10;
  }

  // Detect undefended / hanging pieces for `color`
  findHangingPieces(color) {
    const opp = color === 'w' ? 'b' : 'w';
    const hanging = [];
    for (let i = 0; i < 64; i++) {
      const p = this.board[i];
      if (!p || p.color !== color || p.type === 'k') continue;
      if (this.isSquareAttacked(i, opp) && !this.isSquareAttacked(i, color)) {
        hanging.push({ sq: idxToSq(i), piece: p.type, color });
      }
    }
    return hanging;
  }

  // Static evaluation in centipawns from White's perspective
  evaluate() {
    let whiteMat = 0, blackMat = 0;
    let score = 0;
    let wKing = -1, bKing = -1;

    for (let i = 0; i < 64; i++) {
      const p = this.board[i];
      if (!p) continue;
      if (p.type === 'k') {
        if (p.color === 'w') wKing = i;
        else bKing = i;
        continue;
      }
      const val = PIECE_VALUES[p.type];
      if (p.color === 'w') whiteMat += val;
      else blackMat += val;
    }

    const isEndgame = (whiteMat + blackMat) < 2600;

    for (let i = 0; i < 64; i++) {
      const p = this.board[i];
      if (!p) continue;
      const pstIdx = p.color === 'w' ? i : (7 - Math.floor(i / 8)) * 8 + (i % 8);
      let pstVal = 0;
      if (p.type === 'k') {
        pstVal = isEndgame ? PST.k_end[pstIdx] : PST.k_mid[pstIdx];
      } else {
        pstVal = PST[p.type][pstIdx];
      }
      const total = PIECE_VALUES[p.type] + pstVal;
      score += p.color === 'w' ? total : -total;
    }

    // Mop-up evaluation in endgames when one side has big material advantage
    if (isEndgame && wKing !== -1 && bKing !== -1) {
      const diff = whiteMat - blackMat;
      if (Math.abs(diff) >= 400) {
        const winK = diff > 0 ? wKing : bKing;
        const loseK = diff > 0 ? bKing : wKing;
        const [lr, lc] = idxToRC(loseK);
        const [wr, wc] = idxToRC(winK);
        const centerDist = Math.abs(lr - 3.5) + Math.abs(lc - 3.5);
        const kingDist = Math.abs(wr - lr) + Math.abs(wc - lc);
        const mopUp = Math.round(centerDist * 22 + (14 - kingDist) * 10);
        score += diff > 0 ? mopUp : -mopUp;
      }
    }

    return score;
  }

  // Alpha-Beta Search returning { move, score } (score from White's perspective)
  findBestMove(depth = 2) {
    const maximizing = this.turn === 'w';
    const legal = this.legalMoves();
    if (legal.length === 0) return { move: null, score: this.inCheck() ? (maximizing ? -99999 : 99999) : 0 };

    // Order moves: captures & promotions first
    legal.sort((a, b) => {
      const scoreA = (a.captured ? PIECE_VALUES[a.captured] * 10 - PIECE_VALUES[a.piece] : 0) + (a.promotion ? 800 : 0);
      const scoreB = (b.captured ? PIECE_VALUES[b.captured] * 10 - PIECE_VALUES[b.piece] : 0) + (b.promotion ? 800 : 0);
      return scoreB - scoreA;
    });

    let bestMove = legal[0];
    let bestScore = maximizing ? -Infinity : Infinity;
    let alpha = -Infinity;
    let beta = Infinity;

    for (const m of legal) {
      const prev = this.makeMoveRaw(m);
      const val = this._alphabeta(depth - 1, alpha, beta, !maximizing);
      this.unmakeMoveRaw(m, prev);

      if (maximizing) {
        if (val > bestScore) {
          bestScore = val;
          bestMove = m;
        }
        alpha = Math.max(alpha, bestScore);
      } else {
        if (val < bestScore) {
          bestScore = val;
          bestMove = m;
        }
        beta = Math.min(beta, bestScore);
      }
    }

    return { move: bestMove, score: bestScore };
  }

  _alphabeta(depth, alpha, beta, maximizing) {
    const legal = this.legalMoves();
    if (legal.length === 0) {
      if (this.inCheck(this.turn)) {
        return maximizing ? -90000 - depth * 100 : 90000 + depth * 100;
      }
      return 0; // Stalemate
    }
    if (depth === 0) {
      return this._quiesce(alpha, beta, maximizing, 4);
    }

    // Move ordering for faster pruning
    legal.sort((a, b) => {
      const scoreA = (a.captured ? PIECE_VALUES[a.captured] * 10 - PIECE_VALUES[a.piece] : 0) + (a.promotion ? 800 : 0);
      const scoreB = (b.captured ? PIECE_VALUES[b.captured] * 10 - PIECE_VALUES[b.piece] : 0) + (b.promotion ? 800 : 0);
      return scoreB - scoreA;
    });

    if (maximizing) {
      let maxEval = -Infinity;
      for (const m of legal) {
        const prev = this.makeMoveRaw(m);
        const ev = this._alphabeta(depth - 1, alpha, beta, false);
        this.unmakeMoveRaw(m, prev);
        if (ev > maxEval) maxEval = ev;
        if (ev > alpha) alpha = ev;
        if (beta <= alpha) break;
      }
      return maxEval;
    } else {
      let minEval = Infinity;
      for (const m of legal) {
        const prev = this.makeMoveRaw(m);
        const ev = this._alphabeta(depth - 1, alpha, beta, true);
        this.unmakeMoveRaw(m, prev);
        if (ev < minEval) minEval = ev;
        if (ev < beta) beta = ev;
        if (beta <= alpha) break;
      }
      return minEval;
    }
  }

  // Quiescence search: resolves all tactical captures/promotions so exchanges are never misread as blunders
  _quiesce(alpha, beta, maximizing, qDepth) {
    const standPat = this.evaluate();
    if (qDepth <= 0) return standPat;

    if (maximizing) {
      if (standPat >= beta) return beta;
      if (standPat > alpha) alpha = standPat;

      const captures = this.legalMoves().filter(m => m.captured || m.promotion);
      captures.sort((a, b) => {
        const sA = (a.captured ? PIECE_VALUES[a.captured] * 10 - PIECE_VALUES[a.piece] : 0) + (a.promotion ? 800 : 0);
        const sB = (b.captured ? PIECE_VALUES[b.captured] * 10 - PIECE_VALUES[b.piece] : 0) + (b.promotion ? 800 : 0);
        return sB - sA;
      });

      for (const m of captures) {
        const prev = this.makeMoveRaw(m);
        const score = this._quiesce(alpha, beta, false, qDepth - 1);
        this.unmakeMoveRaw(m, prev);
        if (score >= beta) return beta;
        if (score > alpha) alpha = score;
      }
      return alpha;
    } else {
      if (standPat <= alpha) return alpha;
      if (standPat < beta) beta = standPat;

      const captures = this.legalMoves().filter(m => m.captured || m.promotion);
      captures.sort((a, b) => {
        const sA = (a.captured ? PIECE_VALUES[a.captured] * 10 - PIECE_VALUES[a.piece] : 0) + (a.promotion ? 800 : 0);
        const sB = (b.captured ? PIECE_VALUES[b.captured] * 10 - PIECE_VALUES[b.piece] : 0) + (b.promotion ? 800 : 0);
        return sB - sA;
      });

      for (const m of captures) {
        const prev = this.makeMoveRaw(m);
        const score = this._quiesce(alpha, beta, true, qDepth - 1);
        this.unmakeMoveRaw(m, prev);
        if (score <= alpha) return alpha;
        if (score < beta) beta = score;
      }
      return beta;
    }
  }
}

// Parse PGN string into { headers, moves: [{ san, fromSq, toSq, uci, fenAfter, color, moveNum }] }
export function parsePGN(pgnText) {
  const headers = {};
  const headerRegex = /\[(\w+)\s+"([^"]*)"\]/g;
  let match;
  while ((match = headerRegex.exec(pgnText)) !== null) {
    headers[match[1]] = match[2];
  }

  let body = pgnText
    .replace(/\[[^\]]*\]/g, ' ')
    .replace(/\{[^}]*\}/g, ' ')
    .replace(/\([^)]*\)/g, ' ')
    .replace(/\$\d+/g, ' ')
    .replace(/\d+\.(\.\.)?/g, ' ')
    .replace(/\b(1-0|0-1|1\/2-1\/2|\*)\b/g, ' ')
    .trim();

  const tokens = body.split(/\s+/).filter(Boolean);
  const game = new ChessGame(headers.FEN || START_FEN);
  const moves = [];

  for (const tok of tokens) {
    const color = game.turn;
    const moveNum = game.fullmove;
    const res = game.move(tok);
    if (!res) break;
    moves.push({
      san: res.san,
      fromSq: res.fromSq,
      toSq: res.toSq,
      uci: res.uci,
      fenAfter: res.fenAfter,
      color,
      moveNum,
      piece: res.piece,
      captured: res.captured,
      castle: res.castle,
    });
  }

  return { headers, startFen: headers.FEN || START_FEN, moves };
}

const PIECE_ACC_RU = {
  p: 'пешку',
  n: 'коня',
  b: 'слона',
  r: 'ладью',
  q: 'ферзя',
  k: 'короля',
};

function explainWhyBetter(gameBefore, bestMove, bestSan, hangingBefore, refutationSan, loss) {
  if (!bestMove || !bestSan) return '';
  if (bestSan.endsWith('#')) {
    return `Ход ${bestSan} ставит мгновенный мат!`;
  }
  if (bestMove.castle) {
    return `Ход ${bestSan} (рокировка) уводит короля из центра в безопасность и сразу подключает ладью в игру.`;
  }
  if (bestMove.promotion) {
    return `Ход ${bestSan} превращает пешку в сильную фигуру и решает исход партии.`;
  }
  if (bestMove.captured) {
    const capName = PIECE_ACC_RU[bestMove.captured] || 'фигуру';
    const checkBonus = bestSan.includes('+') ? ' с шахом' : '';
    return `Ход ${bestSan} выигрывает материал — забирает ${capName} на ${bestMove.toSq}${checkBonus}.`;
  }
  const savedHanging = hangingBefore.find(h => h.sq === bestMove.fromSq);
  if (savedHanging) {
    return `Ход ${bestSan} спасает твою незащищённую фигуру (${PIECE_ACC_RU[savedHanging.piece]} с ${savedHanging.sq}) из-под боя!`;
  }
  if (bestSan.includes('+')) {
    return `Ход ${bestSan} даёт активный шах, перехватывает инициативу и не даёт сопернику реализовать угрозы.`;
  }
  const movedPiece = gameBefore.get(bestMove.fromSq);
  const startRank = movedPiece?.color === 'w' ? '1' : '8';
  if (gameBefore.fullmove <= 10 && movedPiece && (movedPiece.type === 'n' || movedPiece.type === 'b') && bestMove.fromSq[1] === startRank) {
    return `Ход ${bestSan} развивает ${PIECE_ACC_RU[movedPiece.type]} к центру по принципам дебюта и не оставляет слабостей.`;
  }
  const lossText = loss >= 50000 ? 'и спасает позицию от мата' : `и сохраняет ~${(loss / 100).toFixed(1)} пешки`;
  if (refutationSan) {
    return `Ход ${bestSan} заранее защищает позицию от опасного ответа соперника (${refutationSan}) ${lossText}.`;
  }
  return `Ход ${bestSan} активнее располагает фигуры ${loss >= 50000 ? 'и не допускает мата' : `и сохраняет преимущество (~${(loss / 100).toFixed(1)} пешки)`}.`;
}

// Analyze a parsed PGN game for an 800 -> 1200 player
export function analyzeGamePGN(parsed, playerColor = 'w', searchDepth = 2) {
  const game = new ChessGame(parsed.startFen);
  const plies = [];

  let blunders = 0, mistakes = 0, inaccuracies = 0, goodMoves = 0;
  let castledBy10 = false;
  let earlyQueenOut = false;
  let hangingCount = 0;

  for (let i = 0; i < parsed.moves.length; i++) {
    const m = parsed.moves[i];
    const fenBefore = game.fen();
    const gameBefore = game.clone();
    const hangingBefore = gameBefore.findHangingPieces(m.color).filter(h => h.piece !== 'p');

    // Compute best move before the played move
    const best = game.findBestMove(searchDepth);
    const bestSan = best.move ? game.moveToSan(best.move) : null;
    const bestEval = best.score; // White's perspective

    // Apply played move
    game.move(m.uci);
    const afterRes = game.findBestMove(Math.max(1, searchDepth - 1));
    const afterEval = afterRes.score;
    const refutationMove = afterRes.move;
    const refutationSan = refutationMove ? game.moveToSan(refutationMove) : null;

    // Evaluation loss for the side that just moved (positive = worse)
    const loss = m.color === 'w' ? (bestEval - afterEval) : (afterEval - bestEval);

    let tag = 'ok';
    let whyBad = '';
    let whyBetter = '';
    let comment = '';

    const hanging = game.findHangingPieces(m.color);
    const leftHanging = hanging.filter(h => h.piece !== 'p');
    const oppMateScore = m.color === 'w' ? afterEval <= -80000 : afterEval >= 80000;
    const missedOurMate = m.color === 'w' ? (bestEval >= 80000 && afterEval < 80000) : (bestEval <= -80000 && afterEval > -80000);

    if (best.move && best.move.uci === m.uci) {
      tag = 'best';
      if (m.color === playerColor) goodMoves++;
      if (m.castle) comment = 'Отличный ход! Рокировка вовремя уводит короля в безопасность.';
      else if (m.captured) comment = `Отличный ход! Ты точно забрал ${PIECE_ACC_RU[m.captured]} — это лучшая рекомендация движка.`;
      else comment = 'Отличный ход — совпадает с лучшей рекомендацией движка.';
    } else if (loss >= 260 || oppMateScore || missedOurMate) {
      tag = 'blunder';
      if (m.color === playerColor) blunders++;

      if (oppMateScore && refutationSan) {
        whyBad = refutationSan.endsWith('#')
          ? `Ты зевнул мат в 1 ход! Соперник немедленно отвечает ${refutationSan} и выигрывает партию.`
          : `Ты попал под форсированный мат! После твоего хода соперник начинает смертельную атаку ходом ${refutationSan}.`;
      } else if (missedOurMate && bestSan) {
        whyBad = `Ты упустил выигрывающий мат! В этой позиции у тебя уже был решающий удар.`;
      } else if (refutationMove && refutationMove.captured && refutationMove.captured !== 'p') {
        if (m.color === playerColor && leftHanging.length > 0) hangingCount++;
        const capName = PIECE_ACC_RU[refutationMove.captured];
        whyBad = `После твоего хода соперник отвечает ${refutationSan} и выигрывает твою фигуру (${capName} на ${refutationMove.toSq})! Проверяй ШВН перед ходом.`;
      } else if (leftHanging.length > 0) {
        if (m.color === playerColor) hangingCount++;
        const h = leftHanging[0];
        whyBad = `Фигура (${PIECE_NAMES_RU[h.piece]} на ${h.sq}) осталась под боем без защиты — соперник может наказать ходом ${refutationSan || 'взятием'}.`;
      } else if (best.move && best.move.captured && best.move.captured !== 'p') {
        whyBad = `Ты пропустил бесплатное или выгодное взятие (${PIECE_ACC_RU[best.move.captured]} на ${best.move.toSq}) — потеря преимущества ~${(loss / 100).toFixed(1)} пешки.`;
      } else if (refutationSan && refutationSan.includes('+')) {
        whyBad = `Твой ход позволяет сопернику перехватить инициативу с шахом ${refutationSan} и выиграть материал (потеря ~${(loss / 100).toFixed(1)} пешки).`;
      } else {
        whyBad = `Серьёзная потеря позиции (~${(loss / 100).toFixed(1)} пешки)${refutationSan ? `: соперник получает сильный ответ ${refutationSan}` : ''}.`;
      }

      whyBetter = explainWhyBetter(gameBefore, best.move, bestSan, hangingBefore, refutationSan, loss);
      comment = `${whyBad} ${whyBetter}`.trim();
    } else if (loss >= 130) {
      tag = 'mistake';
      if (m.color === playerColor) mistakes++;

      if (refutationMove && refutationMove.captured) {
        whyBad = `Ошибка: ты позволяешь сопернику сыграть ${refutationSan} и забрать ${PIECE_ACC_RU[refutationMove.captured]} на ${refutationMove.toSq} (потеря ~${(loss / 100).toFixed(1)} пешки).`;
      } else if (best.move && best.move.captured) {
        whyBad = `Ты упустил возможность выиграть ${PIECE_ACC_RU[best.move.captured]} на ${best.move.toSq}.`;
      } else if (m.piece === 'q' && m.moveNum <= 6 && !m.captured) {
        whyBad = `Ранний выход ферзя в дебюте теряет время — соперник развивается с темпом ходом ${refutationSan || 'лёгкой фигуры'}.`;
      } else {
        whyBad = `Неудачный ход (потеря ~${(loss / 100).toFixed(1)} пешки)${refutationSan ? ` — у соперника появляется сильный ответ ${refutationSan}` : ''}.`;
      }

      whyBetter = explainWhyBetter(gameBefore, best.move, bestSan, hangingBefore, refutationSan, loss);
      comment = `${whyBad} ${whyBetter}`.trim();
    } else if (loss >= 65) {
      tag = 'inaccuracy';
      if (m.color === playerColor) inaccuracies++;
      whyBad = `Небольшая неточность (~${(loss / 100).toFixed(1)} пешки): ход пассивнее сильнейшего продолжения.`;
      whyBetter = explainWhyBetter(gameBefore, best.move, bestSan, hangingBefore, refutationSan, loss);
      comment = `${whyBad} ${whyBetter}`.trim();
    } else {
      tag = 'good';
      if (m.color === playerColor) goodMoves++;
      if (m.castle) comment = 'Надёжный ход — рокировка защищает короля.';
      else if (m.captured) comment = `Крепкое взятие (${PIECE_ACC_RU[m.captured]} на ${m.toSq}).`;
      else comment = 'Надёжный, крепкий ход без потери позиции.';
    }

    // Track opening principles for the player
    if (m.color === playerColor) {
      if (m.castle && m.moveNum <= 10) castledBy10 = true;
      if (m.piece === 'q' && m.moveNum <= 5 && !m.captured) earlyQueenOut = true;
    }

    plies.push({
      ...m,
      fenBefore,
      evalAfter: afterEval,
      bestMove: best.move ? { fromSq: best.move.fromSq, toSq: best.move.toSq, san: bestSan } : null,
      refutationMove: refutationMove ? { fromSq: refutationMove.fromSq, toSq: refutationMove.toSq, san: refutationSan } : null,
      loss: Math.max(0, Math.round(loss)),
      tag,
      whyBad,
      whyBetter,
      comment,
      hanging: leftHanging,
    });
  }

  const tips = [];
  if (blunders > 0) {
    tips.push(`Обнаружено зевков: ${blunders}. Перед каждым ходом задавай вопрос: «Какие фигуры соперник атакует после моего хода?»`);
  } else {
    tips.push('Отлично! В этой партии не было грубых зевков — это главный фундамент для роста выше 1000 Эло.');
  }
  if (!castledBy10 && parsed.moves.length >= 20) {
    tips.push('Рокировка не была сделана в первые 10 ходов. Старайся уводить короля в безопасность пораньше.');
  }
  if (earlyQueenOut) {
    tips.push('Ранний выход ферзя (до 5-го хода): соперник может выигрывать темпы, нападая на него лёгкими фигурами.');
  }
  if (hangingCount > 0) {
    tips.push(`Были оставлены незащищённые фигуры (${hangingCount} раз). Потренируй Модуль 1 («Анти-зевки и ШВН»).`);
  }

  return {
    plies,
    summary: { blunders, mistakes, inaccuracies, goodMoves, castledBy10, earlyQueenOut, tips },
  };
}

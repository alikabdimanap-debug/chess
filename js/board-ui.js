// Reusable Interactive Chessboard UI Component
// Supports click-to-move, drag-and-drop, legal move dots, last-move & check highlights,
// SVG arrows (hints / best moves), board flip, and pawn promotion picker.

import { FILES, RANKS, idxToSq, sqToIdx } from './chess-engine.js?v=7';
import { getPieceSvg } from './pieces-svg.js?v=7';

let _audioCtx = null;
export function playChessSound(kind = 'move') {
  if (localStorage.getItem('chess_coach_muted') === '1') return;
  try {
    if (!_audioCtx) _audioCtx = new (window.AudioContext || window.webkitAudioContext)();
    if (_audioCtx.state === 'suspended') _audioCtx.resume();
    const now = _audioCtx.currentTime;
    const osc = _audioCtx.createOscillator();
    const gain = _audioCtx.createGain();
    osc.connect(gain);
    gain.connect(_audioCtx.destination);
    if (kind === 'capture') {
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(150, now);
      osc.frequency.exponentialRampToValueAtTime(55, now + 0.085);
      gain.gain.setValueAtTime(0.18, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.09);
      osc.start(now); osc.stop(now + 0.095);
    } else if (kind === 'check') {
      osc.type = 'sine';
      osc.frequency.setValueAtTime(520, now);
      osc.frequency.exponentialRampToValueAtTime(340, now + 0.13);
      gain.gain.setValueAtTime(0.16, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.14);
      osc.start(now); osc.stop(now + 0.15);
    } else {
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(195, now);
      osc.frequency.exponentialRampToValueAtTime(92, now + 0.055);
      gain.gain.setValueAtTime(0.15, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.06);
      osc.start(now); osc.stop(now + 0.065);
    }
  } catch (_) {}
}

export class ChessBoardUI {
  constructor(container, options = {}) {
    this.container = container;
    this.game = options.game;
    this.orientation = options.orientation || 'w';
    this.interactive = options.interactive !== false;
    this.allowedColor = options.allowedColor || null; // 'w', 'b', or null (both)
    this.onMove = options.onMove || (() => {});

    this.selectedSq = null;
    this.legalTargets = [];
    this.lastMove = null; // { fromSq, toSq }
    this.arrows = []; // [{ fromSq, toSq, color }]
    this.hintSquares = []; // ['e2', 'e4']

    this._buildShell();
    this.render();
  }

  _buildShell() {
    this.container.innerHTML = '';
    this.container.classList.add('board-wrapper');

    this.gridEl = document.createElement('div');
    this.gridEl.className = 'chessboard-grid';
    this.container.appendChild(this.gridEl);

    this.svgOverlay = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    this.svgOverlay.setAttribute('viewBox', '0 0 800 800');
    this.svgOverlay.classList.add('board-arrows-svg');
    this.container.appendChild(this.svgOverlay);

    this.promoModal = document.createElement('div');
    this.promoModal.className = 'promo-modal hidden';
    this.container.appendChild(this.promoModal);
  }

  setGame(game, opts = {}) {
    this.game = game;
    if (opts.orientation) this.orientation = opts.orientation;
    if (opts.interactive !== undefined) this.interactive = opts.interactive;
    if (opts.allowedColor !== undefined) this.allowedColor = opts.allowedColor;
    if (opts.lastMove !== undefined) this.lastMove = opts.lastMove;
    if (opts.arrows !== undefined) this.arrows = opts.arrows;
    if (opts.hintSquares !== undefined) this.hintSquares = opts.hintSquares;
    this.selectedSq = null;
    this.legalTargets = [];
    this.render();
  }

  setArrows(arrows = []) {
    this.arrows = arrows;
    this._renderArrows();
  }

  setHintSquares(squares = []) {
    this.hintSquares = squares;
    this.render();
  }

  flip() {
    this.orientation = this.orientation === 'w' ? 'b' : 'w';
    this.render();
  }

  render() {
    if (!this.game) return;
    this.gridEl.innerHTML = '';

    const inCheckColor = this.game.inCheck(this.game.turn) ? this.game.turn : null;
    const kingCheckSq = inCheckColor ? idxToSq(this.game.findKing(inCheckColor)) : null;

    const rowOrder = this.orientation === 'w' ? [0,1,2,3,4,5,6,7] : [7,6,5,4,3,2,1,0];
    const colOrder = this.orientation === 'w' ? [0,1,2,3,4,5,6,7] : [7,6,5,4,3,2,1,0];

    for (let vr = 0; vr < 8; vr++) {
      for (let vc = 0; vc < 8; vc++) {
        const r = rowOrder[vr];
        const c = colOrder[vc];
        const sq = FILES[c] + RANKS[r];
        const isLight = (r + c) % 2 === 0;
        const piece = this.game.board[r * 8 + c];

        const sqEl = document.createElement('div');
        sqEl.className = `square ${isLight ? 'light' : 'dark'}`;
        sqEl.dataset.sq = sq;

        if (this.lastMove && (this.lastMove.fromSq === sq || this.lastMove.toSq === sq)) {
          sqEl.classList.add('last-move');
        }
        if (this.selectedSq === sq) {
          sqEl.classList.add('selected');
        }
        if (this.hintSquares.includes(sq)) {
          sqEl.classList.add('hint-sq');
        }
        if (kingCheckSq === sq) {
          sqEl.classList.add('in-check');
        }

        // Coordinate labels on edges
        if (vc === 0) {
          const rankLbl = document.createElement('span');
          rankLbl.className = 'coord-rank';
          rankLbl.textContent = RANKS[r];
          sqEl.appendChild(rankLbl);
        }
        if (vr === 7) {
          const fileLbl = document.createElement('span');
          fileLbl.className = 'coord-file';
          fileLbl.textContent = FILES[c];
          sqEl.appendChild(fileLbl);
        }

        // Legal target indicator
        const isTarget = this.legalTargets.some(m => m.toSq === sq);
        if (isTarget) {
          const dot = document.createElement('div');
          dot.className = piece ? 'legal-ring' : 'legal-dot';
          sqEl.appendChild(dot);
        }

        // Piece SVG
        if (piece) {
          const pEl = document.createElement('div');
          pEl.className = 'piece';
          pEl.innerHTML = getPieceSvg(piece.color, piece.type);
          if (this.interactive && piece.color === this.game.turn && (!this.allowedColor || this.allowedColor === piece.color)) {
            pEl.draggable = true;
            pEl.addEventListener('dragstart', (e) => {
              this.selectedSq = sq;
              this.legalTargets = this.game.legalMoves(sq);
              e.dataTransfer.setData('text/plain', sq);
              setTimeout(() => pEl.classList.add('dragging'), 0);
            });
            pEl.addEventListener('dragend', () => {
              pEl.classList.remove('dragging');
            });

            // Smooth touch drag-and-drop for phones (iOS / Android)
            pEl.addEventListener('touchstart', (e) => {
              if (!this.interactive || e.touches.length !== 1) return;
              const startTouch = e.touches[0];
              const startX = startTouch.clientX;
              const startY = startTouch.clientY;
              let dragging = false;
              let ghost = null;

              const onTouchMove = (ev) => {
                const t = ev.touches[0];
                if (!t) return;
                if (!dragging && Math.hypot(t.clientX - startX, t.clientY - startY) > 10) {
                  dragging = true;
                  this.selectedSq = sq;
                  this.legalTargets = this.game.legalMoves(sq);
                  pEl.classList.add('dragging');
                  ghost = document.createElement('div');
                  ghost.className = 'touch-drag-ghost';
                  ghost.innerHTML = getPieceSvg(piece.color, piece.type);
                  document.body.appendChild(ghost);
                }
                if (dragging && ghost) {
                  ev.preventDefault();
                  ghost.style.left = `${t.clientX}px`;
                  ghost.style.top = `${t.clientY}px`;
                }
              };

              const onTouchEnd = (ev) => {
                window.removeEventListener('touchmove', onTouchMove);
                window.removeEventListener('touchend', onTouchEnd);
                window.removeEventListener('touchcancel', onTouchEnd);
                if (ghost) ghost.remove();
                pEl.classList.remove('dragging');
                if (dragging) {
                  const t = ev.changedTouches[0];
                  if (t) {
                    const targetEl = document.elementFromPoint(t.clientX, t.clientY)?.closest('.square');
                    const targetSq = targetEl?.dataset?.sq;
                    if (targetSq && targetSq !== sq) {
                      this._attemptMove(sq, targetSq);
                      return;
                    }
                  }
                  this.render();
                }
              };

              window.addEventListener('touchmove', onTouchMove, { passive: false });
              window.addEventListener('touchend', onTouchEnd);
              window.addEventListener('touchcancel', onTouchEnd);
            }, { passive: true });
          }
          sqEl.appendChild(pEl);
        }

        sqEl.addEventListener('click', () => this._handleSquareClick(sq));
        sqEl.addEventListener('dragover', (e) => {
          if (this.interactive) e.preventDefault();
        });
        sqEl.addEventListener('drop', (e) => {
          e.preventDefault();
          if (!this.interactive) return;
          const fromSq = e.dataTransfer.getData('text/plain') || this.selectedSq;
          if (fromSq && fromSq !== sq) {
            this._attemptMove(fromSq, sq);
          }
        });

        this.gridEl.appendChild(sqEl);
      }
    }

    this._renderArrows();
  }

  _handleSquareClick(sq) {
    if (!this.interactive || !this.game) return;

    if (this.selectedSq && this.legalTargets.some(m => m.toSq === sq)) {
      this._attemptMove(this.selectedSq, sq);
      return;
    }

    const piece = this.game.get(sq);
    if (piece && piece.color === this.game.turn && (!this.allowedColor || this.allowedColor === piece.color)) {
      if (this.selectedSq === sq) {
        this.selectedSq = null;
        this.legalTargets = [];
      } else {
        this.selectedSq = sq;
        this.legalTargets = this.game.legalMoves(sq);
      }
      this.render();
    } else {
      this.selectedSq = null;
      this.legalTargets = [];
      this.render();
    }
  }

  _attemptMove(fromSq, toSq) {
    const matching = this.game.legalMoves(fromSq).filter(m => m.toSq === toSq);
    if (matching.length === 0) {
      this.selectedSq = null;
      this.legalTargets = [];
      this.render();
      return;
    }

    if (matching.some(m => m.promotion)) {
      this._showPromotionPicker(fromSq, toSq, this.game.turn);
      return;
    }

    this.selectedSq = null;
    this.legalTargets = [];
    this.onMove({ from: fromSq, to: toSq });
  }

  _showPromotionPicker(fromSq, toSq, color) {
    this.promoModal.innerHTML = '';
    this.promoModal.classList.remove('hidden');

    const card = document.createElement('div');
    card.className = 'promo-card';
    card.innerHTML = '<div class="promo-title">Выбери фигуру для превращения</div>';

    const row = document.createElement('div');
    row.className = 'promo-choices';
    for (const type of ['q', 'r', 'b', 'n']) {
      const btn = document.createElement('button');
      btn.className = 'promo-btn';
      btn.innerHTML = getPieceSvg(color, type);
      btn.addEventListener('click', () => {
        this.promoModal.classList.add('hidden');
        this.selectedSq = null;
        this.legalTargets = [];
        this.onMove({ from: fromSq, to: toSq, promotion: type });
      });
      row.appendChild(btn);
    }
    card.appendChild(row);
    this.promoModal.appendChild(card);
  }

  _sqToCenter(sq) {
    const idx = sqToIdx(sq);
    const r = Math.floor(idx / 8);
    const c = idx % 8;
    const vr = this.orientation === 'w' ? r : 7 - r;
    const vc = this.orientation === 'w' ? c : 7 - c;
    return { x: vc * 100 + 50, y: vr * 100 + 50 };
  }

  _renderArrows() {
    this.svgOverlay.innerHTML = '';
    if (!this.arrows || this.arrows.length === 0) return;

    const defs = document.createElementNS('http://www.w3.org/2000/svg', 'defs');
    const colors = {
      green: 'rgba(16, 185, 129, 0.85)',
      amber: 'rgba(245, 158, 11, 0.88)',
      red: 'rgba(239, 68, 68, 0.85)',
      blue: 'rgba(59, 130, 246, 0.85)',
    };

    for (const [key, fill] of Object.entries(colors)) {
      const marker = document.createElementNS('http://www.w3.org/2000/svg', 'marker');
      marker.setAttribute('id', `arrowhead-${key}`);
      marker.setAttribute('markerWidth', '4');
      marker.setAttribute('markerHeight', '4');
      marker.setAttribute('refX', '2.5');
      marker.setAttribute('refY', '2');
      marker.setAttribute('orient', 'auto');
      const poly = document.createElementNS('http://www.w3.org/2000/svg', 'polygon');
      poly.setAttribute('points', '0 0, 4 2, 0 4');
      poly.setAttribute('fill', fill);
      marker.appendChild(poly);
      defs.appendChild(marker);
    }
    this.svgOverlay.appendChild(defs);

    for (const arr of this.arrows) {
      if (!arr.fromSq || !arr.toSq) continue;
      const p1 = this._sqToCenter(arr.fromSq);
      const p2 = this._sqToCenter(arr.toSq);
      const dx = p2.x - p1.x;
      const dy = p2.y - p1.y;
      const len = Math.hypot(dx, dy) || 1;
      const shorten = 22;
      const x2 = p2.x - (dx / len) * shorten;
      const y2 = p2.y - (dy / len) * shorten;

      const colorKey = arr.color || 'green';
      const line = document.createElementNS('http://www.w3.org/2000/svg', 'line');
      line.setAttribute('x1', p1.x);
      line.setAttribute('y1', p1.y);
      line.setAttribute('x2', x2);
      line.setAttribute('y2', y2);
      line.setAttribute('stroke', colors[colorKey] || colors.green);
      line.setAttribute('stroke-width', '15');
      line.setAttribute('stroke-linecap', 'round');
      line.setAttribute('marker-end', `url(#arrowhead-${colorKey})`);
      this.svgOverlay.appendChild(line);
    }
  }
}

import { ChessGame, parsePGN, START_FEN, PIECE_NAMES_RU } from './chess-engine.js?v=9';
import { analyzeGamePro } from './stockfish-analyzer.js?v=9';
import { ChessBoardUI, playChessSound } from './board-ui.js?v=9';
import { MODULES, PUZZLES as CORE_PUZZLES, ENDGAME_DRILLS, SAMPLE_GAMES } from './curriculum.js?v=9';
import { EXTRA_PUZZLES } from './puzzles-pack.js?v=9';
import { OPENINGS } from './openings.js?v=9';

const PUZZLES = [...CORE_PUZZLES, ...EXTRA_PUZZLES];
const STORAGE_KEY = 'chess_coach_800_1200_v1';

// Persistent user progress
const state = loadState();
let currentTab = 'dashboard';

// Active sub-views state
let activeLesson = null;
let lessonBoard = null;
let lessonGame = null;

let activeOpening = OPENINGS[0];
let openingBoard = null;
let openingGame = null;
let openingStepIdx = 0;
let openingFreePlay = false;
let openingLocked = false;

let puzzleIdx = 0;
let puzzleFilter = 'Все';
let puzzleBoard = null;
let puzzleGame = null;
let puzzleSolvedCurrent = false;

let activeEndgame = ENDGAME_DRILLS[0];
let endgameBoard = null;
let endgameGame = null;
let endgameLocked = false;

let analyzerBoard = null;
let analyzedData = null; // { parsed, analysis, playerColor }
let analyzerPly = 0; // 0 = start position, 1..N = after move i-1

function loadState() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      return {
        completedLessons: parsed.completedLessons || [],
        completedOpenings: parsed.completedOpenings || [],
        solvedPuzzles: parsed.solvedPuzzles || [],
        completedEndgames: parsed.completedEndgames || [],
        dailyChecks: parsed.dailyChecks || {},
        xp: parsed.xp || 0,
        streak: parsed.streak || 0,
        chessComUser: parsed.chessComUser || '',
      };
    }
  } catch (_) {}
  return {
    completedLessons: [],
    completedOpenings: [],
    solvedPuzzles: [],
    completedEndgames: [],
    dailyChecks: {},
    xp: 0,
    streak: 0,
    chessComUser: '',
  };
}

function saveState() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch (_) {}
  updateSidebarProgress();
}

function getAllLessons() {
  return MODULES.flatMap(m => m.lessons.map(l => ({ ...l, moduleTitle: m.title, moduleNumber: m.number })));
}

function updateSidebarProgress() {
  const totalItems = getAllLessons().length + OPENINGS.length + PUZZLES.length + ENDGAME_DRILLS.length;
  const doneItems = state.completedLessons.length + state.completedOpenings.length + state.solvedPuzzles.length + state.completedEndgames.length;
  const pct = totalItems ? Math.round((doneItems / totalItems) * 100) : 0;

  const pctEl = document.getElementById('sidebar-pct');
  const fillEl = document.getElementById('sidebar-fill');
  const xpEl = document.getElementById('sidebar-xp');
  const mobPct = document.getElementById('mobile-pct');
  const mobXp = document.getElementById('mobile-xp');
  if (pctEl) pctEl.textContent = `${pct}%`;
  if (fillEl) fillEl.style.width = `${pct}%`;
  if (xpEl) xpEl.textContent = `${state.xp} XP · Цель: 1200 Эло`;
  if (mobPct) mobPct.textContent = `${pct}%`;
  if (mobXp) mobXp.textContent = `${state.xp} XP · 800 → 1200 Эло`;
}

// Navigation
const LEARN_TABS = new Set(['course', 'openings', 'endgames', 'rules']);

function switchTab(tab) {
  currentTab = tab;
  document.querySelectorAll('.nav-btn').forEach(btn => {
    btn.classList.toggle('active', btn.dataset.tab === tab);
  });

  // Sync mobile bottom nav
  const activeGroup = LEARN_TABS.has(tab) ? 'learn' : tab;
  document.querySelectorAll('.bottom-nav-btn').forEach(btn => {
    btn.classList.toggle('active', btn.dataset.group === activeGroup);
  });

  // Show/hide mobile Learn subnav
  const learnSub = document.getElementById('learn-subnav');
  if (learnSub) {
    learnSub.classList.toggle('hidden', !LEARN_TABS.has(tab));
    learnSub.querySelectorAll('.subnav-pill').forEach(pill => {
      pill.classList.toggle('active', pill.dataset.tab === tab);
    });
  }

  document.querySelectorAll('.tab-section').forEach(sec => {
    sec.classList.toggle('hidden', sec.id !== `tab-${tab}`);
  });

  if (tab === 'dashboard') renderDashboard();
  else if (tab === 'play') renderPlay();
  else if (tab === 'course') renderCourse();
  else if (tab === 'openings') renderOpenings();
  else if (tab === 'puzzles') renderPuzzles();
  else if (tab === 'endgames') renderEndgames();
  else if (tab === 'analyzer') renderAnalyzer();
  else if (tab === 'rules') renderRules();

  if (window.innerWidth <= 960) {
    window.scrollTo({ top: 0, behavior: 'instant' });
  }
}

// ==================== 1. DASHBOARD ====================
function renderDashboard() {
  const el = document.getElementById('tab-dashboard');
  const allLessons = getAllLessons();
  const nextLesson = allLessons.find(l => !state.completedLessons.includes(l.id)) || allLessons[0];
  const todayKey = new Date().toISOString().slice(0, 10);
  const checks = state.dailyChecks[todayKey] || {};

  const dailyTasks = [
    { id: 'rapid', text: 'Сыграть 2–3 партии в Рапид (10+0 или 15+10) на Chess.com вместо пули' },
    { id: 'shvn', text: 'Перед каждым ходом проверять ШВН: Шахи, Взятия, Нападения' },
    { id: 'tactics', text: 'Решить минимум 5 задач в «Тренажёре тактики»' },
    { id: 'review', text: 'Разобрать 1 свою проигранную партию во вкладке «Разбор партий»' },
  ];

  el.innerHTML = `
    <div class="page-header">
      <h1>Добро пожаловать в Шахматный Тренер (800 → 1200 Эло)</h1>
      <p>Персональная программа роста на Chess.com: избавляемся от зевков, тренируем тактику, базовые эндшпили и разбираем твои партии.</p>
    </div>

    <div class="stats-grid">
      <div class="stat-card">
        <div class="stat-label">Уроки курса</div>
        <div class="stat-value">${state.completedLessons.length} / ${allLessons.length}</div>
        <div class="stat-sub">5 модулей программы</div>
      </div>
      <div class="stat-card">
        <div class="stat-label">Дебюты изучены</div>
        <div class="stat-value">${state.completedOpenings.length} / ${OPENINGS.length}</div>
        <div class="stat-sub">Итальянская и Каро-Канн</div>
      </div>
      <div class="stat-card">
        <div class="stat-label">Решено задач</div>
        <div class="stat-value">${state.solvedPuzzles.length} / ${PUZZLES.length}</div>
        <div class="stat-sub">Серия: ${state.streak} 🔥</div>
      </div>
      <div class="stat-card">
        <div class="stat-label">Эндшпили пройдены</div>
        <div class="stat-value">${state.completedEndgames.length} / ${ENDGAME_DRILLS.length}</div>
        <div class="stat-sub">Маты и проведение пешек</div>
      </div>
      <div class="stat-card">
        <div class="stat-label">Опыт (XP)</div>
        <div class="stat-value">${state.xp} XP</div>
        <div class="stat-sub">Уровень: ${state.xp < 150 ? 'Новичок 800+' : state.xp < 350 ? 'Уверенный 950+' : 'Претендент 1100+'}</div>
      </div>
    </div>

    <div class="two-col" style="grid-template-columns: 1.15fr 1fr;">
      <div class="card">
        <h2>🎯 Следующий шаг по курсу</h2>
        <p style="color: var(--text-secondary); font-size: 14px; margin-bottom: 14px;">
          Модуль ${nextLesson.moduleNumber}: <b>${nextLesson.moduleTitle}</b>
        </p>
        <div style="background: rgba(15,23,42,0.55); border: 1px solid var(--border); border-radius: 10px; padding: 14px; margin-bottom: 16px;">
          <div style="font-weight: 600; margin-bottom: 6px;">${nextLesson.title}</div>
          <div style="font-size: 13px; color: var(--text-secondary);">${nextLesson.summary}</div>
        </div>
        <div class="btn-row">
          <button class="btn btn-primary" id="btn-start-next-lesson">Открыть урок →</button>
          <button class="btn btn-secondary" id="btn-go-puzzles">Решать тактику</button>
          <button class="btn btn-outline" id="btn-go-analyzer">Разобрать партию с Chess.com</button>
        </div>
      </div>

      <div class="card">
        <h2>✅ Ежедневный чек-лист для роста Эло</h2>
        <p style="color: var(--text-secondary); font-size: 13px; margin-bottom: 8px;">Отмечай привычки, которые реально поднимают рейтинг с 800 до 1200:</p>
        <div class="checklist">
          ${dailyTasks.map(t => `
            <label class="check-row">
              <input type="checkbox" data-check="${t.id}" ${checks[t.id] ? 'checked' : ''} />
              <span style="font-size: 13px;">${t.text}</span>
            </label>
          `).join('')}
        </div>
      </div>
    </div>
  `;

  el.querySelector('#btn-start-next-lesson').addEventListener('click', () => {
    activeLesson = nextLesson;
    switchTab('course');
  });
  el.querySelector('#btn-go-puzzles').addEventListener('click', () => switchTab('puzzles'));
  el.querySelector('#btn-go-analyzer').addEventListener('click', () => switchTab('analyzer'));

  el.querySelectorAll('input[data-check]').forEach(cb => {
    cb.addEventListener('change', () => {
      if (!state.dailyChecks[todayKey]) state.dailyChecks[todayKey] = {};
      state.dailyChecks[todayKey][cb.dataset.check] = cb.checked;
      saveState();
    });
  });
}

// ==================== 2. COURSE ====================
function renderCourse() {
  const el = document.getElementById('tab-course');
  if (activeLesson) {
    renderLessonView(el, activeLesson);
    return;
  }

  el.innerHTML = `
    <div class="page-header">
      <h1>📚 Программа курса: 800 → 1200 Эло</h1>
      <p>Проходи модули по порядку. В каждом уроке — краткая теория без воды и интерактивная позиция на доске.</p>
    </div>
    <div id="modules-container"></div>
  `;

  const container = el.querySelector('#modules-container');
  for (const mod of MODULES) {
    const doneInMod = mod.lessons.filter(l => state.completedLessons.includes(l.id)).length;
    const modEl = document.createElement('div');
    modEl.className = 'module-card';
    modEl.innerHTML = `
      <div class="module-header">
        <div>
          <span class="badge badge-green" style="margin-bottom: 6px;">Модуль ${mod.number} · ${mod.badge}</span>
          <h2 style="margin: 2px 0 4px;">${mod.title}</h2>
          <p style="font-size: 13px; color: var(--text-secondary);">${mod.subtitle}</p>
        </div>
        <div class="badge ${doneInMod === mod.lessons.length ? 'badge-green' : 'badge-blue'}">
          ${doneInMod} / ${mod.lessons.length} пройдено
        </div>
      </div>
      <div class="lessons-list"></div>
    `;

    const listEl = modEl.querySelector('.lessons-list');
    for (const lesson of mod.lessons) {
      const isDone = state.completedLessons.includes(lesson.id);
      const item = document.createElement('div');
      item.className = `lesson-item ${isDone ? 'done' : ''}`;
      item.innerHTML = `
        <div>
          <div style="font-weight: 600; font-size: 14px;">${isDone ? '✅ ' : '▶ '}${lesson.title}</div>
          <div style="font-size: 12px; color: var(--text-secondary); margin-top: 2px;">${lesson.summary}</div>
        </div>
        <span class="badge ${isDone ? 'badge-green' : 'badge-amber'}">+${lesson.xp} XP</span>
      `;
      item.addEventListener('click', () => {
        activeLesson = { ...lesson, moduleTitle: mod.title, moduleNumber: mod.number };
        renderCourse();
      });
      listEl.appendChild(item);
    }
    container.appendChild(modEl);
  }
}

function renderLessonView(el, lesson) {
  const allLessons = getAllLessons();
  const idx = allLessons.findIndex(l => l.id === lesson.id);
  const nextLesson = idx >= 0 && idx < allLessons.length - 1 ? allLessons[idx + 1] : null;
  const isAlreadyDone = state.completedLessons.includes(lesson.id);

  el.innerHTML = `
    <div class="page-header" style="display:flex; justify-content:space-between; align-items:flex-start; flex-wrap:wrap; gap:12px;">
      <div>
        <button class="btn btn-outline btn-sm" id="btn-back-course" style="margin-bottom: 10px;">← Все модули</button>
        <h1>${lesson.title}</h1>
        <p>Модуль ${lesson.moduleNumber}: ${lesson.moduleTitle} · <span class="badge badge-amber">+${lesson.xp} XP</span> ${isAlreadyDone ? '<span class="badge badge-green">Пройдено ✓</span>' : ''}</p>
      </div>
    </div>

    <div class="two-col">
      <div class="board-panel">
        <div id="lesson-board"></div>
        <div class="btn-row">
          <button class="btn btn-secondary btn-sm" id="btn-lesson-reset">↺ Сбросить позицию</button>
          <button class="btn btn-outline btn-sm" id="btn-lesson-hint">💡 Подсказка</button>
          <button class="btn btn-outline btn-sm" id="btn-lesson-flip">⇅ Перевернуть</button>
        </div>
      </div>

      <div class="card">
        <h2>Теория тренера</h2>
        <div class="theory-list">
          ${lesson.theory.map(p => `<div class="theory-item">${p}</div>`).join('')}
        </div>

        <h3 style="margin-top: 14px;">🎯 Практическое задание</h3>
        <p style="font-size: 14px; color: var(--text-secondary);">${lesson.task}</p>

        <div id="lesson-feedback" class="feedback feedback-info">
          Сделай ход на доске (кликни по фигуре или перетащи её).
        </div>

        <div class="btn-row" style="margin-top: 16px;">
          ${nextLesson ? `<button class="btn btn-primary hidden" id="btn-lesson-next">Следующий урок: ${nextLesson.title} →</button>` : ''}
        </div>
      </div>
    </div>
  `;

  lessonGame = new ChessGame(lesson.fen);
  const fbEl = el.querySelector('#lesson-feedback');
  const nextBtn = el.querySelector('#btn-lesson-next');

  lessonBoard = new ChessBoardUI(el.querySelector('#lesson-board'), {
    game: lessonGame,
    orientation: lesson.orientation || 'w',
    allowedColor: lessonGame.turn,
    onMove: (moveSpec) => {
      const uci = moveSpec.from + moveSpec.to + (moveSpec.promotion || '');
      const ok = lesson.solution.includes(uci);
      const res = lessonGame.move(moveSpec);
      if (!res) return;

      if (ok) {
        lessonBoard.setGame(lessonGame, {
          interactive: false,
          lastMove: { fromSq: res.fromSq, toSq: res.toSq },
          arrows: [{ fromSq: res.fromSq, toSq: res.toSq, color: 'green' }],
        });
        fbEl.className = 'feedback feedback-success';
        fbEl.innerHTML = `<strong>Верно! (${res.san})</strong> ${lesson.successText}`;
        if (nextBtn) nextBtn.classList.remove('hidden');

        if (!state.completedLessons.includes(lesson.id)) {
          state.completedLessons.push(lesson.id);
          state.xp += lesson.xp;
          saveState();
        }
      } else {
        lessonBoard.setGame(lessonGame, { lastMove: { fromSq: res.fromSq, toSq: res.toSq } });
        fbEl.className = 'feedback feedback-error';
        fbEl.innerHTML = `<strong>Не совсем (${res.san}).</strong> Попробуй ещё раз — проверь ШВН (Шахи, Взятия, Нападения) или нажми «Подсказка».`;
        setTimeout(() => {
          lessonGame.undo();
          lessonBoard.setGame(lessonGame, { lastMove: null });
        }, 700);
      }
    },
  });

  el.querySelector('#btn-back-course').addEventListener('click', () => {
    activeLesson = null;
    renderCourse();
  });
  el.querySelector('#btn-lesson-reset').addEventListener('click', () => {
    lessonGame.load(lesson.fen);
    lessonBoard.setGame(lessonGame, { interactive: true, allowedColor: lessonGame.turn, lastMove: null, arrows: [], hintSquares: [] });
    fbEl.className = 'feedback feedback-info';
    fbEl.textContent = 'Позиция сброшена. Сделай лучший ход на доске!';
  });
  el.querySelector('#btn-lesson-hint').addEventListener('click', () => {
    const sol = lesson.solution[0];
    const fromSq = sol.slice(0, 2);
    lessonBoard.setHintSquares([fromSq]);
    fbEl.className = 'feedback feedback-warn';
    fbEl.innerHTML = `<strong>Подсказка:</strong> ${lesson.hint}`;
  });
  el.querySelector('#btn-lesson-flip').addEventListener('click', () => lessonBoard.flip());
  if (nextBtn) {
    nextBtn.addEventListener('click', () => {
      activeLesson = nextLesson;
      renderCourse();
    });
  }
}

// ==================== 2b. OPENINGS TRAINER (VS BOT) ====================
function renderOpenings() {
  const el = document.getElementById('tab-openings');
  openingStepIdx = 0;
  openingFreePlay = false;
  openingLocked = false;

  const op = activeOpening;

  el.innerHTML = `
    <div class="page-header">
      <h1>📖 Тренажёр 2 дебютов (против бота)</h1>
      <p>Отработай первые 6 ходов двух лучших дебютов для 800 → 1200 Эло (Итальянская за Белых и Каро-Канн за Чёрных), а затем доиграй миттельшпиль против бота!</p>
    </div>

    <div class="btn-row" style="margin-bottom: 18px;">
      ${OPENINGS.map(o => `
        <button class="btn btn-sm ${o.id === op.id ? 'btn-primary' : 'btn-outline'}" data-op="${o.id}">
          ${state.completedOpenings.includes(o.id) ? '✅ ' : ''}${o.side === 'w' ? '⬜' : '⬛'} ${o.name}
        </button>
      `).join('')}
    </div>

    <div class="two-col">
      <div class="board-panel">
        <div id="opening-board"></div>
        <div class="btn-row">
          <button class="btn btn-secondary btn-sm" id="btn-op-reset">↺ Начать вариант заново</button>
          <button class="btn btn-outline btn-sm" id="btn-op-hint">💡 Показать ход стрелкой</button>
          <button class="btn btn-outline btn-sm" id="btn-op-flip">⇅ Перевернуть</button>
        </div>
      </div>

      <div class="card">
        <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:8px;">
          <span class="badge ${op.side === 'w' ? 'badge-green' : 'badge-blue'}">${op.badge}</span>
          <span class="badge badge-amber" id="op-step-badge">Шаг 1 / ${op.steps.length}</span>
        </div>
        <h2>${op.name}</h2>
        <p style="font-size: 13px; color: var(--text-secondary); margin-bottom: 12px;">${op.description}</p>

        <div id="op-feedback" class="feedback feedback-info"></div>

        <h3 style="margin-top: 16px;">Ходы варианта</h3>
        <div class="move-list" id="op-moves"></div>
      </div>
    </div>
  `;

  el.querySelectorAll('button[data-op]').forEach(btn => {
    btn.addEventListener('click', () => {
      activeOpening = OPENINGS.find(o => o.id === btn.dataset.op) || OPENINGS[0];
      renderOpenings();
    });
  });

  openingGame = new ChessGame(START_FEN);
  const fbEl = el.querySelector('#op-feedback');
  const badgeEl = el.querySelector('#op-step-badge');
  const movesEl = el.querySelector('#op-moves');

  const syncOpeningMoves = () => {
    movesEl.innerHTML = openingGame.history.map((h, i) => {
      const num = i % 2 === 0 ? `${Math.floor(i / 2) + 1}. ` : '';
      return `<span class="move-chip">${num}${h.san}</span>`;
    }).join('');
  };

  const playBotOpeningMove = (uci, nextPrompt) => {
    openingLocked = true;
    setTimeout(() => {
      const bRes = openingGame.move(uci);
      if (bRes) {
        openingBoard.setGame(openingGame, { lastMove: { fromSq: bRes.fromSq, toSq: bRes.toSq }, arrows: [] });
        syncOpeningMoves();
      }
      openingLocked = false;
      if (nextPrompt) {
        fbEl.className = 'feedback feedback-info';
        fbEl.innerHTML = nextPrompt;
      }
    }, 380);
  };

  openingBoard = new ChessBoardUI(el.querySelector('#opening-board'), {
    game: openingGame,
    orientation: op.side,
    allowedColor: op.side,
    onMove: (moveSpec) => {
      if (openingLocked) return;

      // Free play mode after completing opening steps
      if (openingFreePlay) {
        const res = openingGame.move(moveSpec);
        if (!res) return;
        openingBoard.setGame(openingGame, { lastMove: { fromSq: res.fromSq, toSq: res.toSq }, arrows: [] });
        syncOpeningMoves();

        if (openingGame.isCheckmate()) {
          fbEl.className = 'feedback feedback-success';
          fbEl.innerHTML = '<strong>🏆 МАТ! Отличная партия!</strong>';
          return;
        }
        if (openingGame.isGameOver()) {
          fbEl.className = 'feedback feedback-warn';
          fbEl.innerHTML = '<strong>Партия завершена (ничья).</strong>';
          return;
        }

        openingLocked = true;
        fbEl.className = 'feedback feedback-info';
        fbEl.textContent = 'Свободная игра: бот отвечает...';
        setTimeout(() => {
          const best = openingGame.findBestMove(2);
          if (best.move) {
            const bRes = openingGame.move(best.move.uci);
            openingBoard.setGame(openingGame, { lastMove: { fromSq: bRes.fromSq, toSq: bRes.toSq } });
            syncOpeningMoves();
          }
          openingLocked = false;
          if (openingGame.isCheckmate()) {
            fbEl.className = 'feedback feedback-error';
            fbEl.innerHTML = '<strong>Бот поставил мат.</strong> Нажми «Начать вариант заново» и попробуй снова!';
          } else {
            fbEl.className = 'feedback feedback-info';
            fbEl.textContent = `Свободная игра: твой ход (#${openingGame.fullmove}). Проверяй ШВН!`;
          }
        }, 320);
        return;
      }

      // Guided opening drill mode
      const step = op.steps[openingStepIdx];
      const uci = moveSpec.from + moveSpec.to + (moveSpec.promotion || '');
      const res = openingGame.move(moveSpec);
      if (!res) return;

      if (uci === step.playerMove) {
        openingBoard.setGame(openingGame, {
          lastMove: { fromSq: res.fromSq, toSq: res.toSq },
          arrows: [{ fromSq: res.fromSq, toSq: res.toSq, color: 'green' }],
        });
        syncOpeningMoves();
        openingStepIdx++;

        if (openingStepIdx >= op.steps.length) {
          openingFreePlay = true;
          badgeEl.textContent = 'Вариант пройден! ✓';
          badgeEl.className = 'badge badge-green';
          fbEl.className = 'feedback feedback-success';
          fbEl.innerHTML = `<strong>🎉 Дебют освоен!</strong> ${step.explain}<br><br><em>Теперь можешь продолжить играть эту позицию против бота или выбрать следующий дебют сверху!</em>`;

          if (!state.completedOpenings.includes(op.id)) {
            state.completedOpenings.push(op.id);
            state.xp += 35;
            saveState();
          }

          // Let bot make first free-play move immediately
          openingLocked = true;
          setTimeout(() => {
            const best = openingGame.findBestMove(2);
            if (best.move) {
              const bRes = openingGame.move(best.move.uci);
              openingBoard.setGame(openingGame, { lastMove: { fromSq: bRes.fromSq, toSq: bRes.toSq } });
              syncOpeningMoves();
            }
            openingLocked = false;
          }, 600);
        } else {
          badgeEl.textContent = `Шаг ${openingStepIdx + 1} / ${op.steps.length}`;
          fbEl.className = 'feedback feedback-success';
          fbEl.innerHTML = `<strong>Верно (${res.san})!</strong> ${step.explain}`;

          const nextStep = op.steps[openingStepIdx];
          if (step.botReply) {
            playBotOpeningMove(
              step.botReply,
              `<strong>Отлично!</strong> ${step.explain}<br><br>👉 ${nextStep.prompt}`
            );
          }
        }
      } else {
        openingBoard.setGame(openingGame, { lastMove: { fromSq: res.fromSq, toSq: res.toSq } });
        fbEl.className = 'feedback feedback-error';
        fbEl.innerHTML = `<strong>Другой ход (${res.san}).</strong> По плану этого дебюта здесь лучше другой ход. ${step.prompt}`;
        setTimeout(() => {
          openingGame.undo();
          openingBoard.setGame(openingGame, { lastMove: null });
        }, 650);
      }
    },
  });

  // If playing Black, bot plays 1. e4 first
  if (op.startBotMove) {
    fbEl.innerHTML = 'Бот делает первый ход...';
    playBotOpeningMove(op.startBotMove, `👉 ${op.steps[0].prompt}`);
  } else {
    fbEl.innerHTML = `👉 ${op.steps[0].prompt}`;
  }

  el.querySelector('#btn-op-reset').addEventListener('click', () => renderOpenings());
  el.querySelector('#btn-op-flip').addEventListener('click', () => openingBoard.flip());
  el.querySelector('#btn-op-hint').addEventListener('click', () => {
    if (openingLocked) return;
    if (openingFreePlay) {
      const best = openingGame.findBestMove(2);
      if (best.move) {
        const san = openingGame.moveToSan(best.move);
        openingBoard.setArrows([{ fromSq: best.move.fromSq, toSq: best.move.toSq, color: 'blue' }]);
        fbEl.className = 'feedback feedback-warn';
        fbEl.innerHTML = `<strong>Подсказка тренера:</strong> Попробуй ход <b>${san}</b>.`;
      }
      return;
    }
    const step = op.steps[openingStepIdx];
    if (step) {
      openingBoard.setArrows([{ fromSq: step.playerMove.slice(0, 2), toSq: step.playerMove.slice(2, 4), color: 'amber' }]);
      fbEl.className = 'feedback feedback-warn';
      fbEl.innerHTML = `<strong>Подсказка:</strong> ${step.prompt}`;
    }
  });
}

// ==================== 3. TACTICS PUZZLES ====================
function getFilteredPuzzles() {
  if (puzzleFilter === 'Все') return PUZZLES;
  return PUZZLES.filter(p => p.category === puzzleFilter);
}

function renderPuzzles() {
  const el = document.getElementById('tab-puzzles');
  const categories = ['Все', ...new Set(PUZZLES.map(p => p.category))];
  const list = getFilteredPuzzles();
  if (puzzleIdx >= list.length) puzzleIdx = 0;
  const p = list[puzzleIdx];
  puzzleSolvedCurrent = false;

  el.innerHTML = `
    <div class="page-header">
      <h1>⚡ Тренажёр тактики (800 → 1200)</h1>
      <p>Ежедневные задачи на вилки, связки, маты в 1 ход и поиск висячих фигур.</p>
    </div>

    <div class="btn-row" style="margin-bottom: 18px;">
      ${categories.map(cat => `
        <button class="btn btn-sm ${cat === puzzleFilter ? 'btn-primary' : 'btn-outline'}" data-cat="${cat}">${cat}</button>
      `).join('')}
    </div>

    <div class="two-col">
      <div class="board-panel">
        <div id="puzzle-board"></div>
        <div class="btn-row">
          <button class="btn btn-outline btn-sm" id="btn-puz-prev">← Предыдущая</button>
          <button class="btn btn-outline btn-sm" id="btn-puz-hint">💡 Подсказка</button>
          <button class="btn btn-outline btn-sm" id="btn-puz-show">👁 Показать ответ</button>
          <button class="btn btn-primary btn-sm" id="btn-puz-next">Следующая →</button>
        </div>
      </div>

      <div class="card">
        <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:10px;">
          <span class="badge badge-blue">${p.category}</span>
          <span class="badge badge-amber">Уровень ~${p.rating} Эло</span>
        </div>
        <h2>Задача #${puzzleIdx + 1} из ${list.length}: ${p.title}</h2>
        <p style="font-size: 14px; color: var(--text-secondary); margin-bottom: 12px;">
          Ход: <b>${p.fen.split(' ')[1] === 'w' ? 'Белых ⬜' : 'Чёрных ⬛'}</b>
          ${state.solvedPuzzles.includes(p.id) ? ' · <span style="color: var(--accent);">Уже решена ✓</span>' : ''}
        </p>

        <div id="puzzle-feedback" class="feedback feedback-info">
          Примени чек-лист ШВН (Шахи, Взятия, Нападения) и найди лучший ход!
        </div>

        <div style="margin-top: 20px; padding-top: 14px; border-top: 1px solid var(--border); display:flex; justify-content:space-between; font-size:13px; color: var(--text-secondary);">
          <span>Решено всего: <b id="puz-solved-count">${state.solvedPuzzles.length} / ${PUZZLES.length}</b></span>
          <span>Текущая серия: <b id="puz-streak-count">${state.streak} 🔥</b></span>
        </div>
      </div>
    </div>
  `;

  el.querySelectorAll('button[data-cat]').forEach(btn => {
    btn.addEventListener('click', () => {
      puzzleFilter = btn.dataset.cat;
      puzzleIdx = 0;
      renderPuzzles();
    });
  });

  puzzleGame = new ChessGame(p.fen);
  const fbEl = el.querySelector('#puzzle-feedback');

  puzzleBoard = new ChessBoardUI(el.querySelector('#puzzle-board'), {
    game: puzzleGame,
    orientation: puzzleGame.turn,
    allowedColor: puzzleGame.turn,
    onMove: (moveSpec) => {
      if (puzzleSolvedCurrent) return;
      const uci = moveSpec.from + moveSpec.to + (moveSpec.promotion || '');
      const ok = p.solution.includes(uci);
      const res = puzzleGame.move(moveSpec);
      if (!res) return;

      if (ok) {
        puzzleSolvedCurrent = true;
        puzzleBoard.setGame(puzzleGame, {
          interactive: false,
          lastMove: { fromSq: res.fromSq, toSq: res.toSq },
          arrows: [{ fromSq: res.fromSq, toSq: res.toSq, color: 'green' }],
        });
        fbEl.className = 'feedback feedback-success';
        fbEl.innerHTML = `<strong>Решено! (${res.san})</strong> ${p.explanation}`;

        state.streak++;
        if (!state.solvedPuzzles.includes(p.id)) {
          state.solvedPuzzles.push(p.id);
          state.xp += 15;
        }
        saveState();
        const scEl = el.querySelector('#puz-solved-count');
        const stEl = el.querySelector('#puz-streak-count');
        if (scEl) scEl.textContent = `${state.solvedPuzzles.length} / ${PUZZLES.length}`;
        if (stEl) stEl.textContent = `${state.streak} 🔥`;
      } else {
        state.streak = 0;
        saveState();
        const stEl = el.querySelector('#puz-streak-count');
        if (stEl) stEl.textContent = `${state.streak} 🔥`;
        puzzleBoard.setGame(puzzleGame, { lastMove: { fromSq: res.fromSq, toSq: res.toSq } });
        fbEl.className = 'feedback feedback-error';
        fbEl.innerHTML = `<strong>Не тот ход (${res.san}).</strong> Подумай ещё раз — ищи форсирующий ход (шах, взятие или двойной удар)!`;
        setTimeout(() => {
          puzzleGame.undo();
          puzzleBoard.setGame(puzzleGame, { lastMove: null });
        }, 650);
      }
    },
  });

  el.querySelector('#btn-puz-prev').addEventListener('click', () => {
    puzzleIdx = (puzzleIdx - 1 + list.length) % list.length;
    renderPuzzles();
  });
  el.querySelector('#btn-puz-next').addEventListener('click', () => {
    puzzleIdx = (puzzleIdx + 1) % list.length;
    renderPuzzles();
  });
  el.querySelector('#btn-puz-hint').addEventListener('click', () => {
    const fromSq = p.solution[0].slice(0, 2);
    puzzleBoard.setHintSquares([fromSq]);
    fbEl.className = 'feedback feedback-warn';
    fbEl.innerHTML = `<strong>Подсказка:</strong> ${p.hint}`;
  });
  el.querySelector('#btn-puz-show').addEventListener('click', () => {
    const sol = p.solution[0];
    puzzleBoard.setArrows([{ fromSq: sol.slice(0, 2), toSq: sol.slice(2, 4), color: 'amber' }]);
    fbEl.className = 'feedback feedback-warn';
    fbEl.innerHTML = `<strong>Решение показано стрелкой:</strong> ${p.explanation}`;
  });
}

// ==================== 4. ENDGAME DRILLS (VS BOT) ====================
function renderEndgames() {
  const el = document.getElementById('tab-endgames');
  endgameLocked = false;

  el.innerHTML = `
    <div class="page-header">
      <h1>♟️ Практика эндшпилей против бота</h1>
      <p>Доведи выигранный эндшпиль до мата! Бот сопротивляется и пытается выскользнуть или получить пат.</p>
    </div>

    <div class="btn-row" style="margin-bottom: 18px;">
      ${ENDGAME_DRILLS.map(d => `
        <button class="btn btn-sm ${d.id === activeEndgame.id ? 'btn-primary' : 'btn-outline'}" data-eg="${d.id}">
          ${state.completedEndgames.includes(d.id) ? '✅ ' : ''}${d.title}
        </button>
      `).join('')}
    </div>

    <div class="two-col">
      <div class="board-panel">
        <div id="endgame-board"></div>
        <div class="btn-row">
          <button class="btn btn-secondary btn-sm" id="btn-eg-reset">↺ Начать заново</button>
          <button class="btn btn-outline btn-sm" id="btn-eg-undo">↶ Отменить ход</button>
          <button class="btn btn-outline btn-sm" id="btn-eg-hint">💡 Подсказать лучший ход</button>
        </div>
      </div>

      <div class="card">
        <span class="badge badge-amber" style="margin-bottom: 8px;">${activeEndgame.difficulty}</span>
        <h2>${activeEndgame.title}</h2>
        <p style="font-size: 14px; color: var(--text-secondary); margin-bottom: 12px;">${activeEndgame.goal}</p>

        <div id="eg-status" class="feedback feedback-info">
          Твой ход (Белые). Доведи позицию до мата!
        </div>

        <h3 style="margin-top: 18px;">Советы тренера</h3>
        <div class="theory-list">
          ${activeEndgame.tips.map(t => `<div class="theory-item">${t}</div>`).join('')}
        </div>
      </div>
    </div>
  `;

  el.querySelectorAll('button[data-eg]').forEach(btn => {
    btn.addEventListener('click', () => {
      activeEndgame = ENDGAME_DRILLS.find(d => d.id === btn.dataset.eg) || ENDGAME_DRILLS[0];
      renderEndgames();
    });
  });

  endgameGame = new ChessGame(activeEndgame.fen);
  const statusEl = el.querySelector('#eg-status');

  const checkEndgameStatus = () => {
    if (endgameGame.isCheckmate()) {
      const whiteWon = endgameGame.turn === 'b';
      if (whiteWon) {
        statusEl.className = 'feedback feedback-success';
        statusEl.innerHTML = '<strong>🏆 МАТ! Отличная техника эндшпиля!</strong> Ты уверенно довёл позицию до победы.';
        if (!state.completedEndgames.includes(activeEndgame.id)) {
          state.completedEndgames.push(activeEndgame.id);
          state.xp += 40;
          saveState();
        }
      } else {
        statusEl.className = 'feedback feedback-error';
        statusEl.innerHTML = '<strong>Бот поставил мат.</strong> Нажми «Начать заново» и попробуй снова!';
      }
      return true;
    }
    if (endgameGame.isStalemate()) {
      statusEl.className = 'feedback feedback-warn';
      statusEl.innerHTML = '<strong>⚠️ ПАТ (Ничья)!</strong> У чёрного короля нет ходов, но ему не шах. Попробуй снова и оставляй королю поле, пока не готов поставить мат!';
      return true;
    }
    if (endgameGame.isInsufficientMaterial()) {
      statusEl.className = 'feedback feedback-warn';
      statusEl.innerHTML = '<strong>Ничья — недостаточно материала.</strong> Попробуй снова и береги свои фигуры!';
      return true;
    }
    return false;
  };

  endgameBoard = new ChessBoardUI(el.querySelector('#endgame-board'), {
    game: endgameGame,
    orientation: 'w',
    allowedColor: 'w',
    onMove: (moveSpec) => {
      if (endgameLocked) return;
      const res = endgameGame.move(moveSpec);
      if (!res) return;
      endgameBoard.setGame(endgameGame, { lastMove: { fromSq: res.fromSq, toSq: res.toSq }, arrows: [] });

      if (checkEndgameStatus()) return;

      // Bot responds
      endgameLocked = true;
      statusEl.className = 'feedback feedback-info';
      statusEl.textContent = 'Бот думает...';

      setTimeout(() => {
        const best = endgameGame.findBestMove(2);
        if (best.move) {
          const bRes = endgameGame.move(best.move.uci);
          endgameBoard.setGame(endgameGame, { lastMove: { fromSq: bRes.fromSq, toSq: bRes.toSq } });
        }
        endgameLocked = false;
        if (!checkEndgameStatus()) {
          statusEl.className = 'feedback feedback-info';
          statusEl.textContent = `Твой ход (Белые). Ход #${endgameGame.fullmove}.`;
        }
      }, 280);
    },
  });

  el.querySelector('#btn-eg-reset').addEventListener('click', () => renderEndgames());
  el.querySelector('#btn-eg-undo').addEventListener('click', () => {
    if (endgameLocked) return;
    endgameGame.undo(); // bot move
    endgameGame.undo(); // player move
    endgameBoard.setGame(endgameGame, { lastMove: null, arrows: [] });
    statusEl.className = 'feedback feedback-info';
    statusEl.textContent = 'Ход отменён. Попробуй другой план!';
  });
  el.querySelector('#btn-eg-hint').addEventListener('click', () => {
    if (endgameLocked || endgameGame.isGameOver()) return;
    const best = endgameGame.findBestMove(2);
    if (best.move) {
      const san = endgameGame.moveToSan(best.move);
      endgameBoard.setArrows([{ fromSq: best.move.fromSq, toSq: best.move.toSq, color: 'blue' }]);
      statusEl.className = 'feedback feedback-warn';
      statusEl.innerHTML = `<strong>Подсказка тренера:</strong> Попробуй ход <b>${san}</b> (показан синей стрелкой).`;
    }
  });
}

// ==================== 5. CHESS.COM / PGN ANALYZER ====================
function renderAnalyzer() {
  const el = document.getElementById('tab-analyzer');

  el.innerHTML = `
    <div class="page-header">
      <h1>🔍 Разбор партий (Chess.com и PGN)</h1>
      <p>Вставь PGN любой своей партии или загрузи последние партии прямо по нику с Chess.com — тренер найдёт зевки, висячие фигуры и ошибки в дебюте.</p>
    </div>

    <div class="card" style="margin-bottom: 20px;">
      <div style="display:grid; grid-template-columns: repeat(auto-fit, minmax(260px, 1fr)); gap: 16px;">
        <div>
          <h3>1. Загрузить с Chess.com по нику</h3>
          <div style="display:flex; gap:8px; margin-top:8px;">
            <input type="text" id="chesscom-user" placeholder="Твой ник на Chess.com" value="${state.chessComUser}" />
            <button class="btn btn-primary" id="btn-fetch-chesscom">Найти</button>
          </div>
          <div id="chesscom-games-list" style="margin-top:10px; max-height:140px; overflow-y:auto;"></div>
        </div>

        <div>
          <h3>2. Или вставь PGN вручную</h3>
          <textarea id="pgn-input" rows="4" placeholder="[White &quot;You&quot;] ... 1. e4 e5 2. Nf3 Nc6 ..." style="margin-top:8px;"></textarea>
          <div class="btn-row" style="margin-top:8px; align-items:center;">
            <select id="analyzer-color" style="width:auto;">
              <option value="w">Я играл Белыми</option>
              <option value="b">Я играл Чёрными</option>
            </select>
            <select id="analyzer-depth" style="width:auto;" title="Глубина расчёта Stockfish 16">
              <option value="10">Быстро (глубина 10)</option>
              <option value="13">Глубоко · Chess.com (13)</option>
            </select>
            <button class="btn btn-primary" id="btn-run-analyze">Разобрать партию</button>
            <button class="btn btn-outline btn-sm" id="btn-sample-1">Пример 1 (800 Эло)</button>
            <button class="btn btn-outline btn-sm" id="btn-sample-2">Пример 2 (850 Эло)</button>
          </div>
        </div>
      </div>
    </div>

    <div id="sf-progress" class="sf-progress-bar hidden">
      <div style="display:flex; justify-content:space-between; font-size:13px; margin-bottom:6px;">
        <span id="sf-progress-text">Подключаем Stockfish 10...</span>
        <span id="sf-progress-pct">0%</span>
      </div>
      <div class="prog-bar" style="margin-bottom:0;">
        <div class="prog-fill" id="sf-progress-fill" style="width: 0%"></div>
      </div>
    </div>

    <div id="analyzer-workspace" class="${analyzedData ? '' : 'hidden'}">
      <div class="two-col">
        <div class="board-panel">
          <div class="eval-bar-wrap">
            <div class="eval-white" id="eval-white" style="width: 50%"></div>
            <div class="eval-label" id="eval-label">0.0</div>
          </div>
          <div id="analyzer-board"></div>
          <div class="btn-row" style="justify-content:center;">
            <button class="btn btn-secondary btn-sm" id="btn-an-first">⏮</button>
            <button class="btn btn-secondary btn-sm" id="btn-an-prev">◀ Назад</button>
            <button class="btn btn-secondary btn-sm" id="btn-an-next">Вперёд ▶</button>
            <button class="btn btn-secondary btn-sm" id="btn-an-last">⏭</button>
            <button class="btn btn-outline btn-sm" id="btn-an-flip">⇅ Перевернуть</button>
          </div>
        </div>

        <div class="card">
          <div id="analyzer-header" style="margin-bottom: 12px;"></div>
          <div id="analyzer-graph" class="eval-graph-wrap"></div>
          <div id="analyzer-comment" class="feedback feedback-info">Выбери ход в списке или кликни по графику оценки!</div>

          <h3 style="margin-top: 14px;">Ходы партии</h3>
          <div class="move-list" id="analyzer-moves"></div>

          <div id="analyzer-table-wrap"></div>

          <h3 style="margin-top: 14px;">Выводы тренера по партии</h3>
          <div class="theory-list" id="analyzer-tips"></div>
        </div>
      </div>
    </div>
  `;

  const pgnInput = el.querySelector('#pgn-input');
  const colorSelect = el.querySelector('#analyzer-color');
  const depthSelect = el.querySelector('#analyzer-depth');
  const sfProgBox = el.querySelector('#sf-progress');
  const sfProgText = el.querySelector('#sf-progress-text');
  const sfProgPct = el.querySelector('#sf-progress-pct');
  const sfProgFill = el.querySelector('#sf-progress-fill');
  let isAnalyzing = false;

  const runAnalysis = async (pgnText, playerColor) => {
    if (isAnalyzing) return;
    const parsed = parsePGN(pgnText);
    if (!parsed.moves.length) {
      alert('Не удалось прочитать ходы из PGN. Проверь формат и попробуй ещё раз.');
      return;
    }
    const chosenDepth = Number(depthSelect?.value || 10);
    isAnalyzing = true;
    sfProgBox.classList.remove('hidden');
    sfProgText.textContent = 'Загружаем Stockfish 16 NNUE...';
    sfProgPct.textContent = '0%';
    sfProgFill.style.width = '0%';

    try {
      const analysis = await analyzeGamePro(parsed, playerColor, (done, total, msg) => {
        const pct = total > 0 ? Math.round((done / total) * 100) : 100;
        sfProgText.textContent = msg;
        sfProgPct.textContent = `${pct}%`;
        sfProgFill.style.width = `${pct}%`;
      }, chosenDepth);
      analyzedData = { parsed, analysis, playerColor };
      analyzerPly = 0;
      renderAnalyzerWorkspace();
    } finally {
      isAnalyzing = false;
      sfProgBox.classList.add('hidden');
    }
  };

  el.querySelector('#btn-run-analyze').addEventListener('click', () => {
    runAnalysis(pgnInput.value, colorSelect.value);
  });

  el.querySelector('#btn-sample-1').addEventListener('click', () => {
    pgnInput.value = SAMPLE_GAMES[0].pgn;
    colorSelect.value = SAMPLE_GAMES[0].playerColor;
    runAnalysis(SAMPLE_GAMES[0].pgn, SAMPLE_GAMES[0].playerColor);
  });

  el.querySelector('#btn-sample-2').addEventListener('click', () => {
    pgnInput.value = SAMPLE_GAMES[1].pgn;
    colorSelect.value = SAMPLE_GAMES[1].playerColor;
    runAnalysis(SAMPLE_GAMES[1].pgn, SAMPLE_GAMES[1].playerColor);
  });

  el.querySelector('#btn-fetch-chesscom').addEventListener('click', async () => {
    const username = el.querySelector('#chesscom-user').value.trim().toLowerCase();
    const listEl = el.querySelector('#chesscom-games-list');
    if (!username) return;
    state.chessComUser = username;
    saveState();

    listEl.innerHTML = '<div style="font-size:12px; color:var(--text-secondary);">Загружаем архив партий с Chess.com...</div>';
    try {
      const archRes = await fetch(`https://api.chess.com/pub/player/${encodeURIComponent(username)}/games/archives`);
      if (!archRes.ok) throw new Error('Игрок не найден на Chess.com');
      const archJson = await archRes.json();
      const archives = archJson.archives || [];
      if (!archives.length) throw new Error('У игрока пока нет публичных партий');

      const latestUrl = archives[archives.length - 1];
      const gamesRes = await fetch(latestUrl);
      const gamesJson = await gamesRes.json();
      const games = (gamesJson.games || []).filter(g => g.pgn).slice(-8).reverse();

      if (!games.length) throw new Error('В последнем месяце нет партий с PGN');

      listEl.innerHTML = '';
      for (const g of games) {
        const isWhite = g.white?.username?.toLowerCase() === username;
        const opp = isWhite ? g.black?.username : g.white?.username;
        const btn = document.createElement('button');
        btn.className = 'btn btn-outline btn-sm';
        btn.style.cssText = 'width:100%; justify-content:space-between; margin-bottom:5px;';
        btn.innerHTML = `<span>${isWhite ? '⬜' : '⬛'} vs ${opp || 'Соперник'} (${g.time_class || 'chess'})</span><span>Разобрать →</span>`;
        btn.addEventListener('click', () => {
          pgnInput.value = g.pgn;
          colorSelect.value = isWhite ? 'w' : 'b';
          runAnalysis(g.pgn, isWhite ? 'w' : 'b');
        });
        listEl.appendChild(btn);
      }
    } catch (err) {
      listEl.innerHTML = `<div style="font-size:12px; color:var(--danger);">Ошибка: ${err.message}. Можно просто скопировать PGN с Chess.com и вставить справа!</div>`;
    }
  });

  if (analyzedData) {
    renderAnalyzerWorkspace();
  }
}

function renderEvalGraph(plies, activePly) {
  const wrap = document.getElementById('analyzer-graph');
  if (!wrap || !plies.length) return;

  const W = 500;
  const H = 78;
  const n = plies.length;
  const xAt = (idx) => (idx / n) * W;
  const yAt = (winPct) => H - (Math.max(4, Math.min(96, winPct)) / 100) * H;

  let pts = `0,${H / 2}`;
  plies.forEach((p, idx) => {
    pts += ` ${xAt(idx + 1).toFixed(1)},${yAt(p.winPctWhite ?? 50).toFixed(1)}`;
  });
  const areaPts = `0,${H} ${pts} ${W},${H}`;

  const dots = plies.map((p, idx) => {
    if (p.tag !== 'blunder' && p.tag !== 'miss' && p.tag !== 'mistake') return '';
    const fill = p.tag === 'blunder' ? '#ef4444' : p.tag === 'miss' ? '#f97316' : '#f59e0b';
    return `<circle cx="${xAt(idx + 1).toFixed(1)}" cy="${yAt(p.winPctWhite ?? 50).toFixed(1)}" r="3.4" fill="${fill}" />`;
  }).join('');

  const curX = xAt(activePly).toFixed(1);
  const curY = activePly === 0 ? H / 2 : yAt(plies[activePly - 1].winPctWhite ?? 50);

  wrap.innerHTML = `
    <div style="display:flex; justify-content:space-between; font-size:11px; color:var(--text-secondary); margin-bottom:4px;">
      <span>График преимущества (кликай по точкам)</span>
      <span>⬜ Белые сверху · ⬛ Чёрные снизу</span>
    </div>
    <svg class="eval-graph-svg" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" id="eval-graph-svg">
      <rect x="0" y="0" width="${W}" height="${H}" fill="#1e293b" />
      <polygon points="${areaPts}" fill="rgba(248, 250, 252, 0.85)" />
      <line x1="0" y1="${H / 2}" x2="${W}" y2="${H / 2}" stroke="rgba(148,163,184,0.45)" stroke-dasharray="4 4" stroke-width="1" />
      <polyline points="${pts}" fill="none" stroke="#10b981" stroke-width="1.8" />
      ${dots}
      <line x1="${curX}" y1="0" x2="${curX}" y2="${H}" stroke="#3b82f6" stroke-width="2" />
      <circle cx="${curX}" cy="${curY.toFixed(1)}" r="4.5" fill="#3b82f6" stroke="#fff" stroke-width="1.5" />
    </svg>
  `;

  const svg = wrap.querySelector('#eval-graph-svg');
  svg.addEventListener('click', (e) => {
    const rect = svg.getBoundingClientRect();
    const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    const targetPly = Math.round(ratio * n);
    goToAnalyzerPly(targetPly);
  });
}

function renderAnalyzerWorkspace() {
  const ws = document.getElementById('analyzer-workspace');
  if (!ws || !analyzedData) return;
  ws.classList.remove('hidden');

  const { parsed, analysis, playerColor } = analyzedData;
  const { summary, plies, accuracy, estElo, counts, engineLabel } = analysis;

  document.getElementById('analyzer-header').innerHTML = `
    <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:8px; margin-bottom:10px;">
      <div>
        <div style="font-weight:700; font-size:16px;">${parsed.headers.White || 'Белые'} vs ${parsed.headers.Black || 'Чёрные'}</div>
        <div style="font-size:12px; color:var(--text-secondary);">Результат: ${parsed.headers.Result || '*'} · Ходов: ${plies.length}</div>
      </div>
      <span class="badge badge-blue">⚡ ${engineLabel || 'Stockfish'}</span>
    </div>
    <div class="review-acc-grid">
      <div class="acc-box ${playerColor === 'w' ? 'is-player' : ''}">
        <div>
          <div style="font-size:12px; color:var(--text-secondary);">⬜ ${parsed.headers.White || 'Белые'}</div>
          <div style="font-size:11px; color:var(--text-secondary);">Уровень партии ~${estElo?.w || 800} Эло</div>
        </div>
        <div class="acc-score">${accuracy?.w ?? 0}%</div>
      </div>
      <div class="acc-box ${playerColor === 'b' ? 'is-player' : ''}">
        <div>
          <div style="font-size:12px; color:var(--text-secondary);">⬛ ${parsed.headers.Black || 'Чёрные'}</div>
          <div style="font-size:11px; color:var(--text-secondary);">Уровень партии ~${estElo?.b || 800} Эло</div>
        </div>
        <div class="acc-score">${accuracy?.b ?? 0}%</div>
      </div>
    </div>
  `;

  const rows = [
    ['📖 Книжный (Теория)', 'book', '#a78bfa'],
    ['⭐ Лучший', 'best', '#10b981'],
    ['👍 Отличный', 'excellent', '#34d399'],
    ['✅ Хороший', 'good', '#94a3b8'],
    ['❓ Неточность', 'inaccuracy', '#eab308'],
    ['❌ Ошибка', 'mistake', '#f59e0b'],
    ['⁉️ Упущенная победа', 'miss', '#f97316'],
    ['❓❓ Зевок', 'blunder', '#ef4444'],
  ];

  const tableWrap = document.getElementById('analyzer-table-wrap');
  if (tableWrap && counts) {
    tableWrap.innerHTML = `
      <h3 style="margin-top:14px;">Сводка ходов (как на Chess.com)</h3>
      <table class="review-table">
        <thead>
          <tr><th>⬜ Белые</th><th>Категория</th><th>⬛ Чёрные</th></tr>
        </thead>
        <tbody>
          ${rows.map(([lbl, key, col]) => `
            <tr>
              <td style="font-weight:700; color:${col}">${counts.w[key] || 0}</td>
              <td>${lbl}</td>
              <td style="font-weight:700; color:${col}">${counts.b[key] || 0}</td>
            </tr>
          `).join('')}
        </tbody>
      </table>
    `;
  }

  document.getElementById('analyzer-tips').innerHTML = summary.tips
    .map(t => `<div class="theory-item">${t}</div>`)
    .join('');

  const iconMap = { book: '📖', blunder: '??', miss: '⁉', mistake: '?', inaccuracy: '?!', best: '★' };
  const movesEl = document.getElementById('analyzer-moves');
  movesEl.innerHTML = '';
  plies.forEach((p, idx) => {
    const chip = document.createElement('button');
    chip.className = `move-chip tag-${p.tag}`;
    chip.dataset.ply = idx + 1;
    const suf = iconMap[p.tag] ? ` ${iconMap[p.tag]}` : '';
    chip.textContent = `${p.color === 'w' ? p.moveNum + '.' : ''} ${p.san}${suf}`;
    chip.addEventListener('click', () => goToAnalyzerPly(idx + 1));
    movesEl.appendChild(chip);
  });

  const boardContainer = document.getElementById('analyzer-board');
  analyzerBoard = new ChessBoardUI(boardContainer, {
    game: new ChessGame(parsed.startFen),
    orientation: playerColor,
    interactive: false,
  });

  document.getElementById('btn-an-first').onclick = () => goToAnalyzerPly(0);
  document.getElementById('btn-an-prev').onclick = () => goToAnalyzerPly(Math.max(0, analyzerPly - 1));
  document.getElementById('btn-an-next').onclick = () => goToAnalyzerPly(Math.min(plies.length, analyzerPly + 1));
  document.getElementById('btn-an-last').onclick = () => goToAnalyzerPly(plies.length);
  document.getElementById('btn-an-flip').onclick = () => analyzerBoard.flip();

  goToAnalyzerPly(0);
}

function goToAnalyzerPly(ply) {
  if (!analyzedData || !analyzerBoard) return;
  const { parsed, analysis } = analyzedData;
  const { plies } = analysis;
  analyzerPly = ply;

  document.querySelectorAll('#analyzer-moves .move-chip').forEach(ch => {
    ch.classList.toggle('active', Number(ch.dataset.ply) === ply);
  });

  const commentEl = document.getElementById('analyzer-comment');
  const evalWhiteEl = document.getElementById('eval-white');
  const evalLabelEl = document.getElementById('eval-label');

  renderEvalGraph(plies, ply);

  if (ply === 0) {
    analyzerBoard.setGame(new ChessGame(parsed.startFen), { lastMove: null, arrows: [] });
    commentEl.className = 'feedback feedback-info';
    commentEl.textContent = 'Начальная позиция. Нажимай «Вперёд ▶», клавиши ← → или кликай по точкам на графике оценки!';
    evalWhiteEl.style.width = '50%';
    evalLabelEl.textContent = '0.0';
    return;
  }

  const p = plies[ply - 1];
  const g = new ChessGame(p.fenAfter);
  const isError = p.tag === 'blunder' || p.tag === 'miss' || p.tag === 'mistake' || p.tag === 'inaccuracy';
  const threatArrows = [];
  if ((p.tag === 'blunder' || p.tag === 'miss' || p.tag === 'mistake') && p.refutationMove) {
    threatArrows.push({ fromSq: p.refutationMove.fromSq, toSq: p.refutationMove.toSq, color: 'red' });
  }

  analyzerBoard.setGame(g, { lastMove: { fromSq: p.fromSq, toSq: p.toSq }, arrows: threatArrows });

  const whitePct = p.winPctWhite ?? Math.round(50 + (Math.max(-1000, Math.min(1000, p.evalAfter)) / 1000) * 45);
  evalWhiteEl.style.width = `${Math.max(4, Math.min(96, whitePct))}%`;
  if (p.mateAfter !== null && p.mateAfter !== undefined) {
    evalLabelEl.textContent = p.mateAfter === 0 ? '#' : (p.mateAfter > 0 ? `+M${p.mateAfter}` : `-M${Math.abs(p.mateAfter)}`);
  } else if (Math.abs(p.evalAfter) >= 80000) {
    evalLabelEl.textContent = p.evalAfter > 0 ? '+M' : '-M';
  } else {
    const scoreTxt = (p.evalAfter / 100).toFixed(1);
    evalLabelEl.textContent = p.evalAfter > 0 ? `+${scoreTxt}` : scoreTxt;
  }

  const clsMap = {
    blunder: 'feedback-error',
    miss: 'feedback-error',
    mistake: 'feedback-warn',
    inaccuracy: 'feedback-warn',
    best: 'feedback-success',
    excellent: 'feedback-success',
    good: 'feedback-info',
  };
  const labelMap = {
    book: '📖 Книжный ход',
    blunder: '❓❓ Зевок',
    miss: '⁉️ Упущенная победа',
    mistake: '❌ Ошибка',
    inaccuracy: '❓ Неточность',
    best: '⭐ Лучший ход',
    excellent: '👍 Отличный ход',
    good: '✅ Хороший ход',
  };
  commentEl.className = `feedback ${clsMap[p.tag] || 'feedback-info'}`;

  if (isError && p.whyBad) {
    const bestSan = p.bestMove?.san || '';
    commentEl.innerHTML = `
      <div style="margin-bottom: 6px;"><strong>${labelMap[p.tag]} · Ход ${p.moveNum}${p.color === 'w' ? '.' : '...'} ${p.san}</strong></div>
      <div style="margin-bottom: 6px;"><b>Почему это плохо:</b> ${p.whyBad}</div>
      ${p.whyBetter ? `<div style="margin-bottom: 8px;"><b>Зачем лучше ${bestSan}:</b> ${p.whyBetter}</div>` : ''}
      ${p.bestMove ? `<button class="btn btn-secondary btn-sm" id="btn-compare-best">👁 Показать лучший ход (${bestSan}) до ошибки</button>` : ''}
    `;

    const cmpBtn = commentEl.querySelector('#btn-compare-best');
    if (cmpBtn) {
      let showingBest = false;
      cmpBtn.addEventListener('click', () => {
        showingBest = !showingBest;
        if (showingBest) {
          analyzerBoard.setGame(new ChessGame(p.fenBefore), {
            lastMove: null,
            arrows: [{ fromSq: p.bestMove.fromSq, toSq: p.bestMove.toSq, color: 'green' }],
          });
          cmpBtn.textContent = `↩ Вернуться к сыгранному ходу (${p.san})`;
        } else {
          analyzerBoard.setGame(new ChessGame(p.fenAfter), {
            lastMove: { fromSq: p.fromSq, toSq: p.toSq },
            arrows: threatArrows,
          });
          cmpBtn.textContent = `👁 Показать лучший ход (${bestSan}) до ошибки`;
        }
      });
    }
  } else {
    commentEl.innerHTML = `<strong>${labelMap[p.tag] || ''} · Ход ${p.moveNum}${p.color === 'w' ? '.' : '...'} ${p.san}:</strong> ${p.comment}`;
  }
}

// ==================== 6. RULES CHEAT SHEET ====================
function renderRules() {
  const el = document.getElementById('tab-rules');
  el.innerHTML = `
    <div class="page-header">
      <h1>📋 Шпаргалка: что реально поднимает Эло с 800 до 1200</h1>
      <p>Держи эти 6 принципов перед глазами во время партий в рапид на Chess.com.</p>
    </div>

    <div class="rules-grid">
      <div class="card">
        <span class="badge badge-red" style="margin-bottom:8px;">Правило №1</span>
        <h2>Чек-лист ШВН перед каждым ходом</h2>
        <p style="font-size:14px; color:var(--text-secondary);">
          Прежде чем отпустить фигуру, потрать 5 секунд на проверку:<br><br>
          <b>Ш — Шахи:</b> есть ли шах у меня или у соперника?<br>
          <b>В — Взятия:</b> может ли соперник бесплатно забрать какую-то мою фигуру?<br>
          <b>Н — Нападения:</b> не поставил ли я фигуру под бой пешки или скрытого слона?
        </p>
      </div>

      <div class="card">
        <span class="badge badge-green" style="margin-bottom:8px;">Правило №2</span>
        <h2>4 принципа дебюта (вместо зубрёжки)</h2>
        <p style="font-size:14px; color:var(--text-secondary);">
          1. Займи центр пешками (<b>e4/d4</b> или <b>e5/d5</b>).<br>
          2. Выведи коней и слонов к центру.<br>
          3. Сделай рокировку до 10-го хода.<br>
          4. Не выводи ферзя рано и не ходи одной фигурой дважды без причины.
        </p>
      </div>

      <div class="card">
        <span class="badge badge-amber" style="margin-bottom:8px;">Правило №3</span>
        <h2>Режим игры: Рапид вместо Пули</h2>
        <p style="font-size:14px; color:var(--text-secondary);">
          В пуле (1+0) мозг не успевает применять ШВН и просто закрепляет зевки.
          Для роста до 1200 играй <b>Рапид 10+0 или 15+10</b> — 2–3 осознанные партии в день дают больше пользы, чем 30 игр в пулю.
        </p>
      </div>

      <div class="card">
        <span class="badge badge-blue" style="margin-bottom:8px;">Правило №4</span>
        <h2>Ценность фигур и размены</h2>
        <p style="font-size:14px; color:var(--text-secondary);">
          Пешка = 1 · Конь = 3 · Слон = 3 · Ладья = 5 · Ферзь = 9.<br><br>
          <b>Если ты впереди по материалу</b> — меняй фигуры (особенно ферзей), чтобы упростить победу.<br>
          <b>Если ты проигрываешь</b> — избегай разменов и усложняй игру.
        </p>
      </div>

      <div class="card">
        <span class="badge badge-green" style="margin-bottom:8px;">Правило №5</span>
        <h2>План в миттельшпиле</h2>
        <p style="font-size:14px; color:var(--text-secondary);">
          Не знаешь, куда пойти? Спроси себя:<br>
          1. Какая моя фигура сейчас самая бесполезная? Улучши её!<br>
          2. Есть ли открытая линия для ладьи?<br>
          3. Сделана ли «форточка» (h3/g3) от мата на последней горизонтали?
        </p>
      </div>

      <div class="card">
        <span class="badge badge-amber" style="margin-bottom:8px;">Правило №6</span>
        <h2>Золотые правила эндшпиля</h2>
        <p style="font-size:14px; color:var(--text-secondary);">
          1. В эндшпиле <b>король — сильная боевая фигура</b>, веди его в центр!<br>
          2. Проходную пешку нужно толкать вперёд (при поддержке короля).<br>
          3. Когда ставишь мат ферзём — всегда проверяй, чтобы не получился <b>пат</b>!
        </p>
      </div>
    </div>
  `;
}

// Keyboard arrows for PGN analyzer
document.addEventListener('keydown', (e) => {
  if (currentTab !== 'analyzer' || !analyzedData) return;
  if (e.target.tagName === 'TEXTAREA' || e.target.tagName === 'INPUT') return;
  if (e.key === 'ArrowRight') goToAnalyzerPly(Math.min(analyzedData.analysis.plies.length, analyzerPly + 1));
  if (e.key === 'ArrowLeft') goToAnalyzerPly(Math.max(0, analyzerPly - 1));
});

// ==================== 1b. PLAY VS BOT (800 -> 1200) ====================
const BOTS = [
  { id: 'bot800', name: 'Мартин', elo: 800, avatar: '🤖', desc: 'Иногда зевает фигуры', depth: 1, blunderChance: 0.35 },
  { id: 'bot1000', name: 'Эмир', elo: 1000, avatar: '🦊', desc: 'Наказывает за зевки', depth: 2, blunderChance: 0.12 },
  { id: 'bot1200', name: 'Алиса', elo: 1200, avatar: '👑', desc: 'Уверенная игра 1200+', depth: 3, blunderChance: 0.0 },
  { id: 'pvp', name: '2 игрока', elo: 'Локально', avatar: '👥', desc: 'На одном телефоне', depth: 0, blunderChance: 0 },
];

let playState = {
  active: false,
  botId: 'bot1000',
  playerColor: 'w',
  timeControlSec: 600, // 10 min default
  clocks: { w: 600, b: 600 },
  clockTimer: null,
  game: null,
  boardUI: null,
  movesSan: [],
  locked: false,
  resultText: null,
  orientation: 'w',
};

function stopPlayClock() {
  if (playState.clockTimer) {
    clearInterval(playState.clockTimer);
    playState.clockTimer = null;
  }
}

function formatClock(sec) {
  if (sec === null || sec === undefined) return '∞';
  const s = Math.max(0, Math.floor(sec));
  const m = Math.floor(s / 60);
  const r = s % 60;
  return `${m}:${String(r).padStart(2, '0')}`;
}

function startPlayClock() {
  stopPlayClock();
  if (!playState.timeControlSec || playState.resultText) return;
  playState.clockTimer = setInterval(() => {
    if (!playState.active || playState.resultText || !playState.game) {
      stopPlayClock();
      return;
    }
    const turn = playState.game.turn;
    playState.clocks[turn] -= 1;
    if (playState.clocks[turn] <= 0) {
      playState.clocks[turn] = 0;
      playState.resultText = turn === 'w' ? 'Время вышло · Победили чёрные (0-1)' : 'Время вышло · Победили белые (1-0)';
      stopPlayClock();
      renderPlay();
      return;
    }
    const wEl = document.getElementById('clock-w');
    const bEl = document.getElementById('clock-b');
    if (wEl) {
      wEl.textContent = formatClock(playState.clocks.w);
      wEl.classList.toggle('low', playState.clocks.w <= 30);
    }
    if (bEl) {
      bEl.textContent = formatClock(playState.clocks.b);
      bEl.classList.toggle('low', playState.clocks.b <= 30);
    }
  }, 1000);
}

function startNewPlayGame() {
  stopPlayClock();
  playState.game = new ChessGame(START_FEN);
  playState.movesSan = [];
  playState.resultText = null;
  playState.locked = false;
  playState.active = true;
  playState.orientation = playState.botId === 'pvp' ? 'w' : playState.playerColor;
  playState.clocks = { w: playState.timeControlSec, b: playState.timeControlSec };
  renderPlay();
  startPlayClock();

  if (playState.botId !== 'pvp' && playState.playerColor === 'b') {
    schedulePlayBotMove();
  }
}

function pickPlayBotMove(game, bot) {
  const legal = game.legalMoves();
  if (!legal.length) return null;
  if (bot.blunderChance > 0 && Math.random() < bot.blunderChance) {
    return legal[Math.floor(Math.random() * legal.length)];
  }
  return game.findBestMove(bot.depth) || legal[0];
}

function checkPlayGameOver() {
  const g = playState.game;
  if (g.isCheckmate()) {
    const winner = g.turn === 'w' ? 'Чёрные' : 'Белые';
    playState.resultText = `Мат! Победили ${winner}`;
    stopPlayClock();
    return true;
  }
  if (g.isStalemate()) {
    playState.resultText = 'Пат · Ничья (½-½)';
    stopPlayClock();
    return true;
  }
  if (g.legalMoves().length === 0) {
    playState.resultText = 'Партия завершена · Ничья';
    stopPlayClock();
    return true;
  }
  return false;
}

function schedulePlayBotMove() {
  if (playState.resultText || !playState.game) return;
  const bot = BOTS.find(b => b.id === playState.botId) || BOTS[1];
  playState.locked = true;
  setTimeout(() => {
    if (!playState.active || playState.resultText || !playState.game) return;
    const best = pickPlayBotMove(playState.game, bot);
    if (best) {
      const res = playState.game.move(best);
      if (res) {
        playState.movesSan.push(res.san);
        playChessSound(playState.game.inCheck(playState.game.turn) ? 'check' : (res.captured ? 'capture' : 'move'));
        checkPlayGameOver();
      }
    }
    playState.locked = false;
    renderPlay();
  }, 380);
}

function buildPlayPgn() {
  const bot = BOTS.find(b => b.id === playState.botId) || BOTS[1];
  const whiteName = playState.botId === 'pvp' ? 'Белые' : (playState.playerColor === 'w' ? 'Вы' : `${bot.name} (${bot.elo})`);
  const blackName = playState.botId === 'pvp' ? 'Чёрные' : (playState.playerColor === 'b' ? 'Вы' : `${bot.name} (${bot.elo})`);
  let body = '';
  for (let i = 0; i < playState.movesSan.length; i += 2) {
    const num = Math.floor(i / 2) + 1;
    body += `${num}. ${playState.movesSan[i]}${playState.movesSan[i + 1] ? ' ' + playState.movesSan[i + 1] : ''} `;
  }
  return `[White "${whiteName}"]\n[Black "${blackName}"]\n\n${body.trim()}`;
}

function renderPlay() {
  const el = document.getElementById('tab-play');
  if (!el) return;
  const bot = BOTS.find(b => b.id === playState.botId) || BOTS[1];

  if (!playState.active || !playState.game) {
    el.innerHTML = `
      <div class="page-header">
        <h1>⚔️ Играть в шахматы</h1>
        <p>Тренируйся против ботов уровня 800 → 1200 или сыграй вдвоём на одном телефоне.</p>
      </div>

      <div class="card" style="max-width:560px;">
        <h3>1. Выбери соперника</h3>
        <div class="bot-grid">
          ${BOTS.map(b => `
            <button class="bot-card ${playState.botId === b.id ? 'selected' : ''}" data-bot="${b.id}">
              <div class="bot-card-top">
                <span>${b.avatar}</span>
                <span>${b.name}</span>
                <span class="badge badge-green" style="margin-left:auto;">${b.elo}</span>
              </div>
              <div class="bot-card-sub">${b.desc}</div>
            </button>
          `).join('')}
        </div>

        ${playState.botId !== 'pvp' ? `
          <h3>2. Цвет фигур</h3>
          <div class="btn-row" style="margin-bottom:14px;">
            <button class="btn ${playState.playerColor === 'w' ? 'btn-primary' : 'btn-secondary'}" data-color="w">♔ Белые</button>
            <button class="btn ${playState.playerColor === 'b' ? 'btn-primary' : 'btn-secondary'}" data-color="b">♚ Чёрные</button>
          </div>
        ` : ''}

        <h3>${playState.botId !== 'pvp' ? '3.' : '2.'} Контроль времени</h3>
        <div class="btn-row" style="margin-bottom:18px;">
          <button class="btn ${playState.timeControlSec === 300 ? 'btn-primary' : 'btn-secondary'}" data-tc="300">⚡ 5 мин</button>
          <button class="btn ${playState.timeControlSec === 600 ? 'btn-primary' : 'btn-secondary'}" data-tc="600">⏱ 10 мин</button>
          <button class="btn ${playState.timeControlSec === 0 ? 'btn-primary' : 'btn-secondary'}" data-tc="0">∞ Без таймера</button>
        </div>

        <button class="btn btn-primary" id="btn-start-play" style="width:100%; padding:14px; font-size:16px;">▶ Начать партию</button>
      </div>
    `;

    el.querySelectorAll('[data-bot]').forEach(btn => {
      btn.addEventListener('click', () => {
        playState.botId = btn.dataset.bot;
        renderPlay();
      });
    });
    el.querySelectorAll('[data-color]').forEach(btn => {
      btn.addEventListener('click', () => {
        playState.playerColor = btn.dataset.color;
        renderPlay();
      });
    });
    el.querySelectorAll('[data-tc]').forEach(btn => {
      btn.addEventListener('click', () => {
        playState.timeControlSec = Number(btn.dataset.tc);
        renderPlay();
      });
    });
    el.querySelector('#btn-start-play').addEventListener('click', startNewPlayGame);
    return;
  }

  const g = playState.game;
  const topColor = playState.orientation === 'w' ? 'b' : 'w';
  const bottomColor = playState.orientation;

  const getPlayerMeta = (color) => {
    if (playState.botId === 'pvp') {
      return { name: color === 'w' ? 'Белые' : 'Чёрные', elo: 'Игрок', avatar: color === 'w' ? '♔' : '♚' };
    }
    if (color === playState.playerColor) {
      return { name: 'Вы', elo: `${800 + Math.min(400, Math.floor(state.xp / 5))} Эло`, avatar: '🧑‍🎓' };
    }
    return { name: bot.name, elo: `${bot.elo} Эло`, avatar: bot.avatar };
  };

  const topMeta = getPlayerMeta(topColor);
  const botMeta = getPlayerMeta(bottomColor);
  const lastHist = g.history[g.history.length - 1];

  el.innerHTML = `
    <div class="two-col">
      <div class="board-panel">
        <!-- Верхний игрок -->
        <div class="player-bar">
          <div class="player-info">
            <div class="player-avatar">${topMeta.avatar}</div>
            <div>
              <div class="player-name">${topMeta.name} <span class="player-elo">${topMeta.elo}</span></div>
              <div class="player-captured">${g.turn === topColor && !playState.resultText ? (playState.locked ? 'Думает...' : 'Ход соперника') : ''}</div>
            </div>
          </div>
          ${playState.timeControlSec ? `<div class="chess-clock ${g.turn === topColor && !playState.resultText ? 'active' : ''}" id="clock-${topColor}">${formatClock(playState.clocks[topColor])}</div>` : ''}
        </div>

        <!-- Доска -->
        <div id="play-board-host"></div>

        <!-- Нижний игрок -->
        <div class="player-bar">
          <div class="player-info">
            <div class="player-avatar">${botMeta.avatar}</div>
            <div>
              <div class="player-name">${botMeta.name} <span class="player-elo">${botMeta.elo}</span></div>
              <div class="player-captured">${g.turn === bottomColor && !playState.resultText ? 'Твой ход!' : ''}</div>
            </div>
          </div>
          ${playState.timeControlSec ? `<div class="chess-clock ${g.turn === bottomColor && !playState.resultText ? 'active' : ''}" id="clock-${bottomColor}">${formatClock(playState.clocks[bottomColor])}</div>` : ''}
        </div>

        <!-- Полоса ходов -->
        <div class="play-moves-strip" id="play-moves-strip">
          ${playState.movesSan.length === 0
            ? '<span style="font-size:12px;color:var(--text-secondary);">Сделай первый ход на доске</span>'
            : playState.movesSan.map((san, idx) => {
                const num = idx % 2 === 0 ? `${Math.floor(idx / 2) + 1}. ` : '';
                return `<span class="play-move-pill ${idx === playState.movesSan.length - 1 ? 'latest' : ''}">${num}${san}</span>`;
              }).join('')}
        </div>

        <!-- Кнопки управления -->
        <div class="play-action-bar">
          <button class="btn btn-secondary" id="play-undo">↩ Назад</button>
          <button class="btn btn-secondary" id="play-flip">🔄 Повернуть</button>
          <button class="btn btn-secondary" id="play-review">🔍 Разбор</button>
          <button class="btn btn-outline" id="play-new">🏳 Новая</button>
        </div>
      </div>

      <div class="card">
        <h2>${playState.resultText ? '🏁 Партия окончена' : '🎯 Совет тренера 800 → 1200'}</h2>
        ${playState.resultText ? `
          <div class="feedback feedback-success" style="margin-bottom:14px;"><strong>${playState.resultText}</strong></div>
          <div class="btn-row">
            <button class="btn btn-primary" id="play-rematch">🔁 Реванш</button>
            <button class="btn btn-secondary" id="play-review-end">🔍 Разобрать в Stockfish</button>
            <button class="btn btn-outline" id="play-change-bot">Сменить соперника</button>
          </div>
        ` : `
          <p style="font-size:14px;color:var(--text-secondary);margin-bottom:12px;">
            Перед каждым ходом проверь 3 вещи (чек-лист <strong>ШВН</strong>):
          </p>
          <div class="theory-list">
            <div class="theory-item">1. <strong>Шахи</strong> — нет ли у соперника опасного шаха?</div>
            <div class="theory-item">2. <strong>Взятия</strong> — не оставляешь ли ты фигуру без защиты?</div>
            <div class="theory-item">3. <strong>Нападения</strong> — что атакует последний ход соперника?</div>
          </div>
        `}
      </div>
    </div>
  `;

  const strip = el.querySelector('#play-moves-strip');
  if (strip) strip.scrollLeft = strip.scrollWidth;

  const boardHost = el.querySelector('#play-board-host');
  playState.boardUI = new ChessBoardUI(boardHost, {
    game: g,
    orientation: playState.orientation,
    interactive: !playState.resultText && !playState.locked,
    allowedColor: playState.botId === 'pvp' ? null : playState.playerColor,
    lastMove: lastHist ? { fromSq: lastHist.fromSq, toSq: lastHist.toSq } : null,
    onMove: (mv) => {
      if (playState.locked || playState.resultText) return;
      const res = g.move(mv);
      if (!res) return;
      playState.movesSan.push(res.san);
      playChessSound(g.inCheck(g.turn) ? 'check' : (res.captured ? 'capture' : 'move'));
      const over = checkPlayGameOver();
      renderPlay();
      if (!over && playState.botId !== 'pvp' && g.turn !== playState.playerColor) {
        schedulePlayBotMove();
      }
    }
  });

  const openInAnalyzer = () => {
    if (playState.movesSan.length < 2) return;
    const pgn = buildPlayPgn();
    const color = playState.botId === 'pvp' ? 'w' : playState.playerColor;
    stopPlayClock();
    switchTab('analyzer');
    const pgnInput = document.getElementById('pgn-input');
    const colorSel = document.getElementById('analyzer-color');
    const runBtn = document.getElementById('btn-run-analyze');
    if (pgnInput) pgnInput.value = pgn;
    if (colorSel) colorSel.value = color;
    if (runBtn) runBtn.click();
  };

  el.querySelector('#play-undo').addEventListener('click', () => {
    if (playState.locked || playState.movesSan.length === 0) return;
    if (playState.botId !== 'pvp' && g.turn === playState.playerColor && playState.movesSan.length >= 2) {
      g.undo(); g.undo();
      playState.movesSan.pop(); playState.movesSan.pop();
    } else {
      g.undo();
      playState.movesSan.pop();
    }
    playState.resultText = null;
    renderPlay();
    startPlayClock();
  });

  el.querySelector('#play-flip').addEventListener('click', () => {
    playState.orientation = playState.orientation === 'w' ? 'b' : 'w';
    renderPlay();
  });

  el.querySelector('#play-review').addEventListener('click', openInAnalyzer);
  el.querySelector('#play-new').addEventListener('click', () => {
    stopPlayClock();
    playState.active = false;
    renderPlay();
  });

  const rematchBtn = el.querySelector('#play-rematch');
  if (rematchBtn) rematchBtn.addEventListener('click', startNewPlayGame);
  const reviewEndBtn = el.querySelector('#play-review-end');
  if (reviewEndBtn) reviewEndBtn.addEventListener('click', openInAnalyzer);
  const changeBotBtn = el.querySelector('#play-change-bot');
  if (changeBotBtn) changeBotBtn.addEventListener('click', () => {
    stopPlayClock();
    playState.active = false;
    renderPlay();
  });
}

// Sidebar & Mobile Navigation bindings
document.querySelectorAll('.nav-btn, .bottom-nav-btn, .subnav-pill').forEach(btn => {
  btn.addEventListener('click', () => switchTab(btn.dataset.tab));
});

const soundToggleBtn = document.getElementById('btn-sound-toggle');
if (soundToggleBtn) {
  const syncSoundIcon = () => {
    const muted = localStorage.getItem('chess_coach_muted') === '1';
    soundToggleBtn.textContent = muted ? '🔇' : '🔊';
  };
  syncSoundIcon();
  soundToggleBtn.addEventListener('click', () => {
    const muted = localStorage.getItem('chess_coach_muted') === '1';
    localStorage.setItem('chess_coach_muted', muted ? '0' : '1');
    syncSoundIcon();
    if (muted) playChessSound('move');
  });
}

// Init
updateSidebarProgress();
switchTab('dashboard');

// Programmatic self-verification hook for automated testing
window.__verifyAllContent = () => {
  const errors = [];
  // 1. Verify all lessons
  for (const l of getAllLessons()) {
    const g = new ChessGame(l.fen);
    if (g.inCheck(g.turn)) errors.push(`Lesson ${l.id}: side-to-move starts in check!`);
    for (const sol of l.solution) {
      const g2 = new ChessGame(l.fen);
      if (!g2.move(sol)) errors.push(`Lesson ${l.id}: illegal solution ${sol}`);
    }
  }
  // 2. Verify all 64 puzzles
  for (const p of PUZZLES) {
    const g = new ChessGame(p.fen);
    if (g.inCheck(g.turn)) errors.push(`Puzzle ${p.id}: side-to-move starts in check! (${p.fen})`);
    const opp = g.turn === 'w' ? 'b' : 'w';
    if (g.inCheck(opp)) errors.push(`Puzzle ${p.id}: opponent already in check! (${p.fen})`);
    for (const sol of p.solution) {
      const g2 = new ChessGame(p.fen);
      const res = g2.move(sol);
      if (!res) {
        errors.push(`Puzzle ${p.id}: illegal solution ${sol}`);
      } else if (p.category === 'Мат в 1' && !g2.isCheckmate()) {
        errors.push(`Puzzle ${p.id}: categorized as Мат в 1, but ${sol} (${res.san}) is NOT checkmate!`);
      }
    }
  }
  // 3. Verify all openings
  for (const op of OPENINGS) {
    const g = new ChessGame(START_FEN);
    if (op.startBotMove && !g.move(op.startBotMove)) {
      errors.push(`Opening ${op.id}: illegal startBotMove ${op.startBotMove}`);
    }
    for (let i = 0; i < op.steps.length; i++) {
      const st = op.steps[i];
      if (!g.move(st.playerMove)) errors.push(`Opening ${op.id} step ${i + 1}: illegal playerMove ${st.playerMove}`);
      if (st.botReply && !g.move(st.botReply)) errors.push(`Opening ${op.id} step ${i + 1}: illegal botReply ${st.botReply}`);
    }
  }
  return {
    totalLessons: getAllLessons().length,
    totalPuzzles: PUZZLES.length,
    totalOpenings: OPENINGS.length,
    errorCount: errors.length,
    errors,
  };
};

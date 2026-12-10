// Boot and the one loop: the game is turn-based, so the loop only reads input and paints;
// each keypress or click is one turn of the pass. The game moves between four screens:
// title, play, paused and game over.
//
// ?seed=N fixes the pass, the quest and the clue. ?shot=title|play|return|end (with
// &seed=N) stages that scene instead of running the loop, paints it twice and sets
// window.__shotReady for a screenshot.
import { BEST_KEY, MAP } from './config.js';
import { createRandom } from './random.js';
import { createWorld } from './world.js';
import {
  ACTION_CONFIRM,
  ACTION_EXAMINE,
  ACTION_HERB,
  ACTION_PAUSE,
  ACTION_STONE,
  ACTION_TORCH,
  ACTION_WAIT,
  createInput,
} from './input.js';
import { createRenderer, SCREEN_OVER, SCREEN_PAUSED, SCREEN_PLAY, SCREEN_TITLE } from './render.js';
import { stageShot } from './shots.js';

const params = new URLSearchParams(window.location.search);
const shot = params.get('shot');
const seedParam = Number.parseInt(params.get('seed') ?? '', 10);
const seed = Number.isInteger(seedParam) ? seedParam : Math.floor(Math.random() * 4294967296);

const canvas = document.getElementById('game');
const status = document.getElementById('status');
const world = createWorld(createRandom(seed), seed);
const renderer = createRenderer(canvas);

function readBest() {
  try {
    return Number.parseInt(window.localStorage.getItem(BEST_KEY) ?? '0', 10) || 0;
  } catch {
    return 0;
  }
}

function saveBest(value) {
  try {
    window.localStorage.setItem(BEST_KEY, String(value));
  } catch {
    // Storage can be off (private windows): the best run then lasts this visit only.
  }
}

function runShot(name) {
  const scene = stageShot(name, world);
  let painted = 0;
  function paint() {
    renderer.draw(world, scene.screen, 0);
    painted += 1;
    if (painted < 2) requestAnimationFrame(paint);
    else window.__shotReady = true;
  }
  requestAnimationFrame(paint);
}

function runGame() {
  let screen = SCREEN_TITLE;
  let best = readBest();
  let lastDirection = { dx: 0, dy: 0 };
  let moveCooldown = 0;

  // Screen readers (and anyone watching the page's text) hear the screen changes.
  function announce(message) {
    status.textContent = message;
  }

  function startGame() {
    world.reset();
    world.state.phase = 'play';
    screen = SCREEN_PLAY;
    announce(`Playing. ${world.state.hp} health. ${world.state.quest}.`);
  }

  function endGame() {
    screen = SCREEN_OVER;
    if (world.state.turns > best) {
      best = world.state.turns;
      saveBest(best);
    }
    announce(
      world.state.outcome === 'victory'
        ? `Victory. The quest is done in ${world.state.turns} turns.`
        : `The run ends after ${world.state.turns} turns.`,
    );
  }

  // A click on a tile: an adjacent tile is a step (or a strike); a foe within four tiles
  // is a thrown stone; anywhere else, walk toward it one step.
  function tileClick(px, py) {
    if (screen === SCREEN_TITLE || screen === SCREEN_OVER) {
      startGame();
      return;
    }
    if (screen !== SCREEN_PLAY) return;
    const rect = canvas.getBoundingClientRect();
    const scale = Math.min(canvas.width / 1280, canvas.height / 720);
    const ox = (canvas.width - 1280 * scale) / 2;
    const oy = (canvas.height - 720 * scale) / 2;
    const tx = Math.floor((px - ox) / scale / MAP.cellW);
    const ty = Math.floor((py - oy) / scale / MAP.cellH);
    if (tx < 0 || ty < 0 || tx >= MAP.cols || ty >= MAP.rows) return;
    const state = world.state;
    const dx = tx - state.player.x;
    const dy = ty - state.player.y;
    const dist = Math.max(Math.abs(dx), Math.abs(dy));
    if (dist === 0) return;
    if (dist === 1) {
      world.move(Math.sign(dx), Math.sign(dy));
    } else if (dist <= 4 && world.enemyAt(tx, ty)) {
      world.throwStone();
    } else {
      // Walk one step toward the clicked tile.
      const stepX = Math.abs(dx) >= Math.abs(dy) ? Math.sign(dx) : 0;
      const stepY = Math.abs(dx) >= Math.abs(dy) ? 0 : Math.sign(dy);
      world.move(stepX, stepY);
    }
    if (world.state.phase === 'over') endGame();
  }

  const input = createInput(canvas, tileClick);

  function handleActions() {
    const actions = input.takeActions();
    if (actions & ACTION_CONFIRM && (screen === SCREEN_TITLE || screen === SCREEN_OVER)) startGame();
    else if (actions & ACTION_PAUSE && screen === SCREEN_PLAY) {
      screen = SCREEN_PAUSED;
      announce('Paused.');
    } else if (actions & (ACTION_PAUSE | ACTION_CONFIRM) && screen === SCREEN_PAUSED) {
      screen = SCREEN_PLAY;
      announce('Playing.');
    }
    if (screen !== SCREEN_PLAY) return;
    if (actions & ACTION_HERB) world.useHerb();
    else if (actions & ACTION_TORCH) world.lightTorch();
    else if (actions & ACTION_STONE) world.throwStone();
    else if (actions & ACTION_EXAMINE) world.examine();
    else if (actions & ACTION_WAIT) world.wait();
    if (world.state.phase === 'over') endGame();
  }

  function frame(now) {
    requestAnimationFrame(frame);
    handleActions();
    if (screen === SCREEN_PLAY) {
      // Held keys walk one tile per press-and-a-bit: a short cooldown keeps one held key
      // from racing through the pass.
      const direction = input.direction();
      const queued = input.takeQueuedMove();
      if (queued) {
        world.move(queued.dx, queued.dy);
      } else if ((direction.dx !== 0 || direction.dy !== 0) && now - moveCooldown > 140) {
        const same = direction.dx === lastDirection.dx && direction.dy === lastDirection.dy;
        if (!same || now - moveCooldown > 140) {
          const stepX = direction.dx !== 0 ? direction.dx : 0;
          const stepY = direction.dx !== 0 ? 0 : direction.dy;
          world.move(stepX, stepY);
          moveCooldown = now;
          lastDirection = direction;
        }
      }
      if (world.state.phase === 'over') endGame();
    }
    renderer.draw(world, screen, best);
  }

  // Leaving the tab pauses a running game rather than letting the pass answer unseen.
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && screen === SCREEN_PLAY) {
      screen = SCREEN_PAUSED;
      announce('Paused.');
    }
  });

  announce('When the Mountain Calls. Press Enter or click to begin.');
  requestAnimationFrame(frame);
}

if (shot) runShot(shot);
else runGame();

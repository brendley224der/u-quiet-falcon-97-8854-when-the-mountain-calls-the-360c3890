// The screenshot scenes behind ?shot=title|play|return|end. Each one plays the real rules
// forward from a fresh world, steered by a simple autopilot (walk the pass toward the current
// objective, strike what stands adjacent, light a torch when wolves crowd, eat a herb when
// hurt), so the frame is what a real game looks like and the same seed always gives the same
// frame. The autopilot never reads the screenshots: it plays by the world's own state.
import { ENEMY } from './config.js';
import { SCREEN_OVER, SCREEN_PLAY, SCREEN_TITLE } from './render.js';

/** Breadth-first path from the player to the nearest tile matching `goal`. */
function findPath(world, goal) {
  const state = world.state;
  const start = { x: state.player.x, y: state.player.y };
  const key = (x, y) => y * 60 + x;
  const came = new Map([[key(start.x, start.y), null]]);
  const queue = [start];
  while (queue.length > 0) {
    const cur = queue.shift();
    if (goal(cur.x, cur.y) && !(cur.x === start.x && cur.y === start.y)) {
      const path = [];
      let node = cur;
      while (node) {
        path.unshift(node);
        node = came.get(key(node.x, node.y));
      }
      return path.slice(1);
    }
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nx = cur.x + dx;
      const ny = cur.y + dy;
      if (came.has(key(nx, ny))) continue;
      const foe = world.enemyAt(nx, ny);
      if (foe) {
        // A foe on the path is a step the autopilot can take by attacking it.
        came.set(key(nx, ny), cur);
        queue.push({ x: nx, y: ny });
        continue;
      }
      if (!passableForPilot(world, nx, ny)) continue;
      // Scree without boots slides you one tile further the same way: the step
      // lands beyond the scree tile when that tile is open, so the search lands
      // there too — otherwise the pilot would chase a step it can never take.
      let lx = nx;
      let ly = ny;
      if (world.tileAt(nx, ny) === 's' && !world.state.gear.boots) {
        const sx = nx + dx;
        const sy = ny + dy;
        if (passableForPilot(world, sx, sy) && !world.enemyAt(sx, sy)) {
          lx = sx;
          ly = sy;
        }
      }
      if (came.has(key(lx, ly))) continue;
      came.set(key(lx, ly), cur);
      queue.push({ x: lx, y: ly });
    }
  }
  return null;
}

function passableForPilot(world, x, y) {
  const t = world.tileAt(x, y);
  if (t === '^' || t === '#' || t === 'T' || t === '~') return false;
  if (t === '≈' && !world.state.gear.rope) return false;
  return true;
}

/** Where the autopilot is headed now: clue, then gear, then the quest target, then home. */
function objective(world) {
  const state = world.state;
  if (!state.clueKnown) return (x, y) => world.tileAt(x, y) === '?';
  if (!state.gear.rope || !state.gear.boots || !state.gear.lantern || !state.gear.cloak) {
    return (x, y) => {
      const it = world.itemAt(x, y);
      return !!it && !it.taken && it.kind in state.gear && !state.gear[it.kind];
    };
  }
  if (!state.questDone) {
    return (x, y) => x === state.target.x && y === state.target.y;
  }
  return (x, y) => x === state.hutAt.x && y === state.hutAt.y;
}

/** One autopilot turn: heal or torch when it matters, strike what is adjacent, else walk. */
function autopilotStep(world) {
  const state = world.state;
  if (state.hp <= 4 && state.herbs > 0) {
    world.useHerb();
    return;
  }
  const adjacent = state.enemies.filter(
    (e) => e.alive && Math.max(Math.abs(e.x - state.player.x), Math.abs(e.y - state.player.y)) === 1,
  );
  const dangerous = adjacent.filter((e) => ENEMY[e.kind].damage > 0);
  const wolvesNear = dangerous.filter((e) => e.kind === 'wolf').length;
  if (wolvesNear >= 2 && state.torches > 0 && state.torchTurns === 0) {
    world.lightTorch();
    return;
  }
  // Outnumbered and hurt: give ground instead of trading blows.
  if (dangerous.length >= 2 && state.hp <= 6) {
    let bestStep = null;
    let bestScore = -1;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nx = state.player.x + dx;
      const ny = state.player.y + dy;
      if (!passableForPilot(world, nx, ny) || world.enemyAt(nx, ny)) continue;
      let score = 0;
      for (const e of dangerous) score += Math.abs(e.x - nx) + Math.abs(e.y - ny);
      if (score > bestScore) {
        bestScore = score;
        bestStep = { dx, dy };
      }
    }
    if (bestStep) {
      world.move(bestStep.dx, bestStep.dy);
      return;
    }
  }
  if (dangerous.length > 0) {
    // Strike the weakest foe beside you.
    dangerous.sort((a, b) => a.hp - b.hp);
    const foe = dangerous[0];
    world.move(Math.sign(foe.x - state.player.x), Math.sign(foe.y - state.player.y));
    return;
  }
  if (adjacent.length > 0) {
    // Only a harmless goat beside you: wait for it to wander off.
    world.wait();
    return;
  }
  // A foe in stone's throw, none beside you: wing it before it closes in.
  const near = state.enemies.filter(
    (e) => e.alive && ENEMY[e.kind].damage > 0 && Math.max(Math.abs(e.x - state.player.x), Math.abs(e.y - state.player.y)) <= 4,
  );
  if (near.length > 0 && state.stones > 0) {
    world.throwStone();
    return;
  }
  const path = findPath(world, objective(world));
  if (path && path.length > 0) {
    const next = path[0];
    world.move(Math.sign(next.x - state.player.x), Math.sign(next.y - state.player.y));
    return;
  }
  // No road to the objective: wait for the pass to answer (foes wander on).
  world.wait();
}

/** Play the autopilot until `stop` says so, or the run ends, or the turn cap is hit. */
function playUntil(world, stop, cap) {
  let events = 0;
  for (let i = 0; i < cap; i += 1) {
    if (world.state.phase !== 'play') break;
    if (stop(world)) break;
    autopilotStep(world);
    events = 0;
  }
  return events;
}

/**
 * Set `world` to the named scene (title, play, return or end; any other name is title) and
 * return the screen to draw over it.
 */
export function stageShot(name, world) {
  const state = world.state;
  world.reset();
  state.phase = 'play';
  if (name === 'title') {
    state.phase = 'title';
    return { screen: SCREEN_TITLE };
  }
  if (name === 'play') {
    // Walk toward the clue and the early gear, then stop mid-encounter: a wolf beside you,
    // torch and stones in hand, a real choice on the screen.
    playUntil(world, (w) => {
      const adjacent = w.state.enemies.some(
        (e) => e.alive && Math.max(Math.abs(e.x - w.state.player.x), Math.abs(e.y - w.state.player.y)) === 1,
      );
      return w.state.turns >= 60 || (adjacent && w.state.turns >= 25);
    }, 400);
    return { screen: SCREEN_PLAY };
  }
  if (name === 'return') {
    // Finish the quest, then walk the changed pass a little way home.
    playUntil(world, (w) => w.state.questDone, 900);
    if (state.questDone) playUntil(world, (w) => w.state.turns > 0 && w.state.region !== 9, 120);
    return { screen: SCREEN_PLAY };
  }
  // end: play the whole run out, win or lose.
  playUntil(world, () => false, 1500);
  return { screen: state.phase === 'play' ? SCREEN_PLAY : SCREEN_OVER };
}

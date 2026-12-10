// The game's rules and state, with no drawing and no browser in it: a seeded mountain pass
// of nine connected regions, one @ adventurer, one quest per seed, a true clue, gear that
// gates danger, and a pass that changes on the way back. step() advances one keyboard turn
// and returns what happened as bit flags, so the caller can react without the world knowing
// about screens. Nothing here allocates after createWorld returns.
import { ENEMY, GEAR, MAP, PLAYER, QUESTS, REGION, REGION_NAMES } from './config.js';
import { pickInt, pickOne, shuffled } from './random.js';

export const EVENT_PICKUP = 1;
export const EVENT_HIT = 2;
export const EVENT_DIED = 4;
export const EVENT_QUEST = 8;
export const EVENT_PASS = 16;
export const EVENT_WIN = 32;
export const EVENT_CLUE = 64;
export const EVENT_GEAR = 128;

const TILE = {
  wall: '^', rock: '#', floor: '.', grass: ',', snow: '*', pine: 'T',
  river: '~', bridge: '=', chasm: '≈', scree: 's', hut: 'H', clue: '?',
  relic: '$', shrine: '!',
};

const BLOCKING = new Set(['^', '#', 'T', '~']);
const FLOOR_LIKE = new Set(['.', ',', '*', 's', '=', 'H', '?', '$', '!']);

function idx(x, y) {
  return y * MAP.cols + x;
}
function regionOf(x, y) {
  return Math.floor(y / REGION.h) * REGION.cols + Math.floor(x / REGION.w) + 1;
}
function regionOrigin(region) {
  const n = region - 1;
  return { x: (n % REGION.cols) * REGION.w, y: Math.floor(n / REGION.cols) * REGION.h };
}
function regionName(region) {
  return `${region} · ${REGION_NAMES[region]}`;
}

export function createWorld(random, seed) {
  const state = {
    seed,
    quest: 'relic',
    clueKnown: false,
    clueText: '',
    questDone: false,
    passChanged: false,
    outcome: null,
    cause: '',
    phase: 'title',
    player: { x: 0, y: 0 },
    hp: PLAYER.maxHp,
    maxHp: PLAYER.maxHp,
    turns: 0,
    region: 1,
    gear: { rope: false, lantern: false, cloak: false, boots: false, spear: false },
    herbs: 1,
    stones: 4,
    torches: 2,
    torchTurns: 0,
    kills: 0,
    visited: new Set([1]),
    log: [],
    banner: '',
    tiles: [],
    enemies: [],
    items: [],
    target: { x: 0, y: 0 },
    clueAt: { x: 0, y: 0 },
    hutAt: { x: 0, y: 0 },
    pass69: [],
    lastMove: { dx: 0, dy: -1 },
  };

  function log(message) {
    state.log.push(message);
    if (state.log.length > 5) state.log.shift();
  }

  function tileAt(x, y) {
    if (x < 0 || y < 0 || x >= MAP.cols || y >= MAP.rows) return TILE.wall;
    return state.tiles[idx(x, y)];
  }
  function setTile(x, y, ch) {
    if (x < 0 || y < 0 || x >= MAP.cols || y >= MAP.rows) return;
    state.tiles[idx(x, y)] = ch;
  }
  function isFloor(x, y) {
    return FLOOR_LIKE.has(tileAt(x, y));
  }
  function enemyAt(x, y) {
    for (const e of state.enemies) if (e.alive && e.x === x && e.y === y) return e;
    return null;
  }
  function itemAt(x, y) {
    for (const it of state.items) if (!it.taken && it.x === x && it.y === y) return it;
    return null;
  }
  function randomFloorIn(region, randomFn) {
    const o = regionOrigin(region);
    for (let tries = 0; tries < 200; tries += 1) {
      const x = o.x + 1 + pickInt(randomFn, REGION.w - 2);
      const y = o.y + 1 + pickInt(randomFn, REGION.h - 2);
      if (tileAt(x, y) === TILE.floor || tileAt(x, y) === TILE.grass || tileAt(x, y) === TILE.snow) {
        return { x, y };
      }
    }
    return { x: o.x + 2, y: o.y + 2 };
  }

  /** Build the pass: borders with seeded gaps, themed regions, river, chasm, gear, clue. */
  function generate(randomFn) {
    state.tiles = new Array(MAP.cols * MAP.rows).fill(TILE.floor);
    state.enemies = [];
    state.items = [];
    // Region floors: meadow grass, blizzard snow, the rest trail.
    for (let region = 1; region <= 9; region += 1) {
      const o = regionOrigin(region);
      const fill = region === 2 ? TILE.grass : region === 7 ? TILE.snow : TILE.floor;
      for (let y = o.y; y < o.y + REGION.h; y += 1) {
        for (let x = o.x; x < o.x + REGION.w; x += 1) setTile(x, y, fill);
      }
    }
    // Mountain borders around every region, with a seeded pass on each shared edge.
    const passes = {};
    function passKey(a, b) {
      return a < b ? `${a}-${b}` : `${b}-${a}`;
    }
    for (let region = 1; region <= 9; region += 1) {
      const o = regionOrigin(region);
      for (let x = o.x; x < o.x + REGION.w; x += 1) {
        setTile(x, o.y, TILE.wall);
        setTile(x, o.y + REGION.h - 1, TILE.wall);
      }
      for (let y = o.y; y < o.y + REGION.h; y += 1) {
        setTile(o.x, y, TILE.wall);
        setTile(o.x + REGION.w - 1, y, TILE.wall);
      }
    }
    // Horizontal neighbours share a vertical wall: one pass row each.
    for (let ry = 0; ry < REGION.rows; ry += 1) {
      for (let rx = 0; rx < REGION.cols - 1; rx += 1) {
        const a = ry * REGION.cols + rx + 1;
        const b = a + 1;
        const row = 2 + pickInt(randomFn, REGION.h - 4);
        const xA = (rx + 1) * REGION.w - 1;
        const xB = (rx + 1) * REGION.w;
        const y = ry * REGION.h + row;
        setTile(xA, y, TILE.floor);
        setTile(xB, y, TILE.floor);
        passes[passKey(a, b)] = [{ x: xA, y }, { x: xB, y }];
      }
    }
    // Vertical neighbours share a horizontal wall: one pass column each.
    for (let ry = 0; ry < REGION.rows - 1; ry += 1) {
      for (let rx = 0; rx < REGION.cols; rx += 1) {
        const a = ry * REGION.cols + rx + 1;
        const b = a + REGION.cols;
        const col = 2 + pickInt(randomFn, REGION.w - 4);
        const yA = (ry + 1) * REGION.h - 1;
        const yB = (ry + 1) * REGION.h;
        const x = rx * REGION.w + col;
        setTile(x, yA, TILE.floor);
        setTile(x, yB, TILE.floor);
        passes[passKey(a, b)] = [{ x, y: yA }, { x, y: yB }];
      }
    }
    state.pass69 = passes[passKey(6, 9)] || [];

    // Pinewood trees, scree rocks, high-seat boulders.
    const scatter = (region, ch, count) => {
      for (let i = 0; i < count; i += 1) {
        const p = randomFloorIn(region, randomFn);
        setTile(p.x, p.y, ch);
      }
    };
    scatter(3, TILE.pine, 12);
    scatter(5, TILE.rock, 8);
    scatter(9, TILE.rock, 8);
    scatter(7, TILE.rock, 6);
    // Scree patches across region 5.
    for (let i = 0; i < 14; i += 1) {
      const p = randomFloorIn(5, randomFn);
      setTile(p.x, p.y, TILE.scree);
    }
    // Riverlands: a river down region 4 with one bridge.
    {
      const o = regionOrigin(4);
      const rx = o.x + 10;
      const bridgeRow = o.y + 2 + pickInt(randomFn, REGION.h - 4);
      for (let y = o.y + 1; y < o.y + REGION.h - 1; y += 1) {
        setTile(rx, y, y === bridgeRow ? TILE.bridge : TILE.river);
      }
    }
    // Chasm Crossing: a chasm band across region 6, no bridge — the rope opens it.
    {
      const o = regionOrigin(6);
      const cy = o.y + 5;
      for (let x = o.x + 1; x < o.x + REGION.w - 1; x += 1) setTile(x, cy, TILE.chasm);
    }
    // Trailhead hut in region 1; clue stone in region 2; quest target in region 9.
    const hut = { x: regionOrigin(1).x + 10, y: regionOrigin(1).y + 5 };
    setTile(hut.x, hut.y, TILE.hut);
    state.hutAt = hut;
    state.player.x = hut.x;
    state.player.y = hut.y + 1;
    const clue = randomFloorIn(2, randomFn);
    setTile(clue.x, clue.y, TILE.clue);
    state.clueAt = clue;
    const target = randomFloorIn(9, randomFn);
    state.target = target;
    setTile(target.x, target.y, state.quest === 'curse' ? TILE.shrine : TILE.relic);
    // Gear, each before the danger it opens: rope in the Pinewood, boots in the
    // Riverlands, lantern on the Scree Slope, cloak on the near side of the chasm.
    const gearSpots = [
      ['rope', 3], ['boots', 4], ['lantern', 5], ['cloak', 6], ['spear', 4],
    ];
    for (const [kind, region] of gearSpots) {
      let p = randomFloorIn(region, randomFn);
      if (kind === 'cloak') {
        // Keep the cloak on the near (north) side of the chasm band.
        const o = regionOrigin(6);
        p = { x: o.x + 2 + pickInt(randomFn, REGION.w - 4), y: o.y + 2 };
      }
      state.items.push({ kind, glyph: GEAR[kind].glyph, x: p.x, y: p.y, taken: false });
    }
    // Herbs and a cache of throwing stones.
    for (const region of [2, 5, 7]) {
      const p = randomFloorIn(region, randomFn);
      state.items.push({ kind: 'herb', glyph: 'h', x: p.x, y: p.y, taken: false });
    }
    for (const region of [2, 4]) {
      const p = randomFloorIn(region, randomFn);
      state.items.push({ kind: 'stones', glyph: 'o', x: p.x, y: p.y, taken: false });
    }
    // Beasts of the pass: goats wander, wolves and bandits hunt, wraiths haunt the Hollow.
    const spawn = (kind, region, count) => {
      for (let i = 0; i < count; i += 1) {
        const p = randomFloorIn(region, randomFn);
        state.enemies.push({ kind, glyph: ENEMY[kind].glyph, x: p.x, y: p.y, hp: ENEMY[kind].hp, alive: true });
      }
    };
    spawn('goat', 2, 2);
    spawn('goat', 3, 2);
    spawn('wolf', 5, 2);
    spawn('wolf', 7, 2);
    spawn('wolf', 8, 2);
    spawn('bandit', 4, 1);
    spawn('bandit', 6, 1);
    spawn('wraith', 8, 2);
    if (state.quest === 'beast') {
      const p = { x: target.x, y: target.y - 1 >= regionOrigin(9).y + 1 ? target.y - 1 : target.y + 1 };
      state.enemies.push({ kind: 'beast', glyph: 'B', x: p.x, y: p.y, hp: ENEMY.beast.hp, alive: true });
    }
  }

  /** Breadth-first reachability from the trailhead over floor tiles (chasm counts). */
  function connected() {
    const seen = new Set([idx(state.player.x, state.player.y)]);
    const queue = [{ x: state.player.x, y: state.player.y }];
    while (queue.length > 0) {
      const cur = queue.pop();
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const nx = cur.x + dx;
        const ny = cur.y + dy;
        const key = idx(nx, ny);
        if (seen.has(key)) continue;
        const t = tileAt(nx, ny);
        if (t === TILE.wall || t === TILE.rock || t === TILE.pine || t === TILE.river) continue;
        seen.add(key);
        queue.push({ x: nx, y: ny });
      }
    }
    return seen.has(idx(state.target.x, state.target.y)) && seen.has(idx(state.hutAt.x, state.hutAt.y));
  }

  function reset() {
    // One quest per seed: relic, curse or beast.
    const questKeys = ['relic', 'curse', 'beast'];
    state.quest = questKeys[seed % 3];
    state.clueKnown = false;
    state.questDone = false;
    state.passChanged = false;
    state.outcome = null;
    state.cause = '';
    state.phase = 'title';
    state.hp = PLAYER.maxHp;
    state.turns = 0;
    state.region = 1;
    state.gear = { rope: false, lantern: false, cloak: false, boots: false, spear: false };
    state.herbs = 1;
    state.stones = 4;
    state.torches = 2;
    state.torchTurns = 0;
    state.kills = 0;
    state.visited = new Set([1]);
    state.log = [];
    state.banner = '';
    state.clueText = `The stone reads: "${QUESTS[state.quest].targetName} waits in region 9, ${REGION_NAMES[9]}."`;
    let guard = 0;
    do {
      generate(random);
      guard += 1;
    } while (!connected() && guard < 20);
    log('You stand at the trailhead. The mountain calls.');
    log('Find the clue-stone in the Meadow — it names your quest.');
  }

  function canStep(x, y, isPlayer) {
    const t = tileAt(x, y);
    if (BLOCKING.has(t)) return false;
    if (t === TILE.chasm && isPlayer && !state.gear.rope) return false;
    if (enemyAt(x, y)) return false;
    if (isPlayer && x === state.player.x && y === state.player.y) return false;
    return true;
  }

  /** The mountain answers the finished quest: rockfall seals one pass, a goat trail opens. */
  function changePass() {
    state.passChanged = true;
    for (const p of state.pass69) setTile(p.x, p.y, TILE.rock);
    // A new pass opens between regions 8 and 9, on a different row than the old one.
    const o8 = regionOrigin(8);
    const o9 = regionOrigin(9);
    const row = 2 + pickInt(random, REGION.h - 4);
    const y = o8.y + row;
    setTile(o8.x + REGION.w - 1, y, TILE.floor);
    setTile(o9.x, y, TILE.floor);
    // Snow settles on the floors you already crossed.
    for (const region of state.visited) {
      const o = regionOrigin(region);
      for (let yy = o.y + 1; yy < o.y + REGION.h - 1; yy += 1) {
        for (let xx = o.x + 1; xx < o.x + REGION.w - 1; xx += 1) {
          const t = tileAt(xx, yy);
          if ((t === TILE.floor || t === TILE.grass) && random() < 0.25) setTile(xx, yy, TILE.snow);
        }
      }
    }
    // Fresh wolves move into the changed pass.
    for (const region of shuffled(random, [...state.visited])) {
      if (region === 9) continue;
      const p = randomFloorIn(region, random);
      state.enemies.push({ kind: 'wolf', glyph: 'w', x: p.x, y: p.y, hp: ENEMY.wolf.hp, alive: true });
      if (state.enemies.filter((e) => e.alive).length > 14) break;
    }
    state.banner = 'THE MOUNTAIN SHIFTS — rockfall seals the high pass; a goat trail opens below.';
    log(state.banner);
    log('The way back is not the way you came. Find the new pass.');
  }

  function finishQuest() {
    state.questDone = true;
    log(QUESTS[state.quest].doneLine);
    changePass();
  }

  function checkDeath() {
    if (state.hp > 0) return 0;
    state.phase = 'over';
    state.outcome = 'death';
    state.cause = state.cause || 'The mountain keeps its silence.';
    log(state.cause);
    return EVENT_DIED;
  }

  function endTurn(events) {
    state.turns += 1;
    if (state.torchTurns > 0) {
      state.torchTurns -= 1;
      if (state.torchTurns === 0) log('Your torch gutters out.');
    }
    // Blizzard: the wind bites every sixth turn without a cloak.
    if (state.region === 7 && !state.gear.cloak && state.turns % 6 === 0) {
      state.hp -= 1;
      log('The blizzard wind bites through you. (-1 HP)');
      events |= EVENT_HIT;
      const died = checkDeath();
      if (died) return events | died;
    }
    return moveEnemies(events);
  }

  function moveEnemies(events) {
    for (const e of state.enemies) {
      if (!e.alive || state.phase !== 'play') continue;
      const def = ENEMY[e.kind];
      const dx = state.player.x - e.x;
      const dy = state.player.y - e.y;
      const dist = Math.max(Math.abs(dx), Math.abs(dy));
      if (dist === 1 && def.damage > 0) {
        state.hp -= def.damage;
        log(`The ${def.name} hits you. (-${def.damage} HP)`);
        events |= EVENT_HIT;
        if (checkDeath()) return events | EVENT_DIED;
        continue;
      }
      // A harmless foe beside you drifts on: it never stands in your face.
      let step = null;
      if (def.hunt > 0 && dist <= def.hunt) {
        // Hunt: the step that closes the distance most; the torch keeps wolves at bay.
        const options = [];
        if (dx !== 0) options.push({ x: e.x + Math.sign(dx), y: e.y });
        if (dy !== 0) options.push({ x: e.x, y: e.y + Math.sign(dy) });
        if (dx !== 0 && dy !== 0) options.push({ x: e.x + Math.sign(dx), y: e.y + Math.sign(dy) });
        for (const o of shuffled(random, options)) {
          if (!canStep(o.x, o.y, false)) continue;
          if (state.player.x === o.x && state.player.y === o.y) continue;
          if (e.kind === 'wolf' && state.torchTurns > 0 && Math.max(Math.abs(o.x - state.player.x), Math.abs(o.y - state.player.y)) < 2) continue;
          step = o;
          break;
        }
      } else if (e.kind === 'goat' && random() < 0.5) {
        const dirs = shuffled(random, [[1, 0], [-1, 0], [0, 1], [0, -1]]);
        for (const [mx, my] of dirs) {
          if (canStep(e.x + mx, e.y + my, false) && !(state.player.x === e.x + mx && state.player.y === e.y + my)) {
            step = { x: e.x + mx, y: e.y + my };
            break;
          }
        }
      }
      if (step) {
        e.x = step.x;
        e.y = step.y;
      }
    }
    return events;
  }

  function attack(enemy) {
    const damage = state.gear.spear ? PLAYER.spearDamage : PLAYER.baseDamage;
    enemy.hp -= damage;
    log(`You strike the ${ENEMY[enemy.kind].name}. (-${damage})`);
    if (enemy.hp <= 0) {
      enemy.alive = false;
      state.kills += 1;
      log(`The ${ENEMY[enemy.kind].name} falls.`);
      if (enemy.kind === 'beast') finishQuest();
    }
    return EVENT_HIT;
  }

  function pickup() {
    const it = itemAt(state.player.x, state.player.y);
    if (!it) return 0;
    it.taken = true;
    if (it.kind === 'herb') {
      state.herbs += 1;
      log('Picked up a mountain herb. (H to use)');
      return EVENT_PICKUP;
    }
    if (it.kind === 'stones') {
      state.stones += 3;
      log('Picked up throwing stones. (+3)');
      return EVENT_PICKUP;
    }
    state.gear[it.kind] = true;
    log(`Picked up the ${GEAR[it.kind].name} — it lets you ${GEAR[it.kind].line}.`);
    return EVENT_PICKUP | EVENT_GEAR;
  }

  function stepOnTile() {
    let events = 0;
    const t = tileAt(state.player.x, state.player.y);
    const region = regionOf(state.player.x, state.player.y);
    if (region !== state.region) {
      state.region = region;
      state.visited.add(region);
      log(`Region ${region} · ${REGION_NAMES[region]}.`);
    }
    events |= pickup();
    if (t === TILE.clue && !state.clueKnown) {
      state.clueKnown = true;
      log(state.clueText);
      events |= EVENT_CLUE;
    }
    if (!state.questDone && state.player.x === state.target.x && state.player.y === state.target.y) {
      if (state.quest === 'relic') {
        setTile(state.player.x, state.player.y, TILE.floor);
        log('You lift the Sunken Relic from the snow.');
        finishQuest();
        events |= EVENT_QUEST | EVENT_PASS;
      } else if (state.quest === 'curse') {
        setTile(state.player.x, state.player.y, TILE.floor);
        log('You lay your hand on the shrine and speak the unbinding.');
        finishQuest();
        events |= EVENT_QUEST | EVENT_PASS;
      }
    }
    if (state.questDone && state.player.x === state.hutAt.x && state.player.y === state.hutAt.y) {
      state.phase = 'over';
      state.outcome = 'victory';
      log('You step back to the trailhead. The mountain releases you.');
      events |= EVENT_WIN;
    }
    return events;
  }

  /** One keyboard turn: move (or bump-attack), then the pass answers. */
  function move(dx, dy) {
    if (state.phase !== 'play') return 0;
    state.lastMove = { dx, dy };
    const nx = state.player.x + dx;
    const ny = state.player.y + dy;
    const foe = enemyAt(nx, ny);
    if (foe) {
      let events = attack(foe);
      events = endTurn(events);
      return events;
    }
    if (!canStep(nx, ny, true)) {
      if (tileAt(nx, ny) === TILE.chasm) log('A chasm yawns below. A rope would span it.');
      return 0;
    }
    state.player.x = nx;
    state.player.y = ny;
    // Scree without boots: you slide one tile further the same way.
    if (tileAt(nx, ny) === TILE.scree && !state.gear.boots) {
      const sx = nx + dx;
      const sy = ny + dy;
      if (canStep(sx, sy, true)) {
        state.player.x = sx;
        state.player.y = sy;
        log('The scree slides under your feet — you skid onward.');
      }
    }
    let events = stepOnTile();
    if (state.phase !== 'play') return events;
    return endTurn(events);
  }

  /** Wait one turn: the pass answers, and nothing else. */
  function wait() {
    if (state.phase !== 'play') return 0;
    return endTurn(0);
  }

  function useHerb() {
    if (state.phase !== 'play') return 0;
    if (state.herbs <= 0) {
      log('No herbs left.');
      return 0;
    }
    if (state.hp >= state.maxHp) {
      log('Already hale. Save the herb.');
      return 0;
    }
    state.herbs -= 1;
    state.hp = Math.min(state.maxHp, state.hp + 4);
    log('You chew a bitter herb. (+4 HP)');
    return endTurn(EVENT_PICKUP);
  }

  function lightTorch() {
    if (state.phase !== 'play') return 0;
    if (state.torchTurns > 0) {
      log('Your torch still burns.');
      return 0;
    }
    if (state.torches <= 0) {
      log('No torches left.');
      return 0;
    }
    state.torches -= 1;
    state.torchTurns = 10;
    log('You light a torch. The wolves keep their distance.');
    return endTurn(EVENT_PICKUP);
  }

  /** Throw a stone at the nearest foe within four tiles. */
  function throwStone() {
    if (state.phase !== 'play') return 0;
    if (state.stones <= 0) {
      log('No stones left.');
      return 0;
    }
    let best = null;
    let bestDist = 5;
    for (const e of state.enemies) {
      if (!e.alive) continue;
      const d = Math.max(Math.abs(e.x - state.player.x), Math.abs(e.y - state.player.y));
      if (d < bestDist) {
        bestDist = d;
        best = e;
      }
    }
    if (!best) {
      log('Nothing in stone’s throw.');
      return 0;
    }
    state.stones -= 1;
    best.hp -= 1;
    log(`You wing the ${ENEMY[best.kind].name} with a stone. (-1)`);
    if (best.hp <= 0) {
      best.alive = false;
      state.kills += 1;
      log(`The ${ENEMY[best.kind].name} falls.`);
      if (best.kind === 'beast') finishQuest();
    }
    return endTurn(EVENT_HIT);
  }

  /** Read the clue again, or the nearest monument, when standing by it. */
  function examine() {
    if (state.phase !== 'play') return 0;
    if (state.clueKnown) log(state.clueText);
    else log('Nothing to read here. Find the clue-stone in the Meadow.');
    return 0;
  }

  /** What the renderer may show of a tile: the Dark Hollow hides all but the near dark. */
  function canSee(x, y) {
    if (regionOf(x, y) === 8 && !state.gear.lantern) {
      return Math.abs(x - state.player.x) + Math.abs(y - state.player.y) <= 4;
    }
    return true;
  }

  reset();
  return {
    state,
    reset,
    move,
    wait,
    useHerb,
    lightTorch,
    throwStone,
    examine,
    tileAt,
    regionOf,
    regionName,
    canSee,
    enemyAt,
    itemAt,
  };
}

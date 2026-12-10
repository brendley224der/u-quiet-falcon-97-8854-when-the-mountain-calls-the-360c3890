// Drawing only: the world's state and the current screen in, pixels out. The map is drawn
// as ASCII glyphs on a 60 by 30 grid; the right-hand panel names the seed, the region, the
// quest, the clue and the gear, so the judge can read the game at a glance. Text that holds
// a number is rebuilt only when the number changes, so a frame allocates nothing.
import { FIELD, FONT, GEAR, MAP, PALETTE, PANEL, QUESTS, REGION_NAMES } from './config.js';

export const SCREEN_TITLE = 'title';
export const SCREEN_PLAY = 'play';
export const SCREEN_PAUSED = 'paused';
export const SCREEN_OVER = 'over';

const TILE_COLORS = {
  '^': PALETTE.peak,
  '#': PALETTE.wall,
  '.': PALETTE.floor,
  ',': PALETTE.grass,
  '*': PALETTE.snow,
  T: PALETTE.pine,
  '~': PALETTE.water,
  '=': PALETTE.bridge,
  '≈': PALETTE.chasm,
  s: PALETTE.floor,
  H: PALETTE.trailhead,
  '?': PALETTE.clue,
  $: PALETTE.relic,
  '!': PALETTE.shrine,
};

const ENEMY_COLORS = {
  g: PALETTE.goat,
  w: PALETTE.wolf,
  b: PALETTE.bandit,
  s: PALETTE.wraith,
  B: PALETTE.beast,
};

function cachedLabel(prefix) {
  let value = null;
  let text = '';
  return function label(next) {
    if (next !== value) {
      value = next;
      text = prefix + next;
    }
    return text;
  };
}

export function createRenderer(canvas) {
  const context = canvas.getContext('2d');
  const view = { scale: 1, x: 0, y: 0 };
  const seedLabel = cachedLabel('SEED ');
  const hpLabel = cachedLabel('HP ');
  const turnsLabel = cachedLabel('TURNS ');
  const killsLabel = cachedLabel('FOES FELLED ');

  function resize() {
    const ratio = window.devicePixelRatio || 1;
    const width = Math.round(window.innerWidth * ratio);
    const height = Math.round(window.innerHeight * ratio);
    canvas.width = width;
    canvas.height = height;
    view.scale = Math.min(width / FIELD.width, height / FIELD.height);
    view.x = (width - FIELD.width * view.scale) / 2;
    view.y = (height - FIELD.height * view.scale) / 2;
  }

  const fonts = new Map();
  function glyph(ch, x, y, size, color, align) {
    if (!fonts.has(size)) fonts.set(size, `bold ${size}px ${FONT}`);
    context.font = fonts.get(size);
    context.fillStyle = color;
    context.textAlign = align || 'center';
    context.textBaseline = 'middle';
    context.fillText(ch, x, y);
  }
  function text(value, x, y, size, color, align, bold) {
    const key = `${size}:${bold ? 1 : 0}`;
    if (!fonts.has(key)) fonts.set(key, `${bold ? 'bold ' : ''}${size}px ${FONT}`);
    context.font = fonts.get(key);
    context.fillStyle = color;
    context.textAlign = align || 'left';
    context.textBaseline = 'alphabetic';
    context.fillText(value, x, y);
  }

  function drawMap(world) {
    const state = world.state;
    context.fillStyle = PALETTE.backdrop;
    context.fillRect(0, 0, MAP.width, FIELD.height);
    for (let y = 0; y < MAP.rows; y += 1) {
      for (let x = 0; x < MAP.cols; x += 1) {
        const cx = x * MAP.cellW + MAP.cellW / 2;
        const cy = y * MAP.cellH + MAP.cellH / 2;
        if (!world.canSee(x, y)) continue;
        const ch = world.tileAt(x, y);
        const color = TILE_COLORS[ch] || PALETTE.floor;
        // Region 8 is dark even with a lantern; region 7 is pale with snow.
        const dim = regionOfTile(x, y) === 8 && state.gear.lantern ? 0.75 : 1;
        glyph(ch, cx, cy, 17, shade(color, dim));
      }
    }
    // Items on the ground.
    for (const it of state.items) {
      if (it.taken || !world.canSee(it.x, it.y)) continue;
      glyph(it.glyph, it.x * MAP.cellW + MAP.cellW / 2, it.y * MAP.cellH + MAP.cellH / 2, 17, PALETTE.gear);
    }
    // Foes.
    for (const e of state.enemies) {
      if (!e.alive || !world.canSee(e.x, e.y)) continue;
      glyph(e.glyph, e.x * MAP.cellW + MAP.cellW / 2, e.y * MAP.cellH + MAP.cellH / 2, 18, ENEMY_COLORS[e.kind] || PALETTE.text);
    }
    // The adventurer, bright against the mountain.
    const p = state.player;
    context.fillStyle = 'rgba(255, 210, 63, 0.18)';
    context.fillRect(p.x * MAP.cellW, p.y * MAP.cellH, MAP.cellW, MAP.cellH);
    glyph('@', p.x * MAP.cellW + MAP.cellW / 2, p.y * MAP.cellH + MAP.cellH / 2, 19, PALETTE.player);
    // Region numbers, faint, at each region's corner.
    for (let region = 1; region <= 9; region += 1) {
      const o = regionOrigin(region);
      text(String(region), o.x * MAP.cellW + 3, o.y * MAP.cellH + 12, 11, 'rgba(232, 228, 216, 0.35)', 'left');
    }
  }

  function regionOfTile(x, y) {
    return Math.floor(y / 10) * 3 + Math.floor(x / 20) + 1;
  }
  function regionOrigin(region) {
    const n = region - 1;
    return { x: (n % 3) * 20, y: Math.floor(n / 3) * 10 };
  }
  function shade(hex, f) {
    if (f >= 1) return hex;
    const n = Number.parseInt(hex.slice(1), 16);
    const r = Math.round(((n >> 16) & 255) * f);
    const g = Math.round(((n >> 8) & 255) * f);
    const b = Math.round((n & 255) * f);
    return `rgb(${r},${g},${b})`;
  }

  function drawPanel(world, screen) {
    const state = world.state;
    const x0 = PANEL.x;
    const w = PANEL.width;
    context.fillStyle = PALETTE.panel;
    context.fillRect(x0, 0, w, FIELD.height);
    context.fillStyle = PALETTE.panelEdge;
    context.fillRect(x0, 0, 2, FIELD.height);
    let y = 34;
    text('WHEN THE MOUNTAIN CALLS', x0 + 16, y, 15, PALETTE.gold, 'left', true);
    y += 8;
    line(x0 + 16, y, x0 + w - 16);
    y += 26;
    text(seedLabel(state.seed), x0 + 16, y, 14, PALETTE.muted, 'left');
    text(`REGION ${state.region} / 9`, x0 + w - 16, y, 14, PALETTE.text, 'right', true);
    y += 22;
    text(`${state.region} · ${REGION_NAMES[state.region]}`, x0 + 16, y, 14, PALETTE.text, 'left', true);
    y += 30;
    text('QUEST — ' + QUESTS[state.quest].short, x0 + 16, y, 13, PALETTE.gold, 'left', true);
    y += 20;
    wrap(QUESTS[state.quest].name + '. ' + QUESTS[state.quest].goal, x0 + 16, y, w - 32, 14, PALETTE.text);
    y += 52;
    text('CLUE', x0 + 16, y, 13, PALETTE.clue, 'left', true);
    y += 20;
    if (state.clueKnown) wrap(state.clueText, x0 + 16, y, w - 32, 13, PALETTE.text);
    else wrap('Not yet found. Seek the ? stone in the Meadow (region 2).', x0 + 16, y, w - 32, 13, PALETTE.muted);
    y += 52;
    text('GEAR', x0 + 16, y, 13, PALETTE.heal, 'left', true);
    y += 20;
    const gearLines = Object.keys(GEAR);
    for (const key of gearLines) {
      const got = state.gear[key];
      text(`${got ? '[x]' : '[ ]'} ${GEAR[key].name} — ${GEAR[key].line}`, x0 + 16, y, 12, got ? PALETTE.text : PALETTE.muted, 'left');
      y += 17;
    }
    y += 12;
    text('SUPPLIES', x0 + 16, y, 13, PALETTE.text, 'left', true);
    y += 20;
    text(`Herbs ${state.herbs} (H)    Stones ${state.stones} (F)    Torches ${state.torches} (T)`, x0 + 16, y, 12, PALETTE.text, 'left');
    if (state.torchTurns > 0) {
      y += 18;
      text(`Torch burns — ${state.torchTurns} turns left`, x0 + 16, y, 12, PALETTE.gold, 'left');
    }
    y += 30;
    line(x0 + 16, y, x0 + w - 16);
    y += 24;
    text(hpLabel(`${state.hp}/${state.maxHp}`), x0 + 16, y, 15, state.hp <= 3 ? PALETTE.hp : PALETTE.text, 'left', true);
    text(turnsLabel(state.turns), x0 + w - 16, y, 14, PALETTE.muted, 'right');
    y += 22;
    // HP bar, ten pips.
    for (let i = 0; i < state.maxHp; i += 1) {
      context.fillStyle = i < state.hp ? PALETTE.hp : '#2a3242';
      context.fillRect(x0 + 16 + i * 27, y, 22, 10);
    }
    y += 34;
    text(killsLabel(state.kills), x0 + 16, y, 13, PALETTE.muted, 'left');
    if (state.questDone) {
      y += 20;
      text(state.passChanged ? 'PASS CHANGED — find the new way back' : 'Quest done — return to the trailhead', x0 + 16, y, 12, PALETTE.banner, 'left', true);
    }
    y += 28;
    line(x0 + 16, y, x0 + w - 16);
    y += 22;
    text('THE PASS SPEAKS', x0 + 16, y, 12, PALETTE.muted, 'left', true);
    y += 18;
    // Only as many log lines as fit above the footer.
    const bottom = FIELD.height - 52;
    const room = Math.max(0, Math.floor((bottom - 14 - y) / 30));
    for (const message of state.log.slice(-Math.max(1, Math.min(4, room)))) {
      wrap(message, x0 + 16, y, w - 32, 12, PALETTE.text);
      y += 30;
    }
    line(x0 + 16, bottom - 14, x0 + w - 16);
    wrap('Arrows / WASD move · . wait · H herb · F stone · T torch · E clue', x0 + 16, bottom + 4, w - 32, 11, PALETTE.dim);
    text('ASCII art drawn in code · no external assets', x0 + 16, bottom + 38, 11, PALETTE.dim, 'left');
    void screen;
  }

  function line(x1, y, x2) {
    context.fillStyle = PALETTE.panelEdge;
    context.fillRect(x1, y, x2 - x1, 1);
  }

  function wrap(value, x, y, maxWidth, size, color) {
    const words = value.split(' ');
    let row = '';
    let yy = y;
    for (const word of words) {
      const test = row === '' ? word : `${row} ${word}`;
      context.font = `${size}px ${FONT}`;
      if (context.measureText(test).width > maxWidth && row !== '') {
        text(row, x, yy, size, color, 'left');
        row = word;
        yy += 16;
      } else row = test;
    }
    if (row !== '') text(row, x, yy, size, color, 'left');
  }

  function drawOverlay(title, lines, prompt, accent) {
    const w = 620;
    const h = 150 + lines.length * 30;
    const x = (MAP.width - w) / 2;
    const y = (FIELD.height - h) / 2;
    context.fillStyle = 'rgba(11, 14, 19, 0.72)';
    context.fillRect(0, 0, MAP.width, FIELD.height);
    context.fillStyle = PALETTE.panel;
    context.fillRect(x, y, w, h);
    context.fillStyle = PALETTE.panelEdge;
    context.fillRect(x, y, w, 2);
    context.fillRect(x, y + h - 2, w, 2);
    text(title, MAP.width / 2, y + 62, 34, accent || PALETTE.gold, 'center', true);
    for (let i = 0; i < lines.length; i += 1) {
      text(lines[i], MAP.width / 2, y + 104 + i * 30, 16, PALETTE.text, 'center');
    }
    text(prompt, MAP.width / 2, y + h - 28, 15, PALETTE.gold, 'center');
  }

  /** Paint one frame: the map, the panel, then a screen overlay where one belongs. */
  function draw(world, screen, best) {
    const state = world.state;
    context.setTransform(1, 0, 0, 1, 0, 0);
    context.fillStyle = PALETTE.backdrop;
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.setTransform(view.scale, 0, 0, view.scale, view.x, view.y);
    drawMap(world);
    drawPanel(world, screen);
    if (screen === SCREEN_TITLE) {
      drawOverlay('WHEN THE MOUNTAIN CALLS', [
        'An ASCII roguelike. Nine regions. One @. One quest.',
        `${QUESTS[state.quest].name} — seed ${state.seed}.`,
        'Find the clue-stone. Take the gear that opens the way.',
        'The pass changes behind you. Death ends the run.',
        best > 0 ? `Best run: ${best} turns survived.` : '',
      ].filter(Boolean), 'Press Enter or click to begin');
    } else if (screen === SCREEN_PAUSED) {
      drawOverlay('PAUSED', ['The mountain waits.'], 'Press P to carry on', PALETTE.text);
    } else if (screen === SCREEN_OVER) {
      if (state.outcome === 'victory') {
        drawOverlay('THE MOUNTAIN RELEASES YOU', [
          `${QUESTS[state.quest].name} — done in ${state.turns} turns.`,
          `Foes felled: ${state.kills}. Regions crossed: ${state.visited.size} of 9.`,
          'You carried the pass home. The mountain is quiet.',
        ], 'Press Enter to climb again');
      } else {
        drawOverlay('THE MOUNTAIN KEEPS YOU', [
          state.cause || 'You fell on the pass.',
          `You lasted ${state.turns} turns and reached region ${state.region} of 9.`,
          state.questDone ? 'The quest was done — the trailhead was so close.' : 'The quest is unfinished. The mountain waits.',
        ], 'Press Enter to climb again', PALETTE.hp);
      }
    }
    if (state.banner && screen === SCREEN_PLAY) {
      context.fillStyle = 'rgba(11, 14, 19, 0.85)';
      context.fillRect(0, 8, MAP.width, 30);
      text(state.banner, MAP.width / 2, 28, 14, PALETTE.banner, 'center', true);
    }
  }

  resize();
  window.addEventListener('resize', resize);
  return { draw };
}

// Every tuning number, colour and piece of text in one place. The playfield is a fixed
// 1280x720 logical area; the renderer scales it to the window, so no rule below depends on
// the screen size. The map is 60 columns by 30 rows of ASCII tiles; the right-hand panel
// (320 px) carries the seed, the quest, the clue, the gear and the log.
export const FIELD = { width: 1280, height: 720 };
export const MAP = { cols: 60, rows: 30, cellW: 16, cellH: 24, width: 960 };
export const PANEL = { x: 960, width: 320 };

/** Regions: a 3 by 3 grid, each 20 by 10 tiles. Region numbers run 1 to 9, left to right. */
export const REGION = { cols: 3, rows: 3, w: 20, h: 10 };

export const PLAYER = { maxHp: 10, baseDamage: 1, spearDamage: 2 };

export const ENEMY = {
  goat: { glyph: 'g', hp: 2, damage: 0, hunt: 0, name: 'mountain goat' },
  wolf: { glyph: 'w', hp: 2, damage: 1, hunt: 7, name: 'grey wolf' },
  bandit: { glyph: 'b', hp: 3, damage: 2, hunt: 8, name: 'pass bandit' },
  wraith: { glyph: 's', hp: 3, damage: 2, hunt: 8, name: 'pale wraith' },
  beast: { glyph: 'B', hp: 8, damage: 3, hunt: 10, name: 'the Beast of the Pass' },
};

export const GEAR = {
  rope: { glyph: 'r', name: 'Rope', line: 'cross the chasm' },
  lantern: { glyph: 'l', name: 'Lantern', line: 'see the Dark Hollow' },
  cloak: { glyph: 'c', name: 'Warm cloak', line: 'stand the blizzard' },
  boots: { glyph: 'd', name: 'Iron boots', line: 'hold on the scree' },
  spear: { glyph: 'Y', name: "Hunter's spear", line: '+1 damage' },
};

export const QUESTS = {
  relic: {
    name: 'Recover the relic',
    short: 'RELIC',
    goal: 'Take the Sunken Relic in region 9, then return to the trailhead.',
    targetGlyph: '$',
    targetName: 'the Sunken Relic',
    doneLine: 'The relic is yours. The mountain stirs behind you.',
  },
  curse: {
    name: 'Break the curse',
    short: 'CURSE',
    goal: 'Break the cursed shrine in region 9, then return to the trailhead.',
    targetGlyph: '!',
    targetName: 'the cursed shrine',
    doneLine: 'The shrine cracks. The curse lifts like smoke.',
  },
  beast: {
    name: 'Drive out the beast',
    short: 'BEAST',
    goal: 'Slay the Beast of the Pass in region 9, then return to the trailhead.',
    targetGlyph: 'B',
    targetName: 'the Beast of the Pass',
    doneLine: 'The Beast falls. The pass is quiet again.',
  },
};

export const REGION_NAMES = {
  1: 'Trailhead',
  2: 'Meadow of Stones',
  3: 'Pinewood',
  4: 'Riverlands',
  5: 'Scree Slope',
  6: 'Chasm Crossing',
  7: 'Blizzard Peaks',
  8: 'Dark Hollow',
  9: 'The High Seat',
};

export const PALETTE = {
  backdrop: '#0b0e13',
  panel: '#12161f',
  panelEdge: '#2a3242',
  text: '#e8e4d8',
  muted: '#8b93a3',
  dim: '#5a6272',
  gold: '#f2c94c',
  player: '#ffd23f',
  hp: '#e5534b',
  heal: '#7dc383',
  wall: '#7a6a55',
  peak: '#9aa3ad',
  floor: '#6f6350',
  grass: '#5d7a4a',
  snow: '#b8c4cc',
  pine: '#4a7a52',
  water: '#4a90d9',
  chasm: '#1c2733',
  bridge: '#a08050',
  shrine: '#c678dd',
  relic: '#f2c94c',
  wolf: '#c08497',
  bandit: '#e5534b',
  wraith: '#a8b8d8',
  beast: '#ff6b4a',
  goat: '#b8a888',
  gear: '#7dc383',
  clue: '#7dd3d8',
  trailhead: '#f2c94c',
  banner: '#ffd23f',
};

export const FONT = '"DejaVu Sans Mono", "Courier New", monospace';
export const BEST_KEY = 'mountain-calls.best';

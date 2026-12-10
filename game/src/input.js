// Keyboard and pointer input. Arrow keys and WASD move one tile a turn; one-shot presses
// (confirm, pause, herb, torch, stone, examine, wait) are queued as bit flags and taken once
// by the loop, so a press between two frames is never lost and never counted twice. A mouse
// click on an adjacent tile moves (or attacks) there; a click on a foe within four tiles
// throws a stone at it.
export const ACTION_CONFIRM = 1;
export const ACTION_PAUSE = 2;
export const ACTION_HERB = 4;
export const ACTION_TORCH = 8;
export const ACTION_STONE = 16;
export const ACTION_EXAMINE = 32;
export const ACTION_WAIT = 64;

const UP = new Set(['ArrowUp', 'KeyW']);
const DOWN = new Set(['ArrowDown', 'KeyS']);
const LEFT = new Set(['ArrowLeft', 'KeyA']);
const RIGHT = new Set(['ArrowRight', 'KeyD']);
const CONFIRM = new Set(['Space', 'Enter']);
const PAUSE = new Set(['KeyP', 'Escape']);

export function createInput(canvas, onTileClick) {
  let up = false;
  let down = false;
  let left = false;
  let right = false;
  let actions = 0;
  let queuedMove = null;

  window.addEventListener('keydown', (event) => {
    if (UP.has(event.code)) up = true;
    else if (DOWN.has(event.code)) down = true;
    else if (LEFT.has(event.code)) left = true;
    else if (RIGHT.has(event.code)) right = true;
    else if (CONFIRM.has(event.code)) {
      if (!event.repeat) actions |= ACTION_CONFIRM;
    } else if (PAUSE.has(event.code)) {
      if (!event.repeat) actions |= ACTION_PAUSE;
    } else if (event.code === 'KeyH') {
      if (!event.repeat) actions |= ACTION_HERB;
    } else if (event.code === 'KeyT') {
      if (!event.repeat) actions |= ACTION_TORCH;
    } else if (event.code === 'KeyF') {
      if (!event.repeat) actions |= ACTION_STONE;
    } else if (event.code === 'KeyE') {
      if (!event.repeat) actions |= ACTION_EXAMINE;
    } else if (event.code === 'Period') {
      if (!event.repeat) actions |= ACTION_WAIT;
    } else return;
    event.preventDefault();
  });
  window.addEventListener('keyup', (event) => {
    if (UP.has(event.code)) up = false;
    else if (DOWN.has(event.code)) down = false;
    else if (LEFT.has(event.code)) left = false;
    else if (RIGHT.has(event.code)) right = false;
  });
  window.addEventListener('blur', () => {
    up = false;
    down = false;
    left = false;
    right = false;
  });
  canvas.addEventListener('pointerdown', (event) => {
    const rect = canvas.getBoundingClientRect();
    const scaleX = canvas.width / rect.width;
    const scaleY = canvas.height / rect.height;
    const px = (event.clientX - rect.left) * scaleX;
    const py = (event.clientY - rect.top) * scaleY;
    onTileClick(px, py);
  });

  return {
    /** The held steering direction, -1/0/1 on each axis (diagonals move one axis at a time). */
    direction() {
      const dx = (right ? 1 : 0) - (left ? 1 : 0);
      const dy = (down ? 1 : 0) - (up ? 1 : 0);
      return { dx, dy };
    },
    /** The one-shot presses since the last call, as ACTION_* flags. */
    takeActions() {
      const taken = actions;
      actions = 0;
      return taken;
    },
    queueMove(dx, dy) {
      queuedMove = { dx, dy };
    },
    takeQueuedMove() {
      const taken = queuedMove;
      queuedMove = null;
      return taken;
    },
  };
}

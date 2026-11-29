// Keyboard and pointer input for TUMBLEWORKS.
// Held keys give a steering direction; one-shot presses (pause, gravity, bomb...) are
// queued as bit flags and taken once per UPDATE — cleared after each update, never per
// render frame, so a slow frame that runs two updates can never double-consume a press.
export const ACTION_PAUSE = 1;
export const ACTION_GRAVITY = 2;
export const ACTION_BOMB = 4;
export const ACTION_SHAKE = 8;
export const ACTION_SLOWMO = 16;
export const ACTION_RESET = 32;
export const ACTION_RUN_BALL = 64;
export const ACTION_UNDO = 128;

const LEFT = new Set(['ArrowLeft', 'KeyA']);
const RIGHT = new Set(['ArrowRight', 'KeyD']);
const CONFIRM = new Set(['Space', 'Enter']);

export function createInput(target) {
  let left = false;
  let right = false;
  let actions = 0;
  let mouse = { x: 0, y: 0, down: false, downX: 0, downY: 0, moved: false };
  let toolKey = null;

  function keydown(event) {
    if (LEFT.has(event.code)) { left = true; event.preventDefault(); return; }
    if (RIGHT.has(event.code)) { right = true; event.preventDefault(); return; }
    if (CONFIRM.has(event.code)) {
      if (!event.repeat) actions |= ACTION_PAUSE;
      event.preventDefault();
      return;
    }
    if (event.code === 'KeyG' && !event.repeat) actions |= ACTION_GRAVITY;
    else if (event.code === 'KeyE' && !event.repeat) actions |= ACTION_BOMB;
    else if (event.code === 'KeyQ' && !event.repeat) actions |= ACTION_SHAKE;
    else if (event.code === 'KeyS' && !event.repeat) actions |= ACTION_SLOWMO;
    else if (event.code === 'KeyR' && !event.repeat) actions |= ACTION_RESET;
    else if (event.code === 'KeyB' && !event.repeat) actions |= ACTION_RUN_BALL;
    // Ctrl+Z (or Cmd+Z on a Mac) undoes the last placement. It is a one-shot
    // action like the rest, and it must not reach the browser, which would undo
    // the page's own text instead — hence the preventDefault.
    else if (event.code === 'KeyZ' && (event.ctrlKey || event.metaKey) && !event.repeat) {
      actions |= ACTION_UNDO;
      event.preventDefault();
    }
    else if (/^Digit[0-9]$/.test(event.code)) toolKey = event.code;
    else if (event.code === 'Escape') actions |= ACTION_PAUSE;
  }
  function keyup(event) {
    if (LEFT.has(event.code)) left = false;
    if (RIGHT.has(event.code)) right = false;
  }
  function pos(event) {
    const rect = target.getBoundingClientRect();
    const scaleX = 1280 / rect.width;
    const scaleY = 720 / rect.height;
    return { x: (event.clientX - rect.left) * scaleX, y: (event.clientY - rect.top) * scaleY };
  }
  function pointerdown(event) {
    const p = pos(event);
    mouse = { x: p.x, y: p.y, down: true, downX: p.x, downY: p.y };
    target.setPointerCapture?.(event.pointerId);
  }
  function pointermove(event) {
    const p = pos(event);
    mouse.x = p.x;
    mouse.y = p.y;
    // The blast preview (and only it) needs to know the cursor has really
    // been somewhere: until the first move the pointer sits at (0, 0), the
    // top-left corner, where a preview ring would be a confusing smudge.
    mouse.moved = true;
  }
  function pointerup() {
    mouse.down = false;
  }

  window.addEventListener('keydown', keydown);
  window.addEventListener('keyup', keyup);
  target.addEventListener('pointerdown', pointerdown);
  target.addEventListener('pointermove', pointermove);
  target.addEventListener('pointerup', pointerup);
  target.addEventListener('pointercancel', pointerup);

  return {
    get left() { return left; },
    get right() { return right; },
    get mouse() { return mouse; },
    takeActions() {
      const a = actions;
      actions = 0;
      return a;
    },
    takeToolKey() {
      const k = toolKey;
      toolKey = null;
      return k;
    },
    // Called after every fixed-step update so a press is consumed exactly once.
    endFrame() { actions = 0; },
    destroy() {
      window.removeEventListener('keydown', keydown);
      window.removeEventListener('keyup', keyup);
    },
  };
}

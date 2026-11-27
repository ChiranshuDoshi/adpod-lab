// Moves focus with the arrow keys, the way a TV remote does. The next target is the
// nearest focusable element in the pressed direction.
const DIRECTIONS = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
const center = (r) => [r.left + r.width / 2, r.top + r.height / 2];

/** Index of the best rectangle to move to, or -1. Pure, so it can be tested. */
export function nearest(from, rects, [dx, dy]) {
  const [x, y] = center(from);
  let best = -1;
  let bestCost = Infinity;
  rects.forEach((rect, i) => {
    const [cx, cy] = center(rect);
    const along = (cx - x) * dx + (cy - y) * dy;
    const across = Math.abs((cx - x) * dy) + Math.abs((cy - y) * dx);
    if (along <= 4) return;
    const cost = along + 2.5 * across; // Straight ahead beats close but diagonal.
    if (cost < bestCost) [best, bestCost] = [i, cost];
  });
  return best;
}

export function enableRemote({ onPlayPause, onBack }) {
  addEventListener('keydown', (event) => {
    if (event.key === 'MediaPlayPause') return onPlayPause();
    if (event.key === 'Escape' || event.key === 'GoBack') return onBack();
    const direction = DIRECTIONS[event.key];
    if (!direction || (event.target.matches?.('input') && direction[0])) return undefined;
    const items = [...document.querySelectorAll('button:not(:disabled), a[href], input')].filter((el) => el.offsetParent);
    const current = document.activeElement;
    if (!items.includes(current)) {
      items[0]?.focus();
    } else {
      const others = items.filter((el) => el !== current);
      others[nearest(current.getBoundingClientRect(), others.map((el) => el.getBoundingClientRect()), direction)]?.focus();
    }
    event.preventDefault();
    return undefined;
  });
}

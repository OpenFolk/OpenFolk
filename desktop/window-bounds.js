// Where the window may open: a stored position on a display that is gone (an unplugged second screen) would put it
// out of sight, and Electron does not move a window with explicit coordinates onto a visible display.

// Visible part of the top edge (the title bar) that is enough to grab the window and move it
const MIN_VISIBLE_W = 100;
const MIN_VISIBLE_H = 50;

const overlap = (a0, a1, b0, b1) => Math.max(0, Math.min(a1, b1) - Math.max(a0, b0));

/**
 * The bounds to open or keep the window with. `bounds` is what was stored (x and y may be missing), `displays` the work
 * areas of the displays there are now, `primary` the work area of the primary one. Keeps the bounds if their title bar
 * region lies on a display; otherwise drops the position (centred on the primary display) and shrinks the size to it.
 * @param {{ x?: number, y?: number, width: number, height: number }} bounds
 * @param {{ x: number, y: number, width: number, height: number }[]} displays
 * @param {{ x: number, y: number, width: number, height: number }} primary
 */
function visibleBounds(bounds, displays, primary) {
    const { x, y, width, height } = bounds;
    if (typeof x !== 'number' || typeof y !== 'number') return { width, height };
    const bar = Math.min(MIN_VISIBLE_H, height);
    const onScreen = displays.some((d) =>
        overlap(x, x + width, d.x, d.x + d.width) >= Math.min(MIN_VISIBLE_W, width) &&
        overlap(y, y + bar, d.y, d.y + d.height) >= bar);
    if (onScreen) return { x, y, width, height };
    const w = Math.min(width, primary.width);
    const h = Math.min(height, primary.height);
    return {
        x: primary.x + Math.round((primary.width - w) / 2),
        y: primary.y + Math.round((primary.height - h) / 2),
        width: w,
        height: h,
    };
}

module.exports = { visibleBounds };

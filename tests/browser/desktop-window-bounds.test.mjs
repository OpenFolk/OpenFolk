// Where the desktop app's window opens (desktop/window-bounds.js): a position stored on a display that is gone, e.g. an
// unplugged second screen, must not put the window out of sight. No browser and no Electron are needed here.
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const { visibleBounds } = createRequire(import.meta.url)(path.join(ROOT, 'desktop', 'window-bounds.js'));

export default async function ({ check }) {
    const main = { x: 0, y: 0, width: 1920, height: 1040 };
    const right = { x: 1920, y: 0, width: 2560, height: 1400 };

    const kept = visibleBounds({ x: 2200, y: 100, width: 1100, height: 800 }, [main, right], main);
    check('window: a position on an existing second display stays', kept.x === 2200 && kept.y === 100 && kept.width === 1100, kept);

    const gone = visibleBounds({ x: 2200, y: 100, width: 1100, height: 800 }, [main], main);
    check('window: on a display that is gone it is centred on the primary one', gone.x === 410 && gone.y === 120 && gone.width === 1100 && gone.height === 800, gone);

    const big = visibleBounds({ x: 2000, y: 0, width: 2500, height: 1400 }, [main], main);
    check('window: larger than the primary display it shrinks to it', big.x === 0 && big.y === 0 && big.width === 1920 && big.height === 1040, big);

    const edge = visibleBounds({ x: 1860, y: 100, width: 1100, height: 800 }, [main], main);
    check('window: only a sliver of the title bar on screen is not enough', edge.x === 410, edge);

    const grab = visibleBounds({ x: 1700, y: 100, width: 1100, height: 800 }, [main], main);
    check('window: partly off screen with enough title bar to grab it stays', grab.x === 1700, grab);

    const above = visibleBounds({ x: 100, y: -500, width: 1100, height: 800 }, [main], main);
    check('window: a title bar above the top of the display moves it back', above.y === 120, above);

    const fresh = visibleBounds({ width: 1100, height: 800 }, [main], main);
    check('window: without a stored position the system places it', fresh.x === undefined && fresh.y === undefined && fresh.width === 1100, fresh);
}

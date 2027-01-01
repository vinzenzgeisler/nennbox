/** Drag distance (px) past which a release closes the sheet. */
export const CLOSE_DISTANCE = 96;
/** Release speed (px/ms) that closes after a short flick. */
export const CLOSE_VELOCITY = 0.5;
const MIN_FLICK_DISTANCE = 24;

/** Decides whether a finished downward drag closes the sheet or springs back. */
export function shouldCloseSheet(distance: number, velocity: number): boolean {
  if (distance >= CLOSE_DISTANCE) return true;
  return distance >= MIN_FLICK_DISTANCE && velocity >= CLOSE_VELOCITY;
}

/** Upward pull is damped, downward follows the finger 1:1. */
export function sheetOffset(delta: number): number {
  return delta >= 0 ? delta : delta * 0.15;
}

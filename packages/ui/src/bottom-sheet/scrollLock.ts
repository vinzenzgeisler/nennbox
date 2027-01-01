/**
 * Body scroll lock shared by all open sheets (reference counted). Plain
 * `overflow: hidden` does not stop background scrolling on iOS Safari, so the
 * body is pinned with `position: fixed` and the scroll position is restored on
 * release.
 */
let locks = 0;
let saved: { y: number; style: Partial<CSSStyleDeclaration> } | null = null;

export function lockBodyScroll(): () => void {
  const body = document.body;
  if (locks++ === 0) {
    const y = window.scrollY;
    saved = {
      y,
      style: {
        position: body.style.position,
        top: body.style.top,
        left: body.style.left,
        right: body.style.right,
        width: body.style.width,
        overflow: body.style.overflow,
      },
    };
    body.style.position = 'fixed';
    body.style.top = `-${y}px`;
    body.style.left = '0';
    body.style.right = '0';
    body.style.width = '100%';
    body.style.overflow = 'hidden';
  }
  let released = false;
  return () => {
    if (released) return;
    released = true;
    if (--locks > 0 || !saved) return;
    Object.assign(body.style, saved.style);
    window.scrollTo(0, saved.y);
    saved = null;
  };
}

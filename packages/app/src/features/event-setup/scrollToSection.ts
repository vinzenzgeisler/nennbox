/**
 * Scrolls only the content area (the one scroll container of the shell) to a section; the page,
 * the menu and the header stay where they are. No id scrolls the content area back to the top.
 */
export function scrollToSection(id: string | undefined): void {
  const section = id ? document.getElementById(id) : null;
  const container = document.querySelector('.nb-admin-workspace-main');
  if (!container) {
    section?.scrollIntoView();
    return;
  }
  const top = section
    ? section.getBoundingClientRect().top -
      container.getBoundingClientRect().top +
      container.scrollTop -
      16
    : 0;
  const quiet = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  container.scrollTo?.({
    top: Math.max(0, top),
    behavior: quiet ? 'auto' : 'smooth',
  });
}

/** Above this many entries a bulk action asks once more, naming the number. */
export const largeSelection = 20;

/** `true` when the action may go ahead: a small selection, or the person confirmed the count. */
export function confirmLargeSelection(count: number, action: string): boolean {
  return (
    count <= largeSelection ||
    window.confirm(`${action} für ${count} Nennungen auf einmal?`)
  );
}

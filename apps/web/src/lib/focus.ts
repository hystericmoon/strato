/**
 * After an item is removed from a list, the focused control disappears and focus would fall back to
 * <body>. Move it to the neighbouring item's open control (or <main>) so keyboard users keep their place.
 */
export function focusAfterRemoval(neighborId: string | undefined): void {
  window.setTimeout(() => {
    const target = neighborId
      ? document.querySelector<HTMLElement>(`[data-item-open="${CSS.escape(neighborId)}"]`)
      : null;
    (target ?? document.getElementById('main-content'))?.focus();
  }, 0);
}

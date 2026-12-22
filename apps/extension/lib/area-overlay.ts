/**
 * The selection overlay, injected with `scripting.executeScript({ func })`. The function is
 * serialised on its own, so it must not reference anything outside its body.
 *
 * Resolves (once the overlay is off screen) with the selection, null when cancelled, or
 * 'busy' when an overlay is already up.
 */
export function selectAreaOverlay(
  timeoutMs: number,
): Promise<{ rect: { x: number; y: number; width: number; height: number }; dpr: number; viewport: { width: number; height: number } } | null | 'busy'> {
  type Box = { x: number; y: number; width: number; height: number };
  const flag = window as unknown as { __stratoArea?: boolean };
  if (flag.__stratoArea) return Promise.resolve('busy');
  flag.__stratoArea = true;

  return new Promise((resolve) => {
    const INSTRUCTIONS = 'Drag to select. Click to pick an element. Enter for the whole view. Esc to cancel.';
    const host = document.createElement('div');
    host.setAttribute('data-strato-overlay', '');
    host.setAttribute('popover', 'manual');
    host.style.cssText =
      'all:initial;position:fixed;inset:0;width:100%;height:100%;margin:0;padding:0;border:0;background:transparent;overflow:hidden;z-index:2147483647;display:block';
    const root = host.attachShadow({ mode: 'closed' });
    root.innerHTML = `
      <style>
        .surface { position: fixed; inset: 0; cursor: crosshair; touch-action: none; user-select: none; background: rgba(0,0,0,.4); outline: none; }
        .surface.has-box { background: transparent; }
        .box { position: fixed; box-sizing: border-box; pointer-events: none; border: 2px solid #fff; outline: 1px solid #000; box-shadow: 0 0 0 100vmax rgba(0,0,0,.4); }
        .box.hover { border-style: dashed; }
        .bar { position: fixed; left: 50%; bottom: 16px; transform: translateX(-50%); box-sizing: border-box; width: max-content; max-width: calc(100% - 24px);
          display: flex; align-items: center; gap: 12px; padding: 6px 6px 6px 14px; border-radius: 10px; background: #17171c; color: #fff;
          border: 1px solid #6b6b76; font: 500 13px/1.45 system-ui, sans-serif; cursor: default; pointer-events: none; }
        .bar.top { bottom: auto; top: 16px; }
        button { flex: none; min-height: 32px; padding: 0 12px; border-radius: 6px; border: 1px solid #8a8a96; background: #2a2a31; color: #fff; font: inherit; cursor: pointer; pointer-events: auto; }
        @media (prefers-reduced-motion: no-preference) { .box.hover { transition: left .08s, top .08s, width .08s, height .08s; } }
      </style>
      <div class="surface" tabindex="-1" role="application"></div>
      <div class="box" hidden></div>
      <div class="bar"><span role="status"></span><button type="button">Cancel</button></div>`;
    const surface = root.querySelector('.surface') as HTMLElement;
    const box = root.querySelector('.box') as HTMLElement;
    const bar = root.querySelector('.bar') as HTMLElement;
    const cancelButton = root.querySelector('button') as HTMLElement;
    surface.setAttribute('aria-label', INSTRUCTIONS);

    let parent: Element = document.documentElement;
    try {
      // Everything outside an open modal dialog is inert, so the overlay has to live inside it.
      parent = document.querySelector('dialog:modal') ?? parent;
    } catch {
      // :modal unsupported
    }
    parent.appendChild(host);
    try {
      host.showPopover();
    } catch {
      host.removeAttribute('popover');
    }
    (bar.firstElementChild as HTMLElement).textContent = INSTRUCTIONS;
    surface.focus({ preventScroll: true });

    let start: { x: number; y: number; id: number } | null = null;
    let dragging = false;
    let onCancelButton = false;
    let done = false;

    const clip = (left: number, top: number, right: number, bottom: number): Box => {
      const x = Math.max(0, Math.min(left, right));
      const y = Math.max(0, Math.min(top, bottom));
      return {
        x,
        y,
        width: Math.max(0, Math.min(innerWidth, Math.max(left, right)) - x),
        height: Math.max(0, Math.min(innerHeight, Math.max(top, bottom)) - y),
      };
    };
    const elementBox = (x: number, y: number): Box | null => {
      let el: Element | undefined = document.elementsFromPoint(x, y).find((e) => e !== host);
      while (el?.shadowRoot) {
        const inner: Element | null = el.shadowRoot.elementFromPoint(x, y);
        if (!inner || inner === el) break;
        el = inner;
      }
      if (!el) return null;
      const r = el.getBoundingClientRect();
      const b = clip(r.left, r.top, r.right, r.bottom);
      return b.width >= 1 && b.height >= 1 ? b : null;
    };
    const draw = (b: Box | null, hover: boolean) => {
      box.hidden = !b;
      surface.classList.toggle('has-box', Boolean(b));
      if (!b) return;
      box.classList.toggle('hover', hover);
      box.style.left = `${b.x}px`;
      box.style.top = `${b.y}px`;
      box.style.width = `${b.width}px`;
      box.style.height = `${b.height}px`;
    };
    const overCancel = (e: PointerEvent) => {
      const r = cancelButton.getBoundingClientRect();
      return e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom;
    };

    const events = [
      'pointerdown', 'pointermove', 'pointerup', 'pointercancel', 'pointerover', 'pointerout', 'mousedown', 'mousemove', 'mouseup',
      'mouseover', 'mouseout', 'click', 'dblclick', 'auxclick', 'contextmenu', 'wheel', 'touchstart', 'touchmove', 'touchend',
      'keydown', 'keypress', 'keyup', 'dragstart', 'selectstart',
    ];

    function finish(picked: Box | null) {
      if (done) return;
      done = true;
      clearTimeout(timer);
      host.remove();
      // With pinch zoom the screenshot shows the visual viewport, not the layout one.
      const vv = window.visualViewport;
      const scale = vv?.scale ?? 1;
      const result = picked && {
        rect: {
          x: (picked.x - (vv?.offsetLeft ?? 0)) * scale,
          y: (picked.y - (vv?.offsetTop ?? 0)) * scale,
          width: picked.width * scale,
          height: picked.height * scale,
        },
        dpr: devicePixelRatio,
        viewport: { width: innerWidth, height: innerHeight },
      };
      let settled = false;
      const settle = () => {
        if (settled) return;
        settled = true;
        // Listeners stay until now so the trailing click / keyup never reaches the page.
        for (const type of events) window.removeEventListener(type, handle, true);
        flag.__stratoArea = false;
        resolve(result);
      };
      // Two frames so the overlay is off screen; the timer covers a tab that stopped painting.
      requestAnimationFrame(() => requestAnimationFrame(settle));
      setTimeout(settle, 500);
    }

    function handle(event: Event) {
      // Only real input counts; a page's own scripted events must not make a selection.
      if (!event.isTrusted) return;
      event.stopImmediatePropagation();
      if (event.cancelable) event.preventDefault();
      if (done) return;
      if (event.type === 'keydown') {
        const { key } = event as KeyboardEvent;
        if (key === 'Escape') finish(null);
        else if (key === 'Enter') finish({ x: 0, y: 0, width: innerWidth, height: innerHeight });
        return;
      }
      if (!event.type.startsWith('pointer')) return;
      const e = event as PointerEvent;
      if (e.type === 'pointerdown') {
        if (!e.isPrimary || e.button !== 0) return;
        onCancelButton = overCancel(e);
        if (onCancelButton) return;
        start = { x: e.clientX, y: e.clientY, id: e.pointerId };
        dragging = false;
      } else if (e.type === 'pointermove') {
        if (start && e.pointerId === start.id) {
          dragging ||= Math.hypot(e.clientX - start.x, e.clientY - start.y) >= 6;
          if (dragging) draw(clip(start.x, start.y, e.clientX, e.clientY), false);
        } else if (!start) {
          draw(overCancel(e) ? null : elementBox(e.clientX, e.clientY), true);
          // Keep the bar out of the way of whatever is being aimed at.
          if (!overCancel(e)) {
            const r = bar.getBoundingClientRect();
            if (e.clientY > r.top - 24 && e.clientY < r.bottom + 24 && e.clientX > r.left && e.clientX < r.right) bar.classList.toggle('top');
          }
        }
      } else if (e.type === 'pointerup') {
        if (onCancelButton) {
          onCancelButton = false;
          if (overCancel(e)) finish(null);
          return;
        }
        if (!start || e.pointerId !== start.id) return;
        dragging ||= Math.hypot(e.clientX - start.x, e.clientY - start.y) >= 6;
        const picked = dragging ? clip(start.x, start.y, e.clientX, e.clientY) : elementBox(e.clientX, e.clientY);
        start = null;
        if (picked && picked.width >= 1 && picked.height >= 1) finish(picked);
        else draw(null, false);
      } else if (e.type === 'pointercancel') {
        start = null;
        draw(null, false);
      }
    }

    for (const type of events) window.addEventListener(type, handle, { capture: true, passive: false });
    const timer = setTimeout(() => finish(null), timeoutMs);
  });
}

import { browser } from 'wxt/browser';
import type { Theme } from './storage';

export function $<T extends HTMLElement>(id: string): T {
  const el = document.getElementById(id);
  if (!el) throw new Error(`Missing #${id}`);
  return el as T;
}

/** Mirrors the shared tokens.css contract: `.dark` / `.light` on <html>, none = follow the OS. */
export function applyTheme(theme: Theme | undefined): Theme {
  const next = theme ?? 'system';
  const root = document.documentElement;
  root.classList.toggle('dark', next === 'dark');
  root.classList.toggle('light', next === 'light');
  return next;
}

const ICON_OK = '<path d="M21.801 10A10 10 0 1 1 17 3.335"/><path d="m9 11 3 3L22 4"/>';
const ICON_ERR = '<circle cx="12" cy="12" r="10"/><line x1="12" x2="12" y1="8" y2="12"/><line x1="12" x2="12.01" y1="16" y2="16"/>';

function noticeContent(el: HTMLElement, text: string, icon: string) {
  if (!text) return el.replaceChildren();
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('fill', 'none');
  svg.setAttribute('stroke', 'currentColor');
  svg.setAttribute('stroke-width', '2');
  svg.setAttribute('stroke-linecap', 'round');
  svg.setAttribute('stroke-linejoin', 'round');
  svg.setAttribute('aria-hidden', 'true');
  svg.innerHTML = icon;
  const span = document.createElement('span');
  span.textContent = text;
  el.replaceChildren(svg, span);
}

/**
 * Writes into an always-present live region. `container` holds `[role=status]` (polite) and
 * `[role=alert]` (errors); only one shows a message at a time.
 */
export function setStatus(container: HTMLElement, text: string, variant: 'success' | 'error' = 'success'): void {
  const status = container.querySelector<HTMLElement>('[role=status]');
  const alert = container.querySelector<HTMLElement>('[role=alert]');
  if (!status || !alert) throw new Error('Notice container needs a [role=status] and a [role=alert] child');
  noticeContent(status, variant === 'success' ? text : '', ICON_OK);
  noticeContent(alert, variant === 'error' ? text : '', ICON_ERR);
}

export async function withBusy<T>(button: HTMLButtonElement, busyLabel: string, fn: () => Promise<T>): Promise<T> {
  const label = button.textContent;
  button.disabled = true;
  button.setAttribute('aria-busy', 'true');
  button.textContent = busyLabel;
  try {
    return await fn();
  } finally {
    button.disabled = false;
    button.removeAttribute('aria-busy');
    button.textContent = label;
  }
}

export function formatTime(iso: string | null | undefined): string {
  if (!iso) return 'Never';
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? 'Never' : d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });
}

export function openOptions(): void {
  void browser.runtime.openOptionsPage();
}

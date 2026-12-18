import { browser } from 'wxt/browser';
import type { Theme } from './storage';

export function $<T extends HTMLElement>(id: string): T {
  const el = document.getElementById(id);
  if (!el) throw new Error(`Missing #${id}`);
  return el as T;
}

export function applyTheme(theme: Theme | undefined): Theme {
  const next = theme ?? 'system';
  document.documentElement.setAttribute('data-theme', next);
  return next;
}

/** Writes into an always-present aria-live region so screen readers announce it. */
export function setStatus(el: HTMLElement, text: string, variant: 'success' | 'error' = 'success'): void {
  el.textContent = text;
  el.className = text ? `m3-banner ${variant === 'error' ? 'm3-banner-error' : 'm3-banner-success'}` : 'm3-banner';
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

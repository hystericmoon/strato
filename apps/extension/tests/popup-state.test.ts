import { describe, expect, it } from 'vitest';
import { isSavableUrl, selectPopupView } from '@/lib/popup-state';

const web = 'https://example.com/a?b=1';
const signedIn = { configured: true, signedIn: true };

describe('isSavableUrl', () => {
  it('accepts http and https pages only', () => {
    expect(isSavableUrl(web)).toBe(true);
    expect(isSavableUrl('http://localhost:3000/')).toBe(true);
    for (const u of ['chrome://extensions', 'chrome-extension://abc/popup.html', 'about:blank', 'file:///tmp/a.html', 'view-source:https://a.com', 'not a url', '', undefined]) {
      expect(isSavableUrl(u)).toBe(false);
    }
  });
});

describe('selectPopupView', () => {
  it('shows an error when state could not be loaded', () => {
    expect(selectPopupView({ state: null, tabUrl: web })).toBe('load-error');
  });
  it('shows not-configured before anything else', () => {
    expect(selectPopupView({ state: { configured: false, signedIn: false }, tabUrl: web })).toBe('not-configured');
    expect(selectPopupView({ state: { configured: false, signedIn: true }, tabUrl: 'chrome://x' })).toBe('not-configured');
  });
  it('shows signed-out without a form, whatever the tab is', () => {
    expect(selectPopupView({ state: { configured: true, signedIn: false }, tabUrl: web })).toBe('signed-out');
    expect(selectPopupView({ state: { configured: true, signedIn: false }, tabUrl: 'chrome://x' })).toBe('signed-out');
  });
  it('shows the save form for a signed-in user on a web page', () => {
    expect(selectPopupView({ state: signedIn, tabUrl: web })).toBe('ready');
  });
  it('refuses unsupported tabs for a signed-in user', () => {
    expect(selectPopupView({ state: signedIn, tabUrl: 'chrome://extensions' })).toBe('unsupported-page');
    expect(selectPopupView({ state: signedIn, tabUrl: undefined })).toBe('unsupported-page');
  });
});

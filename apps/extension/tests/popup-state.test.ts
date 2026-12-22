import { describe, expect, it } from 'vitest';
import { addRecentCollection, buildCollectionPicker, isSavableUrl, selectPopupView } from '@/lib/popup-state';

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

const col = (id: string, name = id, parent_id: string | null = null) => ({ id, name, parent_id });
const many = (n: number) => Array.from({ length: n }, (_, i) => col(`c${i + 1}`));
const values = (options: { value: string }[]) => options.map((o) => o.value);

describe('buildCollectionPicker', () => {
  it('offers only Unsorted when there are no collections', () => {
    expect(buildCollectionPicker([], ['gone'], 'gone')).toEqual({
      groups: [{ label: null, options: [{ value: '', label: 'Unsorted' }] }],
      selected: '',
    });
  });

  it('uses plain options for 1 and 5 collections, even with recents', () => {
    for (const n of [1, 5]) {
      const { groups, selected } = buildCollectionPicker(many(n), ['c1'], 'c1');
      expect(groups).toHaveLength(1);
      expect(groups[0].label).toBeNull();
      expect(values(groups[0].options)).toEqual(['', ...many(n).map((c) => c.id)]);
      expect(selected).toBe('c1');
    }
  });

  it('adds a Recent group from 6 collections, in recency order, keeping the full list', () => {
    const { groups } = buildCollectionPicker(many(6), ['c4', 'c2'], 'c4');
    expect(groups.map((g) => g.label)).toEqual(['Recent', 'All collections']);
    expect(values(groups[0].options)).toEqual(['c4', 'c2']);
    expect(values(groups[1].options)).toEqual(['', 'c1', 'c2', 'c3', 'c4', 'c5', 'c6']);
  });

  it('has no Recent group without recents', () => {
    expect(buildCollectionPicker(many(6), [], null).groups.map((g) => g.label)).toEqual([null]);
  });

  it('caps Recent at 3 and keeps all of 50', () => {
    const { groups } = buildCollectionPicker(many(50), ['c50', 'c9', 'c1', 'c2'], null);
    expect(values(groups[0].options)).toEqual(['c50', 'c9', 'c1']);
    expect(groups[1].options).toHaveLength(51);
  });

  it('drops deleted recents and falls back to Unsorted', () => {
    const { groups, selected } = buildCollectionPicker(many(6), ['gone', 'c3'], 'gone');
    expect(values(groups[0].options)).toEqual(['c3']);
    expect(selected).toBe('');
    expect(buildCollectionPicker(many(6), ['gone'], null).groups).toHaveLength(1);
  });

  it('lists children after their parent with the full path', () => {
    const nested = [col('k', 'Kid', 'p'), col('o', 'Other'), col('p', 'Parent'), col('g', 'Grandkid', 'k'), col('x', 'Orphan', 'gone')];
    expect(buildCollectionPicker(nested, [], null).groups[0].options.map((o) => o.label)).toEqual([
      'Unsorted',
      'Other',
      'Parent',
      'Parent / Kid',
      'Parent / Kid / Grandkid',
      'Orphan',
    ]);
  });

  it('keeps members of a parent cycle', () => {
    const cycle = [col('a', 'A', 'b'), col('b', 'B', 'a')];
    expect(values(buildCollectionPicker(cycle, [], null).groups[0].options)).toEqual(['', 'a', 'b']);
  });

  it('keeps duplicate names apart by id', () => {
    const { groups, selected } = buildCollectionPicker([col('1', 'Ideas'), col('2', 'Ideas')], [], '2');
    expect(values(groups[0].options)).toEqual(['', '1', '2']);
    expect(selected).toBe('2');
  });
});

describe('addRecentCollection', () => {
  it('moves the id to the front, without duplicates, max 3', () => {
    expect(addRecentCollection(['a', 'b', 'c'], 'c')).toEqual(['c', 'a', 'b']);
    expect(addRecentCollection(['a', 'b', 'c'], 'd')).toEqual(['d', 'a', 'b']);
  });
  it('ignores Unsorted', () => {
    expect(addRecentCollection(['a'], null)).toEqual(['a']);
  });
});

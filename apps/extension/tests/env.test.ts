import { describe, expect, it } from 'vitest';
import { passwordResetUrl } from '../lib/env';

describe('passwordResetUrl', () => {
  it('opens the reset form of the web app', () => {
    expect(passwordResetUrl('https://strato.example/')).toBe('https://strato.example/?reset=1');
    expect(passwordResetUrl('https://host.example/strato')).toBe('https://host.example/strato/?reset=1');
  });

  it('is absent without a usable web app address', () => {
    expect(passwordResetUrl('')).toBeNull();
    expect(passwordResetUrl('javascript:alert(1)')).toBeNull();
  });
});

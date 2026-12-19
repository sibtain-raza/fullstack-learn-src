import { describe, expect, it } from 'vitest';
import { INSTALL_HINT_TEXT, shouldShowInstallHint } from './install';

const iphoneSafari = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1';
const iphoneChrome = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/131.0 Mobile/15E148 Safari/604.1';
const android = 'Mozilla/5.0 (Linux; Android 15; Pixel 9) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Mobile Safari/537.36';

describe('shouldShowInstallHint', () => {
  it('iPhoneSafariNotInstalled', () => expect(shouldShowInstallHint(iphoneSafari, false, false)).toBe(true));
  it('alreadyInstalled', () => expect(shouldShowInstallHint(iphoneSafari, true, false)).toBe(false));
  it('dismissed', () => expect(shouldShowInstallHint(iphoneSafari, false, true)).toBe(false));
  it('android', () => expect(shouldShowInstallHint(android, false, false)).toBe(false));
  it('iPhoneChrome', () => expect(shouldShowInstallHint(iphoneChrome, false, false)).toBe(false));
});

describe('install hint text', () => {
  // On iPhone the Home Screen app has its own storage: data typed in Safari doesn't move over.
  it('warnsThatSafariDataStaysInSafari', () => {
    expect(INSTALL_HINT_TEXT).toMatch(/stays in Safari/);
    expect(INSTALL_HINT_TEXT).toMatch(/Export/);
    expect(INSTALL_HINT_TEXT).toMatch(/Import/);
  });
});

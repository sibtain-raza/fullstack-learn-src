// iPhone Safari may delete a website's data after 7 days without a visit, but not for apps added
// to the Home Screen. So on iPhone Safari we ask, once, to add it there.

export const INSTALL_HINT_KEY = 'install_hint_dismissed';

export function shouldShowInstallHint(ua: string, standalone: boolean, dismissed: boolean): boolean {
  return /iPhone|iPad/.test(ua) && !/CriOS|FxiOS|EdgiOS/.test(ua) && !standalone && !dismissed;
}

/** Whether the app is running from the Home Screen. */
export function isStandalone(): boolean {
  return (
    window.matchMedia?.('(display-mode: standalone)').matches === true ||
    (navigator as Navigator & { standalone?: boolean }).standalone === true
  );
}

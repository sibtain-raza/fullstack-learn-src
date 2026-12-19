// iPhone Safari may delete a website's data after 7 days without a visit, but not for apps added
// to the Home Screen. So on iPhone Safari we ask, once, to add it there.

export const INSTALL_HINT_KEY = 'install_hint_dismissed';

/**
 * The Home Screen app keeps its own storage, separate from Safari's, so habits typed in Safari do
 * not appear there. Say so before people find an empty app and think their data is gone.
 */
export const INSTALL_HINT_TEXT =
  "Safari may clear data for sites you haven't opened in a week, so add this app to your Home Screen: " +
  'tap Share, then “Add to Home Screen”. Data entered here stays in Safari: if you have already logged ' +
  'habits, use Habits → Export backup here, then Import backup in the Home Screen app.';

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

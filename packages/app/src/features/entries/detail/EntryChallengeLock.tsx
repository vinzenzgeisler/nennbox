import { AppNotice } from '@nennbox/ui';
import { CHALLENGE_LOCK_HINT, challengeWindow } from './entryChallenge.js';

/** Hard lock of the participant's security question; the office only sees it, the participant lifts it. */
export function EntryChallengeLock({ lockedAt }: { lockedAt: string }) {
  return (
    <AppNotice tone="warning" title="Sicherheitsabfrage gesperrt">
      Seit {challengeWindow(lockedAt, lockedAt)}. {CHALLENGE_LOCK_HINT}
    </AppNotice>
  );
}

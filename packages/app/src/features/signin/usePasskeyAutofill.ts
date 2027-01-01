import { useEffect, useRef, type RefObject } from 'react';
import {
  cancelPasskeyCeremony,
  passkeysAutofillSupported,
  requestPasskeySignIn,
} from '../../passkeys.js';

export function usePasskeyAutofill(
  enabled: boolean,
  submitting: RefObject<boolean>,
  rememberMe: RefObject<boolean>,
  onAuthenticated: () => void,
) {
  const authenticated = useRef(onAuthenticated);
  useEffect(() => {
    authenticated.current = onAuthenticated;
  }, [onAuthenticated]);
  useEffect(() => {
    if (!enabled) return;
    let active = true;
    void passkeysAutofillSupported()
      .then(async (available) => {
        if (!available || !active || submitting.current) return;
        if (
          await requestPasskeySignIn(
            true,
            () => active && !submitting.current,
            () => rememberMe.current,
          )
        ) {
          if (active && !submitting.current) authenticated.current();
        }
      })
      .catch(() => undefined);
    return () => {
      active = false;
      cancelPasskeyCeremony();
    };
  }, [enabled, submitting, rememberMe]);
}

import { useState, type ReactNode } from 'react';
import { Button, Wordmark, useCompactTouch } from '@nennbox/ui';
import type { AuthLocale } from '../../auth.js';
import {
  detectAuthLocale,
  signInCopy,
  storeAuthLocale,
  type SignInCopy,
} from './signin-copy.js';
import './signin.css';
import './signin-mobile.css';

export function useAuthLocale(): [AuthLocale, SignInCopy, () => void] {
  const [locale, setLocale] = useState<AuthLocale>(detectAuthLocale);
  const toggle = () => {
    const next = locale === 'de' ? 'en' : 'de';
    storeAuthLocale(next);
    setLocale(next);
  };
  return [locale, signInCopy[locale], toggle];
}

/** The shared sign-in surface: brand, one card, participant hint, edition line. */
export function SignInFrame({
  copy,
  locale,
  onToggleLocale,
  children,
  participantHint = true,
}: {
  copy: SignInCopy;
  locale: AuthLocale;
  onToggleLocale: () => void;
  children: ReactNode;
  participantHint?: boolean;
}) {
  const compact = useCompactTouch();
  return (
    <main
      className="nb-signin nb-app-design"
      lang={locale}
      data-compact={compact || undefined}
    >
      <Wordmark
        className="nb-signin-brand"
        style={compact ? { backgroundColor: 'transparent' } : undefined}
      />
      <section className="nb-signin-card">{children}</section>
      {participantHint && (
        <p className="nb-signin-hint">
          {copy.participantHint}{' '}
          <a href="/registration/resume">{copy.participantLink}</a>
        </p>
      )}
      <footer className="nb-signin-footer">
        <Button
          variant="text"
          size={32}
          onClick={onToggleLocale}
          lang={locale === 'de' ? 'en' : 'de'}
        >
          {copy.switchLocale}
        </Button>
        <span>{copy.edition(window.location.hostname)}</span>
      </footer>
    </main>
  );
}

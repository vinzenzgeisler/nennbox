import { useContext } from 'react';
import { Icon } from '@nennbox/ui';
import { RuntimeHelp } from './RuntimeCapabilities.js';
import './help-links.css';

/** Real links preserve browser navigation and share runtime targets on both shells. */
export function HelpLinks({
  english,
  mobile = false,
  onFollow,
}: {
  english: boolean;
  mobile?: boolean;
  onFollow?: () => void;
}) {
  const { helpLinks } = useContext(RuntimeHelp);
  const links = [
    [english ? 'Documentation' : 'Dokumentation', helpLinks.documentation],
    [english ? 'Report a bug' : 'Fehler melden', helpLinks.issues],
    ['Repository', helpLinks.repository],
    ['Changelog / Releases', helpLinks.releases],
  ] as const;
  return links.map(([label, href]) => (
    <a
      key={label}
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      role={mobile ? undefined : 'menuitem'}
      className={mobile ? 'nb-sheet-option' : 'nb-app-btn'}
      onClick={onFollow}
    >
      {!mobile && <Icon name="link" />}
      <span className={mobile ? 'nb-sheet-option-label' : 'nb-profile-copy'}>
        {mobile ? <span>{label}</span> : <strong>{label}</strong>}
      </span>
      <span aria-hidden="true">↗</span>
    </a>
  ));
}

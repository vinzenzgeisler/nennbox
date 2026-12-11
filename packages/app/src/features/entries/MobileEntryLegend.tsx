import { Disclosure, Icon } from '@nennbox/ui';
import { mobileMissingLegend } from './mobileEntryMissing.js';

/** Collapsed explanation of the "fehlt" symbols shown at the end of each phone row. */
export function MobileEntryLegend() {
  return (
    <Disclosure label="Symbole erklären" className="nb-mobile-legend">
      <ul className="nb-mobile-legend-list" aria-label="Bedeutung der Symbole">
        {mobileMissingLegend.map((item) => (
          <li key={item.key}>
            <Icon name={item.icon} />
            <span>{item.text}</span>
          </li>
        ))}
      </ul>
    </Disclosure>
  );
}

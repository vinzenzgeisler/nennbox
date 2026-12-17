export interface StaffDeviceDescription {
  readonly browser: string;
  readonly os: string;
}

/** Coarse browser/OS label from a truncated User-Agent; never exposes the raw string. */
export function describeStaffDevice(
  userAgent: string | null | undefined,
): StaffDeviceDescription {
  const ua = (userAgent ?? '').slice(0, 300);
  const os = /iPhone|iPod/.test(ua)
    ? 'iPhone'
    : /iPad/.test(ua)
      ? 'iPad'
      : /Android/.test(ua)
        ? 'Android'
        : /Windows NT/.test(ua)
          ? 'Windows'
          : /CrOS/.test(ua)
            ? 'ChromeOS'
            : /Mac OS X/.test(ua)
              ? 'macOS'
              : /Linux/.test(ua)
                ? 'Linux'
                : '';
  const browser = /Edg(?:A|iOS)?\//.test(ua)
    ? 'Edge'
    : /OPR\/|Opera/.test(ua)
      ? 'Opera'
      : /SamsungBrowser\//.test(ua)
        ? 'Samsung Internet'
        : /Firefox\/|FxiOS\//.test(ua)
          ? 'Firefox'
          : /Chrome\/|CriOS\//.test(ua)
            ? 'Chrome'
            : /Safari\//.test(ua)
              ? 'Safari'
              : '';
  return { browser, os };
}

export function formatStaffDevice(
  userAgent: string | null | undefined,
  locale: 'de' | 'en' = 'de',
): string {
  const { browser, os } = describeStaffDevice(userAgent);
  if (browser && os) return `${browser} · ${os}`;
  return (
    browser || os || (locale === 'de' ? 'Unbekanntes Gerät' : 'Unknown device')
  );
}

/** Keeps only a bounded User-Agent for coarse device display. */
export function boundedStaffUserAgent(
  value: string | null | undefined,
): string | null {
  const trimmed = value?.trim().slice(0, 300) ?? '';
  return trimmed || null;
}

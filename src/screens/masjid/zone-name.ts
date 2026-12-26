/** "America/New_York" as "New York" with "America" beneath it. */
export function zoneName(tz: string) {
  const parts = tz.replaceAll('_', ' ').split('/');
  return { city: parts.at(-1) ?? tz, region: parts.slice(0, -1).join(', ') };
}

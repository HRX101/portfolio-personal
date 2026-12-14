/**
 * Kolkata time-of-day helpers.
 *
 * Kolkata observes India Standard Time (UTC+05:30) all year; there is no DST.
 * Using a fixed offset keeps the frame loop cheap and avoids constructing an
 * `Intl.DateTimeFormat` for every sample. The pure functions are exported for
 * tests; `getKolkataDayFraction` is the cached variant used by the renderer.
 */

/** IST offset from UTC. */
export const KOLKATA_UTC_OFFSET_MINUTES = 5 * 60 + 30;
export const MINUTES_PER_DAY = 24 * 60;

/** Minutes since Kolkata midnight for `date`, in the range [0, 1440). */
export function kolkataMinutesOfDay(date: Date = new Date()): number {
  const utcMinutes = date.getUTCHours() * 60 + date.getUTCMinutes() + date.getUTCSeconds() / 60;
  return (utcMinutes + KOLKATA_UTC_OFFSET_MINUTES) % MINUTES_PER_DAY;
}

/** Fraction of the Kolkata day for `date`: 0 = midnight, 0.5 = noon. */
export function kolkataDayFraction(date: Date = new Date()): number {
  return kolkataMinutesOfDay(date) / MINUTES_PER_DAY;
}

let cachedMinute = -1;
let cachedFraction = 0;

/**
 * Cached day fraction for the frame loop.
 *
 * The sky changes far too slowly to justify rebuilding a Date per frame per
 * consumer; caching by whole minute makes repeated calls effectively free while
 * still advancing within a minute of the real clock.
 */
export function getKolkataDayFraction(date: Date = new Date()): number {
  const minute = Math.floor(kolkataMinutesOfDay(date));
  if (minute !== cachedMinute) {
    cachedMinute = minute;
    cachedFraction = minute / MINUTES_PER_DAY;
  }
  return cachedFraction;
}

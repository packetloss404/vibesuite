/**
 * Small shared helpers used by the workers.
 */

/** All 4-digit years mentioned in `value`, as integers. */
export function yearsIn(value) {
  return String(value || '').match(/\b(19|20)\d{2}\b/g)?.map(Number) || [];
}

/** True if any 4-digit year in `value` is strictly before `currentYear`. */
export function hasPastYear(value, currentYear = new Date().getFullYear()) {
  const years = yearsIn(value);
  return years.some((y) => y < currentYear);
}

/** True if `value` mentions a specific `year` (word-boundary match). */
export function mentionsYear(value, year) {
  return new RegExp(`\\b${year}\\b`).test(String(value || ''));
}

/** `currentYear`, lazy: stable within a tick, but always fresh per call. */
export function currentYear() {
  return new Date().getFullYear();
}

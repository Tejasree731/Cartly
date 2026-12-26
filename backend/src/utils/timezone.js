export const DEFAULT_STORE_TIMEZONE = "Asia/Kolkata";

/**
 * Resolves the configured store IANA timezone.
 * @returns {string} Store timezone name (defaults to Asia/Kolkata).
 */
export function getStoreTimezone() {
  return process.env.STORE_TIMEZONE?.trim() || DEFAULT_STORE_TIMEZONE;
}

/**
 * Formats a Date as YYYY-MM-DD in the given IANA timezone.
 * @param {Date} date - JavaScript Date instance.
 * @param {string} [timeZone] - IANA timezone identifier.
 * @returns {string} ISO calendar date string (YYYY-MM-DD).
 */
export function formatLocalDate(date, timeZone = getStoreTimezone()) {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit"
  }).format(date);
}

/**
 * Adds a whole number of calendar days to an ISO YYYY-MM-DD date string.
 * @param {string} isoDate - Date string in YYYY-MM-DD format.
 * @param {number} days - Number of days to add (positive or negative).
 * @returns {string} Resulting YYYY-MM-DD date string.
 */
export function addIsoDays(isoDate, days) {
  const d = new Date(`${isoDate}T00:00:00.000Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

/**
 * Computes the timezone offset in milliseconds for an instant in an IANA timezone.
 * @param {Date} utcDate - Instant in UTC.
 * @param {string} timeZone - IANA timezone identifier.
 * @returns {number} Offset in milliseconds (local - UTC).
 */
function getTimezoneOffsetMs(utcDate, timeZone) {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hourCycle: "h23"
  }).formatToParts(utcDate);

  const map = {};
  for (const part of parts) {
    if (part.type !== "literal") {
      map[part.type] = Number(part.value);
    }
  }

  const localAsUtc = Date.UTC(
    map.year,
    map.month - 1,
    map.day,
    map.hour,
    map.minute,
    map.second
  );
  return localAsUtc - Math.floor(utcDate.getTime() / 1000) * 1000;
}

/**
 * Converts the start of a local calendar day (00:00:00.000 in `timeZone`) into a UTC Date.
 * Uses two-pass adjustment to remain exact across DST transitions.
 * @param {string} isoDate - Local date string in YYYY-MM-DD format.
 * @param {string} [timeZone] - IANA timezone identifier.
 * @returns {Date} Exact UTC Date representing 00:00:00.000 in `timeZone`.
 */
export function zonedStartOfDayToUtc(isoDate, timeZone = getStoreTimezone()) {
  const [year, month, day] = isoDate.split("-").map(Number);
  const wallUtcMs = Date.UTC(year, month - 1, day, 0, 0, 0, 0);
  const pass1 = new Date(wallUtcMs - getTimezoneOffsetMs(new Date(wallUtcMs), timeZone));
  return new Date(wallUtcMs - getTimezoneOffsetMs(pass1, timeZone));
}

/**
 * Builds a Prisma DateTime filter spanning inclusive local `startDate`..`endDate` in the store timezone.
 * @param {string | undefined} startDate - Inclusive start YYYY-MM-DD.
 * @param {string | undefined} endDate - Inclusive end YYYY-MM-DD.
 * @param {string} [timeZone] - IANA timezone identifier.
 * @returns {{ gte?: Date, lt?: Date } | undefined} Prisma createdAt filter or undefined.
 */
export function buildStoreDateRangeFilter(startDate, endDate, timeZone = getStoreTimezone()) {
  if (!startDate && !endDate) {
    return undefined;
  }

  return {
    ...(startDate ? { gte: zonedStartOfDayToUtc(startDate, timeZone) } : {}),
    ...(endDate ? { lt: zonedStartOfDayToUtc(addIsoDays(endDate, 1), timeZone) } : {})
  };
}

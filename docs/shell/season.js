// The seasons of the Emupedia logo.  The Christmas logo (with its hat) shows from December 20 until the end of the year, and from December 19 in a leap year: that is the 354th day of the
// year in both, twelve days before the year's end.  On January 1 the standard logo is back.  The date is the player's own (the clock and the time zone of the browser), a day starting at their midnight.

/** Whether `year` is a leap year of the Gregorian calendar. */
export const isLeapYear = (year) => (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;

/** Whether the Christmas logo shows on `date` (a Date; today by default). */
export function christmasLogoSeason(date = new Date()) {
  return date.getMonth() === 11 && date.getDate() >= (isLeapYear(date.getFullYear()) ? 19 : 20);
}

/** Adds whole UTC months to an anchor date, clamping the day to the last day of shorter months. */
export function addUtcMonths(anchor: Date, months: number): Date {
  const year = anchor.getUTCFullYear();
  const month = anchor.getUTCMonth() + months;
  const targetYear = year + Math.floor(month / 12);
  const targetMonth = ((month % 12) + 12) % 12;
  const daysInMonth = new Date(Date.UTC(targetYear, targetMonth + 1, 0)).getUTCDate();
  const day = Math.min(anchor.getUTCDate(), daysInMonth);
  return new Date(
    Date.UTC(
      targetYear,
      targetMonth,
      day,
      anchor.getUTCHours(),
      anchor.getUTCMinutes(),
      anchor.getUTCSeconds(),
      anchor.getUTCMilliseconds(),
    ),
  );
}

/** The `YYYY-MM-DD` UTC calendar date used in plan credit-grant source keys. */
export function creditMonthKey(monthStart: Date): string {
  return monthStart.toISOString().slice(0, 10);
}

/** End of the credit month starting at `monthStart`, never extending past the paid period end. */
export function creditMonthEnd(anchor: Date, monthIndex: number, periodEnd: Date): Date {
  const next = addUtcMonths(anchor, monthIndex + 1);
  return next.getTime() < periodEnd.getTime() ? next : periodEnd;
}

/** Zero-based index of the credit month containing `now`, or undefined when outside the term. */
export function creditMonthIndex(anchor: Date, intervalMonths: number, now: Date): number | undefined {
  const target = now.getTime();
  if (target < anchor.getTime()) return undefined;
  for (let index = 0; index < intervalMonths; index += 1) {
    if (target < addUtcMonths(anchor, index + 1).getTime()) return index;
  }
  return undefined;
}

// Half-open time intervals [start, end) on UTC instants.

export interface Interval {
  start: Date;
  end: Date;
}

export function overlaps(a: Interval, b: Interval): boolean {
  return a.start < b.end && b.start < a.end;
}

/** Sorts and merges overlapping or touching intervals. */
export function mergeIntervals(intervals: Interval[]): Interval[] {
  const sorted = intervals
    .filter((i) => i.end > i.start)
    .map((i) => ({ start: i.start, end: i.end }))
    .sort((a, b) => a.start.getTime() - b.start.getTime());
  const merged: Interval[] = [];
  for (const current of sorted) {
    const last = merged[merged.length - 1];
    if (last && current.start <= last.end) {
      if (current.end > last.end) last.end = current.end;
    } else {
      merged.push(current);
    }
  }
  return merged;
}

/** Removes every cut from the base intervals. */
export function subtractIntervals(base: Interval[], cuts: Interval[]): Interval[] {
  const mergedCuts = mergeIntervals(cuts);
  const result: Interval[] = [];
  for (const interval of mergeIntervals(base)) {
    let cursor = interval.start;
    for (const cut of mergedCuts) {
      if (cut.end <= cursor || cut.start >= interval.end) continue;
      if (cut.start > cursor) result.push({ start: cursor, end: cut.start });
      if (cut.end > cursor) cursor = cut.end;
      if (cursor >= interval.end) break;
    }
    if (cursor < interval.end) result.push({ start: cursor, end: interval.end });
  }
  return result;
}

/** Clips intervals to a window. */
export function clipIntervals(intervals: Interval[], window: Interval): Interval[] {
  return intervals
    .map((i) => ({
      start: i.start < window.start ? window.start : i.start,
      end: i.end > window.end ? window.end : i.end,
    }))
    .filter((i) => i.end > i.start);
}

/** True when the union of intervals fully covers the target. */
export function covers(intervals: Interval[], target: Interval): boolean {
  if (target.end <= target.start) return true;
  let cursor = target.start;
  for (const i of mergeIntervals(intervals)) {
    if (i.end <= cursor) continue;
    if (i.start > cursor) return false;
    cursor = i.end;
    if (cursor >= target.end) return true;
  }
  return cursor >= target.end;
}

export function toInterval(period: { startTime: string; endTime: string }): Interval {
  return { start: new Date(period.startTime), end: new Date(period.endTime) };
}

export function toPeriod(interval: Interval): { startTime: string; endTime: string } {
  return { startTime: interval.start.toISOString(), endTime: interval.end.toISOString() };
}

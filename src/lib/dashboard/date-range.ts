export const DASHBOARD_RANGE_PRESETS = [
  "today",
  "week",
  "month",
  "year",
  "custom",
] as const;

export type DashboardRangePreset = (typeof DASHBOARD_RANGE_PRESETS)[number];

export interface DashboardDateRange {
  preset: DashboardRangePreset;
  from: Date;
  toExclusive: Date;
  fromDate: string;
  toDate: string;
}

const DAY_MS = 24 * 60 * 60 * 1000;

function utcDate(date: Date): Date {
  return new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));
}

function toDateInputValue(date: Date): string {
  return date.toISOString().slice(0, 10);
}

function parseDateInput(value: string | null, label: string): Date {
  if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    throw new RangeError(`${label} must be a valid YYYY-MM-DD date.`);
  }

  const [year, month, day] = value.split("-").map(Number);
  const parsed = new Date(0);
  parsed.setUTCHours(0, 0, 0, 0);
  parsed.setUTCFullYear(year, month - 1, day);
  if (toDateInputValue(parsed) !== value) {
    throw new RangeError(`${label} must be a valid calendar date.`);
  }
  return parsed;
}

export function resolveDashboardDateRange(
  preset: DashboardRangePreset,
  fromInput?: string | null,
  toInput?: string | null,
  now = new Date(),
): DashboardDateRange {
  const today = utcDate(now);
  let from: Date;
  let toExclusive: Date;

  switch (preset) {
    case "today":
      from = today;
      toExclusive = new Date(today.getTime() + DAY_MS);
      break;
    case "week": {
      const mondayOffset = (today.getUTCDay() + 6) % 7;
      from = new Date(today.getTime() - mondayOffset * DAY_MS);
      toExclusive = new Date(today.getTime() + DAY_MS);
      break;
    }
    case "month":
      from = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), 1));
      toExclusive = new Date(today.getTime() + DAY_MS);
      break;
    case "year":
      from = new Date(Date.UTC(today.getUTCFullYear(), 0, 1));
      toExclusive = new Date(today.getTime() + DAY_MS);
      break;
    case "custom": {
      from = parseDateInput(fromInput ?? null, "Start date");
      const to = parseDateInput(toInput ?? null, "End date");
      if (from > to) {
        throw new RangeError("Start date must be on or before end date.");
      }
      toExclusive = new Date(to.getTime() + DAY_MS);
      break;
    }
  }

  return {
    preset,
    from,
    toExclusive,
    fromDate: toDateInputValue(from),
    toDate: toDateInputValue(new Date(toExclusive.getTime() - DAY_MS)),
  };
}

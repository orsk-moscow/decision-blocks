const DATE_REGEX = /^(\d{4})-(\d{2})-(\d{2})$/;
const DATETIME_REGEX = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{3})Z$/;

export const getTodayDateString = (today = new Date()): string => {
  const year = today.getFullYear();
  const month = String(today.getMonth() + 1).padStart(2, "0");
  const day = String(today.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
};

export const isStrictIsoDate = (value: string): boolean => {
  const match = DATE_REGEX.exec(value);
  if (!match) {
    return false;
  }

  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const candidate = new Date(Date.UTC(year, month - 1, day));

  return (
    candidate.getUTCFullYear() === year &&
    candidate.getUTCMonth() === month - 1 &&
    candidate.getUTCDate() === day
  );
};

export const isDateDue = (date: string, today: string): boolean => {
  if (!isStrictIsoDate(date) || !isStrictIsoDate(today)) {
    return false;
  }

  return date <= today;
};

export const isStrictIsoDateTime = (value: string): boolean => {
  if (!DATETIME_REGEX.test(value)) {
    return false;
  }

  const candidate = new Date(value);
  return !Number.isNaN(candidate.getTime()) && candidate.toISOString() === value;
};

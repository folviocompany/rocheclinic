const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

type SearchValue = string | string[] | undefined;

export type AppointmentDayQuery = {
  date: string;
  end: string;
  scope: string;
};

function single(value: SearchValue) {
  return typeof value === 'string' ? value : undefined;
}

export function isAppointmentDate(value: string | undefined): value is string {
  if (!value || !DATE_PATTERN.test(value)) return false;
  const year = Number(value.slice(0, 4));
  if (year < 2000 || year > 2100) return false;
  const parsed = new Date(`${value}T00:00:00Z`);
  return Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}

export function shiftAppointmentDate(value: string, days: number) {
  if (!isAppointmentDate(value)) throw new Error('Data de agenda inválida.');
  const date = new Date(`${value}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

export function machineAppointmentDate(date = new Date()) {
  const year = String(date.getFullYear());
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function appointmentDateInTimeZone(timeZone: string, date = new Date()) {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(date);
  const part = (type: Intl.DateTimeFormatPartTypes) => parts.find((item) => item.type === type)?.value ?? '';
  return `${part('year')}-${part('month')}-${part('day')}`;
}

export function appointmentDayQuery(
  input: { date?: SearchValue; scope?: SearchValue },
  today: string,
): AppointmentDayQuery {
  if (!isAppointmentDate(today)) throw new Error('Data atual da agenda inválida.');
  const requestedDate = single(input.date);
  const date = isAppointmentDate(requestedDate) ? requestedDate : today;
  const requestedScope = single(input.scope);
  const scope = requestedScope === 'all' || requestedScope === 'mine' || UUID_PATTERN.test(requestedScope ?? '')
    ? requestedScope!
    : 'mine';
  return { date, end: shiftAppointmentDate(date, 1), scope };
}

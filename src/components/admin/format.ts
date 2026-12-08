/** Date helpers shared by admin screens. Client screens show local time (as before); server screens pass utc. */
const dateOptions: Intl.DateTimeFormatOptions = { day: 'numeric', month: 'short', year: 'numeric' };
const dateTimeOptions: Intl.DateTimeFormatOptions = { ...dateOptions, hour: '2-digit', minute: '2-digit' };

export function formatDate(value: string | Date | null | undefined, fallback = '—') {
  return value ? new Date(value).toLocaleDateString('en-GB', dateOptions) : fallback;
}
export function formatDateTime(value: string | Date | null | undefined, fallback = '—') {
  return value ? new Date(value).toLocaleString('en-GB', dateTimeOptions) : fallback;
}
export function formatUtcDateTime(value: string | Date) {
  return `${new Date(value).toLocaleString('en-GB', { ...dateTimeOptions, timeZone: 'UTC' })} UTC`;
}
export function humanise(action: string) {
  const text = action.replaceAll('_', ' ').toLowerCase();
  return text.charAt(0).toUpperCase() + text.slice(1);
}

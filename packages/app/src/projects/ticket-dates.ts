// Dates on a project's tickets: short, in the app's language, the year only when it differs.

/** "9 déc." in `locale`, with the year only when it isn't the year of `now`. */
export function shortDate(iso: string, locale: string, now = new Date()): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  const sameYear = date.getFullYear() === now.getFullYear();
  return date.toLocaleDateString(locale, {
    day: "numeric",
    month: "short",
    ...(sameYear ? {} : { year: "numeric" }),
  });
}

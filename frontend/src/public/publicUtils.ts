import { getIntlLocale, getLocale, translateStatus, type Locale } from "@/lib/i18n";

const WEEKDAY_LABELS: Record<Locale, string[]> = {
  fr: ["Lundi", "Mardi", "Mercredi", "Jeudi", "Vendredi", "Samedi", "Dimanche"],
  en: ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"],
  ru: ["Понедельник", "Вторник", "Среда", "Четверг", "Пятница", "Суббота", "Воскресенье"],
};

export const WEEKDAYS = WEEKDAY_LABELS.fr;

export function weekdaysFor(locale: Locale = getLocale()) {
  return WEEKDAY_LABELS[locale] ?? WEEKDAY_LABELS.fr;
}

export function formatDate(value: string | null | undefined) {
  if (!value) return "";
  return new Intl.DateTimeFormat(getIntlLocale(), {
    weekday: "long",
    day: "2-digit",
    month: "long",
    year: "numeric",
  }).format(new Date(value.length <= 10 ? `${value}T12:00:00` : value));
}

export function formatShortDate(value: string | null | undefined) {
  if (!value) return "";
  return new Intl.DateTimeFormat(getIntlLocale(), {
    day: "2-digit",
    month: "short",
    year: "numeric",
  }).format(new Date(value.length <= 10 ? `${value}T12:00:00` : value));
}

export function formatTime(value: string | null | undefined) {
  if (!value) return "";
  return value.slice(0, 5);
}

export function formatDateTime(value: string | null | undefined) {
  if (!value) return "";
  return new Intl.DateTimeFormat(getIntlLocale(), {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(new Date(value));
}

export function formatMoney(amount: string | number, currency = "EUR") {
  return new Intl.NumberFormat(getIntlLocale(), {
    style: "currency",
    currency,
  }).format(Number(amount || 0));
}

export function statusLabel(status: string) {
  return translateStatus(status);
}

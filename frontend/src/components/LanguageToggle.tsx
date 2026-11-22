import { Languages } from "lucide-react";
import { LOCALES, useI18n, type Locale } from "@/lib/i18n";
import { cn } from "@/lib/cn";

export function LanguageToggle({
  variant = "light",
  className,
}: {
  variant?: "light" | "dark";
  className?: string;
}) {
  const { locale, setLocale } = useI18n();
  return (
    <label
      className={cn(
        "inline-flex items-center gap-1.5 rounded-xl border px-2 py-1.5 text-[10px] font-semibold transition",
        variant === "dark"
          ? "border-white/15 bg-black/35 text-white backdrop-blur-md"
          : "border-line bg-surface text-ink-muted hover:text-ink",
        className,
      )}
      title="Langue / Language / Язык"
    >
      <Languages className="h-3.5 w-3.5" />
      <select
        value={locale}
        onChange={(event) => setLocale(event.target.value as Locale)}
        className={cn(
          "cursor-pointer bg-transparent outline-none",
          variant === "dark" ? "text-white" : "text-ink",
        )}
        aria-label="Language"
      >
        {LOCALES.map((item) => (
          <option key={item.value} value={item.value} className="bg-white text-black">
            {item.short}
          </option>
        ))}
      </select>
    </label>
  );
}

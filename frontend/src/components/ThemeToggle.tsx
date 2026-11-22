import { Moon, Sun } from "lucide-react";
import { useThemeStore } from "@/lib/theme";
import { useI18n } from "@/lib/i18n";
import { cn } from "@/lib/cn";

export function ThemeToggle({ className }: { className?: string }) {
  const { theme, toggle } = useThemeStore();
  const { t } = useI18n();
  const isDark = theme === "dark";
  return (
    <button
      type="button"
      onClick={toggle}
      title={isDark ? t("Mode clair") : t("Mode sombre")}
      className={cn(
        "grid h-9 w-9 place-items-center rounded-xl bg-surface-muted text-ink transition hover:text-ink",
        className,
      )}
    >
      {isDark ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
    </button>
  );
}

import { Link } from "react-router-dom";
import { cn } from "@/lib/cn";
import { useI18n } from "@/lib/i18n";

function MuseumMark({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.45"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className={className}
    >
      <path d="M3.5 8.4 12 3.5l8.5 4.9" />
      <path d="M5.5 10.2h13" />
      <path d="M7 10.7v7.1M11 10.7v7.1M15.5 10.7v7.1" />
      <path d="M4.5 19h15M3 21h18" />
      <circle cx="12" cy="8.1" r="0.8" fill="currentColor" stroke="none" />
    </svg>
  );
}

export function Brand({
  compact = false,
  inverse = false,
  className,
}: {
  compact?: boolean;
  inverse?: boolean;
  className?: string;
}) {
  const { t } = useI18n();
  return (
    <Link to="/backoffice" className={cn("flex items-center gap-2.5", className)}>
      <span className="relative grid h-10 w-10 place-items-center rounded-[13px] border border-line bg-brand text-brand-ink shadow-sm">
        <span className="pointer-events-none absolute inset-[3px] rounded-[10px] border border-[#1C1B17]/20" />
        <MuseumMark className="h-[21px] w-[21px]" />
      </span>
      <span className="min-w-0">
        <span
          className={cn(
            "block truncate text-[12px] font-black tracking-[0.18em]",
            inverse ? "text-white" : "text-ink",
          )}
        >
          MUSEUM<span className={inverse ? "text-white/65" : "text-brand-deeper dark:text-brand-light"}>OS</span>
        </span>
        {!compact ? (
          <span
            className={cn(
              "mt-0.5 block text-[9px] font-bold uppercase tracking-[0.2em]",
              inverse ? "text-white/55" : "text-ink-muted",
            )}
          >
            {t("Backoffice musée")}
          </span>
        ) : null}
      </span>
    </Link>
  );
}

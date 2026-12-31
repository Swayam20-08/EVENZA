import type { ButtonHTMLAttributes, ReactNode } from "react";
import { Link } from "react-router-dom";
import { AlertCircle, CheckCircle2, Info, Sparkles, X } from "lucide-react";
import type { Notice } from "../context/AppContext";

export function Spinner({ label = "Loading" }: { label?: string }) {
  return <div className="evenza-spinner" role="status" aria-label={label} />;
}

export function LoadingState({ text = "Loading…" }: { text?: string }) {
  return (
    <div className="flex min-h-[220px] flex-col items-center justify-center gap-3 text-sm text-[#A0A0A0]">
      <Spinner />
      <span>{text}</span>
    </div>
  );
}

export function EmptyState({
  title,
  text,
  action,
  icon,
}: {
  title: string;
  text: string;
  action?: ReactNode;
  icon?: ReactNode;
}) {
  return (
    <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-[#292929] bg-[#191919] px-6 py-12 text-center">
      <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-full bg-[#242424] text-[#FF171F]">
        {icon ?? <Sparkles className="h-5 w-5" />}
      </div>
      <h3 className="text-base font-semibold text-white">{title}</h3>
      <p className="mt-1 max-w-sm text-sm text-[#A0A0A0]">{text}</p>
      {action && <div className="mt-5">{action}</div>}
    </div>
  );
}

export function Button({
  children,
  variant = "primary",
  size = "md",
  className = "",
  ...props
}: {
  children: ReactNode;
  variant?: "primary" | "secondary" | "ghost" | "danger";
  size?: "sm" | "md" | "lg";
} & ButtonHTMLAttributes<HTMLButtonElement>) {
  const base =
    "inline-flex items-center justify-center gap-2 rounded-full font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#FF171F]";
  const variants = {
    primary: "bg-[#FF171F] text-white hover:bg-[#e01219]",
    secondary: "bg-[#242424] text-white border border-[#292929] hover:bg-[#2f2f2f]",
    ghost: "bg-transparent text-[#A0A0A0] hover:text-white hover:bg-[#191919]",
    danger: "bg-[#3a1618] text-[#FF6B70] border border-[#FF171F]/30 hover:bg-[#4d1c1f]",
  };
  const sizes = {
    sm: "px-3.5 py-2 text-xs",
    md: "px-5 py-2.5 text-sm",
    lg: "px-7 py-3.5 text-base",
  };
  return (
    <button className={`${base} ${variants[variant]} ${sizes[size]} ${className}`} {...props}>
      {children}
    </button>
  );
}

export function SectionHeader({
  title,
  actionLabel,
  actionTo,
  onAction,
}: {
  title: string;
  actionLabel?: string;
  actionTo?: string;
  onAction?: () => void;
}) {
  return (
    <div className="mb-3.5 flex items-center justify-between gap-3">
      <h2 className="text-[17px] font-semibold tracking-tight text-white md:text-xl">{title}</h2>
      {actionLabel && actionTo && (
        <Link
          to={actionTo}
          className="text-xs font-medium text-[#FF171F] transition-colors hover:text-[#ff4b52] md:text-sm"
        >
          {actionLabel}
        </Link>
      )}
      {actionLabel && !actionTo && onAction && (
        <button
          type="button"
          onClick={onAction}
          className="text-xs font-medium text-[#FF171F] transition-colors hover:text-[#ff4b52] md:text-sm"
        >
          {actionLabel}
        </button>
      )}
    </div>
  );
}

export function Toast({ notice, onClose }: { notice: Notice; onClose: () => void }) {
  if (!notice) return null;
  const styles =
    notice.kind === "error"
      ? "border-[#FF171F]/40 bg-[#191919] text-white"
      : notice.kind === "success"
        ? "border-emerald-500/40 bg-[#191919] text-white"
        : "border-[#292929] bg-[#191919] text-white";
  const Icon = notice.kind === "error" ? AlertCircle : notice.kind === "success" ? CheckCircle2 : Info;
  const iconColor =
    notice.kind === "error" ? "text-[#FF171F]" : notice.kind === "success" ? "text-emerald-400" : "text-[#A0A0A0]";

  return (
    <div
      role="status"
      className={`fixed right-4 top-4 z-50 flex max-w-[min(400px,calc(100vw-2rem))] items-start gap-2.5 rounded-2xl border px-4 py-3 text-sm shadow-2xl shadow-black/60 md:right-6 md:top-20 ${styles}`}
    >
      <Icon className={`mt-0.5 h-4 w-4 shrink-0 ${iconColor}`} />
      <span className="flex-1 leading-snug">{notice.text}</span>
      <button
        type="button"
        onClick={onClose}
        aria-label="Dismiss notification"
        className="rounded-full p-0.5 text-[#A0A0A0] hover:bg-[#242424] hover:text-white"
      >
        <X className="h-4 w-4" />
      </button>
    </div>
  );
}

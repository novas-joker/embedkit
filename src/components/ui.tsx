import type { ButtonHTMLAttributes, InputHTMLAttributes, ReactNode, SelectHTMLAttributes } from 'react';

export function Button({
  variant = 'secondary',
  size = 'md',
  className = '',
  children,
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: 'primary' | 'secondary' | 'ghost' | 'danger';
  size?: 'sm' | 'md';
}) {
  const base =
    'inline-flex items-center justify-center gap-1.5 font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#2563EB]';
  const sizes = size === 'sm' ? 'h-8 px-3 text-xs rounded-[4px]' : 'h-10 px-4 text-[13px] rounded-[6px]';
  const variants = {
    primary: 'bg-[#111827] text-white hover:bg-[#1f2937]',
    secondary: 'bg-white text-[#111827] border border-[#E5E7EB] hover:bg-[#F7F8FA]',
    ghost: 'bg-transparent text-[#6B7280] hover:text-[#111827] hover:bg-[#F7F8FA]',
    danger: 'bg-white text-[#DC2626] border border-[#E5E7EB] hover:bg-[#FEF2F2]',
  };
  return (
    <button className={`${base} ${sizes} ${variants[variant]} ${className}`} {...props}>
      {children}
    </button>
  );
}

export function AccentButton({
  className = '',
  children,
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button
      className={`inline-flex items-center justify-center gap-1.5 h-10 px-4 text-[13px] font-medium rounded-[6px] bg-[#2563EB] text-white hover:bg-[#1d4ed8] whitespace-nowrap shrink-0 transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#2563EB] ${className}`}
      {...props}
    >
      {children}
    </button>
  );
}

export function Input({ className = '', ...props }: InputHTMLAttributes<HTMLInputElement>) {
  return (
    <input
      className={`h-10 w-full px-3 text-[13px] bg-white text-[#111827] border border-[#E5E7EB] rounded-[6px] placeholder:text-[#9CA3AF] focus:outline-none focus:border-[#2563EB] ${className}`}
      {...props}
    />
  );
}

export function Select({ className = '', children, ...props }: SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <select
      className={`h-10 px-3 text-[13px] bg-white text-[#111827] border border-[#E5E7EB] rounded-[6px] focus:outline-none focus:border-[#2563EB] cursor-pointer ${className}`}
      {...props}
    >
      {children}
    </select>
  );
}

export function PageHeader({
  title,
  description,
  actions,
}: {
  title: string;
  description?: string;
  actions?: ReactNode;
}) {
  return (
    <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-4 pb-6 border-b border-[#E5E7EB]">
      <div className="min-w-0">
        <h1 className="text-[22px] font-semibold tracking-tight text-[#111827] leading-tight">
          {title}
        </h1>
        {description && (
          <p className="mt-1 text-[13px] text-[#6B7280] max-w-2xl">{description}</p>
        )}
      </div>
      {actions && <div className="flex items-center gap-2 shrink-0 flex-wrap">{actions}</div>}
    </div>
  );
}

export function Field({
  label,
  hint,
  children,
}: {
  label: string;
  hint?: string;
  children: ReactNode;
}) {
  return (
    <label className="block space-y-1.5">
      <span className="block text-[12px] font-medium text-[#111827]">{label}</span>
      {children}
      {hint && <span className="block text-[11px] text-[#6B7280]">{hint}</span>}
    </label>
  );
}

/**
 * Unboxed status typography following zero-pill discipline.
 * Semantic colors are always paired with explicit text labels.
 */
export function StatusText({ status }: { status: string }) {
  const s = status.toLowerCase();
  let color = 'text-[#6B7280]';
  if (['completed', 'published', 'active', 'passed', 'delivered', 'captured', 'ok', 'verified'].includes(s)) {
    color = 'text-[#15803D]';
  } else if (['manual_review', 'pending', 'in_progress', 'created', 'warning', 'presigned', 'uploaded'].includes(s)) {
    color = 'text-[#D97706]';
  } else if (['failed', 'timeout', 'revoked', 'abandoned', 'expired', 'refunded', 'error', 'disabled'].includes(s)) {
    color = 'text-[#DC2626]';
  }
  const label = status.replaceAll('_', ' ');
  return (
    <span className={`text-[12px] font-medium capitalize whitespace-nowrap ${color}`}>
      {label}
    </span>
  );
}

export function EmptyState({
  title,
  description,
  action,
}: {
  title: string;
  description: string;
  action?: ReactNode;
}) {
  return (
    <div className="py-12 px-6 text-center border border-[#E5E7EB] rounded-[6px] bg-[#F7F8FA]">
      <p className="text-[14px] font-medium text-[#111827]">{title}</p>
      <p className="mt-1 text-[13px] text-[#6B7280] max-w-md mx-auto">{description}</p>
      {action && <div className="mt-4 flex justify-center">{action}</div>}
    </div>
  );
}

export function Modal({
  open,
  title,
  onClose,
  children,
  widthClass = 'max-w-lg',
}: {
  open: boolean;
  title: string;
  onClose: () => void;
  children: ReactNode;
  widthClass?: string;
}) {
  if (!open) return null;
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/30 p-4"
      role="dialog"
      aria-modal="true"
    >
      <div
        className={`w-full ${widthClass} bg-white border border-[#E5E7EB] rounded-[8px] max-h-[90vh] flex flex-col overflow-hidden`}
      >
        <div className="flex items-center justify-between px-5 py-4 border-b border-[#E5E7EB]">
          <h2 className="text-[15px] font-semibold text-[#111827]">{title}</h2>
          <button
            onClick={onClose}
            className="text-[12px] text-[#6B7280] hover:text-[#111827] px-2 py-1 cursor-pointer"
            aria-label="Close modal"
          >
            Close
          </button>
        </div>
        <div className="p-5 overflow-y-auto">{children}</div>
      </div>
    </div>
  );
}

export function formatRelativeDate(iso?: string | null): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  const diffSec = Math.floor((Date.now() - d.getTime()) / 1000);
  if (diffSec < 60) return 'Just now';
  if (diffSec < 3600) return `${Math.floor(diffSec / 60)}m ago`;
  if (diffSec < 86400) return `${Math.floor(diffSec / 3600)}h ago`;
  return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
}

export function formatDuration(ms?: number | null): string {
  if (!ms || ms <= 0) return '—';
  const sec = Math.round(ms / 1000);
  if (sec < 60) return `${sec}s`;
  const min = Math.floor(sec / 60);
  const rem = sec % 60;
  return `${min}m ${rem}s`;
}

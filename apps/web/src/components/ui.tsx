// Small UI kit: buttons, fields, badges and page states (section 6.5:
// every page has loading, empty and error states).
import {
  forwardRef,
  useEffect,
  useId,
  useRef,
  type ButtonHTMLAttributes,
  type InputHTMLAttributes,
  type ReactNode,
  type SelectHTMLAttributes,
  type TextareaHTMLAttributes,
} from 'react';
import type { BookingStatus } from '../lib/types';
import { errorMessage } from '../lib/apiClient';

export function cx(...parts: (string | false | null | undefined)[]): string {
  return parts.filter(Boolean).join(' ');
}

type Variant = 'primary' | 'secondary' | 'ghost' | 'danger';

const variants: Record<Variant, string> = {
  primary:
    'bg-ink text-paper hover:bg-signal border border-ink hover:border-signal shadow-[3px_3px_0_0_var(--color-signal)] hover:shadow-[3px_3px_0_0_var(--color-ink)]',
  secondary: 'bg-card text-ink border border-ink hover:bg-paper-2',
  ghost: 'text-ink-2 hover:text-ink hover:bg-paper-2 border border-transparent',
  danger: 'bg-card text-signal border border-signal hover:bg-signal hover:text-paper',
};

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: Variant;
  size?: 'sm' | 'md';
  busy?: boolean;
}

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  { variant = 'primary', size = 'md', busy, className, children, disabled, type = 'button', ...rest },
  ref,
) {
  return (
    <button
      ref={ref}
      type={type}
      disabled={disabled || busy}
      aria-busy={busy || undefined}
      className={cx(
        'inline-flex items-center justify-center gap-2 font-sans font-bold transition-all duration-150',
        'disabled:cursor-not-allowed disabled:opacity-50 disabled:shadow-none',
        size === 'sm' ? 'px-3 py-1.5 text-sm' : 'px-4 py-2.5 text-[0.95rem]',
        variants[variant],
        className,
      )}
      {...rest}
    >
      {busy && <Spinner small />}
      {children}
    </button>
  );
});

export function Spinner({ small, label }: { small?: boolean; label?: string }) {
  return (
    <span role="status" className="inline-flex items-center gap-2">
      <span
        aria-hidden
        className={cx(
          'inline-block animate-spin rounded-full border-2 border-current border-r-transparent',
          small ? 'h-3.5 w-3.5' : 'h-5 w-5',
        )}
      />
      <span className={label ? 'text-sm text-ink-2' : 'sr-only'}>{label ?? 'Loading'}</span>
    </span>
  );
}

const fieldBase =
  'w-full border border-rule bg-card px-3 py-2 text-ink placeholder:text-ink-3 transition-colors focus:border-ink focus:outline-none aria-[invalid=true]:border-signal';

interface FieldProps {
  label: string;
  error?: string;
  hint?: string;
  children: (props: { id: string; 'aria-invalid'?: boolean; 'aria-describedby'?: string }) => ReactNode;
}

/** Label + control + hint + error, wired for screen readers (NFR-02, NFR-06). */
export function Field({ label, error, hint, children }: FieldProps) {
  const id = useId();
  const described = [hint && `${id}-hint`, error && `${id}-error`].filter(Boolean).join(' ') || undefined;
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={id} className="text-sm font-bold text-ink">
        {label}
      </label>
      {children({ id, 'aria-invalid': error ? true : undefined, 'aria-describedby': described })}
      {hint && (
        <p id={`${id}-hint`} className="text-xs text-ink-3">
          {hint}
        </p>
      )}
      {error && (
        <p id={`${id}-error`} role="alert" className="text-sm font-bold text-signal">
          {error}
        </p>
      )}
    </div>
  );
}

export const Input = forwardRef<HTMLInputElement, InputHTMLAttributes<HTMLInputElement>>(function Input(
  { className, ...rest },
  ref,
) {
  return <input ref={ref} className={cx(fieldBase, className)} {...rest} />;
});

export const Select = forwardRef<HTMLSelectElement, SelectHTMLAttributes<HTMLSelectElement>>(function Select(
  { className, children, ...rest },
  ref,
) {
  return (
    <select ref={ref} className={cx(fieldBase, 'pr-8', className)} {...rest}>
      {children}
    </select>
  );
});

export const Textarea = forwardRef<HTMLTextAreaElement, TextareaHTMLAttributes<HTMLTextAreaElement>>(
  function Textarea({ className, ...rest }, ref) {
    return <textarea ref={ref} className={cx(fieldBase, 'min-h-24', className)} {...rest} />;
  },
);

export function Card({ className, children }: { className?: string; children: ReactNode }) {
  return <div className={cx('border border-rule bg-card', className)}>{children}</div>;
}

export function PageHeader({
  eyebrow,
  title,
  children,
}: {
  eyebrow?: string;
  title: string;
  children?: ReactNode;
}) {
  return (
    <header className="mb-8 flex flex-col gap-4 border-b-2 border-ink pb-5 sm:flex-row sm:items-end sm:justify-between animate-rise">
      <div>
        {eyebrow && <p className="eyebrow mb-2">{eyebrow}</p>}
        <h1 className="text-4xl font-semibold leading-none sm:text-5xl">{title}</h1>
      </div>
      {children && <div className="flex flex-wrap gap-2">{children}</div>}
    </header>
  );
}

const statusStyles: Record<BookingStatus, string> = {
  pending: 'bg-wait-soft text-wait border-wait',
  confirmed: 'bg-free-soft text-free border-free',
  completed: 'bg-info-soft text-info border-info',
  rejected: 'bg-signal-soft text-signal border-signal',
  cancelled: 'bg-paper-2 text-ink-2 border-rule line-through decoration-1',
  expired: 'bg-paper-2 text-ink-2 border-rule',
  no_show: 'bg-signal-soft text-signal border-signal',
};

export const statusLabel: Record<BookingStatus, string> = {
  pending: 'Pending',
  confirmed: 'Confirmed',
  completed: 'Completed',
  rejected: 'Rejected',
  cancelled: 'Cancelled',
  expired: 'Expired',
  no_show: 'No-show',
};

export function StatusBadge({ status }: { status: BookingStatus }) {
  return (
    <span className={cx('tabular inline-block border px-2 py-0.5 text-[0.7rem] uppercase tracking-wider', statusStyles[status])}>
      {statusLabel[status]}
    </span>
  );
}

export function Tag({ children, tone = 'neutral' }: { children: ReactNode; tone?: 'neutral' | 'signal' | 'free' | 'wait' }) {
  const tones = {
    neutral: 'border-rule text-ink-2',
    signal: 'border-signal text-signal',
    free: 'border-free text-free',
    wait: 'border-wait text-wait',
  };
  return <span className={cx('tabular inline-block border px-1.5 py-0.5 text-[0.7rem] uppercase tracking-wider', tones[tone])}>{children}</span>;
}

export function LoadingState({ label = 'Loading…' }: { label?: string }) {
  return (
    <div className="flex min-h-40 items-center justify-center border border-dashed border-rule">
      <Spinner label={label} />
    </div>
  );
}

export function EmptyState({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="hatch flex min-h-40 flex-col items-center justify-center gap-2 border border-rule px-6 py-10 text-center">
      <p className="bg-paper px-2 font-display text-xl">{title}</p>
      {children && <div className="bg-paper px-2 text-sm text-ink-2">{children}</div>}
    </div>
  );
}

export function ErrorState({ error, onRetry }: { error: unknown; onRetry?: () => void }) {
  return (
    <div role="alert" className="flex flex-col items-start gap-3 border-l-4 border-signal bg-signal-soft px-5 py-4">
      <p className="font-bold text-signal">Something went wrong</p>
      <p className="text-sm text-ink">{errorMessage(error)}</p>
      {onRetry && (
        <Button size="sm" variant="secondary" onClick={onRetry}>
          Try again
        </Button>
      )}
    </div>
  );
}

export function Notice({ tone = 'info', children }: { tone?: 'info' | 'success' | 'error' | 'warn'; children: ReactNode }) {
  const tones = {
    info: 'border-info bg-info-soft text-ink',
    success: 'border-free bg-free-soft text-ink',
    error: 'border-signal bg-signal-soft text-ink',
    warn: 'border-wait bg-wait-soft text-ink',
  };
  return (
    <div role={tone === 'error' ? 'alert' : 'status'} className={cx('border-l-4 px-4 py-3 text-sm', tones[tone])}>
      {children}
    </div>
  );
}

export function Pagination({
  page,
  pageSize,
  total,
  onChange,
}: {
  page: number;
  pageSize: number;
  total: number;
  onChange: (page: number) => void;
}) {
  const pages = Math.max(1, Math.ceil(total / pageSize));
  if (pages <= 1) return null;
  return (
    <nav aria-label="Pagination" className="mt-6 flex items-center justify-between gap-4">
      <Button size="sm" variant="secondary" disabled={page <= 1} onClick={() => onChange(page - 1)}>
        ← Previous
      </Button>
      <span className="tabular text-sm text-ink-2">
        Page {page} / {pages}
      </span>
      <Button size="sm" variant="secondary" disabled={page >= pages} onClick={() => onChange(page + 1)}>
        Next →
      </Button>
    </nav>
  );
}

export function Tabs<T extends string>({
  tabs,
  value,
  onChange,
  label,
}: {
  tabs: { value: T; label: string }[];
  value: T;
  onChange: (value: T) => void;
  label: string;
}) {
  return (
    <div role="tablist" aria-label={label} className="mb-6 flex flex-wrap gap-0 border-b border-rule">
      {tabs.map((t) => (
        <button
          key={t.value}
          role="tab"
          type="button"
          aria-selected={value === t.value}
          onClick={() => onChange(t.value)}
          className={cx(
            '-mb-px border-b-[3px] px-4 py-2 font-bold transition-colors',
            value === t.value ? 'border-signal text-ink' : 'border-transparent text-ink-3 hover:text-ink',
          )}
        >
          {t.label}
        </button>
      ))}
    </div>
  );
}

/**
 * Confirmation dialog for destructive actions (section 6.5). Uses the native
 * <dialog> element for focus trapping and Escape handling.
 */
export function ConfirmDialog({
  open,
  title,
  children,
  confirmLabel,
  onConfirm,
  onCancel,
  busy,
  tone = 'danger',
}: {
  open: boolean;
  title: string;
  children?: ReactNode;
  confirmLabel: string;
  onConfirm: () => void;
  onCancel: () => void;
  busy?: boolean;
  tone?: 'danger' | 'primary';
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
  }, [open]);
  return (
    <dialog
      ref={ref}
      onCancel={(e) => {
        e.preventDefault();
        onCancel();
      }}
      className="m-auto w-[min(32rem,92vw)] border-2 border-ink bg-card p-0 text-ink shadow-[6px_6px_0_0_var(--color-ink)] backdrop:bg-ink/50"
    >
      <div className="p-6">
        <h2 className="mb-3 text-2xl">{title}</h2>
        <div className="space-y-4 text-sm text-ink-2">{children}</div>
      </div>
      <div className="flex justify-end gap-2 border-t border-rule bg-paper-2 px-6 py-4">
        <Button variant="ghost" onClick={onCancel} disabled={busy}>
          Keep it
        </Button>
        <Button variant={tone === 'danger' ? 'danger' : 'primary'} onClick={onConfirm} busy={busy}>
          {confirmLabel}
        </Button>
      </div>
    </dialog>
  );
}

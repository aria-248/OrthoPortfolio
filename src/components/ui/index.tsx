import { forwardRef, useEffect, useId, useRef, type ButtonHTMLAttributes, type InputHTMLAttributes, type ReactNode, type SelectHTMLAttributes, type TextareaHTMLAttributes } from 'react';
import { createPortal } from 'react-dom';
import { X } from 'lucide-react';
import { cx } from '@/lib/util';

/* ---------------- Button ---------------- */

type Variant = 'primary' | 'secondary' | 'ghost' | 'danger' | 'subtle';
type Size = 'sm' | 'md' | 'lg';

export const Button = forwardRef<HTMLButtonElement, ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant; size?: Size; icon?: ReactNode }>(
  function Button({ variant = 'secondary', size = 'md', icon, className, children, type = 'button', ...rest }, ref) {
    return (
      <button
        ref={ref}
        type={type}
        className={cx(
          'inline-flex items-center justify-center gap-2 rounded-xl font-semibold transition-colors disabled:opacity-45 disabled:pointer-events-none select-none whitespace-nowrap',
          size === 'sm' && 'h-10 px-3 text-sm',
          size === 'md' && 'h-11 px-4 text-[0.9375rem]',
          size === 'lg' && 'h-12 px-5 text-base',
          variant === 'primary' && 'bg-accent text-accent-ink hover:brightness-110 shadow-sm',
          variant === 'secondary' && 'bg-surface border border-line text-ink hover:bg-raised',
          variant === 'ghost' && 'text-ink hover:bg-raised',
          variant === 'subtle' && 'bg-raised text-ink hover:bg-line/60',
          variant === 'danger' && 'bg-danger/10 text-danger hover:bg-danger/15',
          className,
        )}
        {...rest}
      >
        {icon}
        {children}
      </button>
    );
  },
);

export function IconButton({ label, className, children, ...rest }: ButtonHTMLAttributes<HTMLButtonElement> & { label: string }) {
  return (
    <button type="button" aria-label={label} title={label} className={cx('inline-flex h-11 w-11 items-center justify-center rounded-lg text-muted hover:text-ink hover:bg-raised transition-colors', className)} {...rest}>
      {children}
    </button>
  );
}

/* ---------------- Inputs ---------------- */

const fieldBase =
  'w-full rounded-xl border border-line bg-surface px-3 text-ink placeholder:text-muted/70 transition-colors focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/20 disabled:opacity-60';

export const Input = forwardRef<HTMLInputElement, InputHTMLAttributes<HTMLInputElement>>(function Input({ className, ...rest }, ref) {
  return <input ref={ref} className={cx(fieldBase, 'h-11', className)} {...rest} />;
});

export const Textarea = forwardRef<HTMLTextAreaElement, TextareaHTMLAttributes<HTMLTextAreaElement>>(function Textarea({ className, ...rest }, ref) {
  return <textarea ref={ref} className={cx(fieldBase, 'py-2.5 min-h-[96px] leading-relaxed', className)} {...rest} />;
});

export function Select({ className, children, ...rest }: SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <select className={cx(fieldBase, 'h-11 pr-8 appearance-none bg-no-repeat bg-[right_0.6rem_center] bg-[length:16px]', className)} style={{ backgroundImage: "url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='%23888' stroke-width='2'%3E%3Cpath d='m6 9 6 6 6-6'/%3E%3C/svg%3E\")" }} {...rest}>
      {children}
    </select>
  );
}

export function Field({ label, help, error, children, htmlFor, hint }: { label: string; help?: ReactNode; error?: string; children: ReactNode; htmlFor?: string; hint?: ReactNode }) {
  return (
    <div className="space-y-1.5">
      <div className="flex items-baseline justify-between gap-2">
        <label htmlFor={htmlFor} className="text-sm font-medium text-ink">
          {label}
        </label>
        {hint}
      </div>
      {children}
      {error ? <p className="text-sm text-danger">{error}</p> : help ? <p className="text-xs text-muted leading-relaxed">{help}</p> : null}
    </div>
  );
}

export function Toggle({ checked, onChange, label, description, id }: { checked: boolean; onChange: (v: boolean) => void; label: string; description?: ReactNode; id?: string }) {
  const auto = useId();
  const fid = id ?? auto;
  return (
    <div className="flex items-start justify-between gap-4 py-2">
      <div>
        <label htmlFor={fid} className="text-[0.9375rem] font-medium">
          {label}
        </label>
        {description && <p className="text-sm text-muted mt-0.5">{description}</p>}
      </div>
      <button
        id={fid}
        type="button"
        role="switch"
        aria-checked={checked}
        onClick={() => onChange(!checked)}
        className={cx('relative mt-0.5 h-7 w-12 shrink-0 rounded-full transition-colors', checked ? 'bg-accent' : 'bg-muted/60')}
      >
        <span className={cx('absolute left-0 top-0.5 h-6 w-6 rounded-full bg-white shadow transition-transform', checked ? 'translate-x-[22px]' : 'translate-x-0.5')} />
      </button>
    </div>
  );
}

export function Segmented<T extends string>({ value, onChange, options, label }: { value: T; onChange: (v: T) => void; options: { value: T; label: string }[]; label: string }) {
  return (
    <div role="radiogroup" aria-label={label} className="inline-flex rounded-xl bg-raised p-1 gap-1 flex-wrap">
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          role="radio"
          aria-checked={value === o.value}
          onClick={() => onChange(o.value)}
          className={cx('h-10 rounded-lg px-3 text-sm font-medium transition-colors', value === o.value ? 'bg-surface text-ink shadow-sm' : 'text-muted hover:text-ink')}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

/* ---------------- Display ---------------- */

export function Pill({ children, tone = 'neutral', className }: { children: ReactNode; tone?: 'neutral' | 'accent' | 'warn' | 'danger' | 'ok'; className?: string }) {
  return (
    <span
      className={cx(
        'inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-xs font-medium whitespace-nowrap',
        tone === 'neutral' && 'bg-raised text-muted',
        tone === 'accent' && 'bg-accent/12 text-accent',
        tone === 'warn' && 'bg-warn/12 text-warn',
        tone === 'danger' && 'bg-danger/10 text-danger',
        tone === 'ok' && 'bg-ok/12 text-ok',
        className,
      )}
    >
      {children}
    </span>
  );
}

export function DemoBadge() {
  return <Pill tone="warn" className="shrink-0">Demo</Pill>;
}

export function SectionTitle({ children, action, id }: { children: ReactNode; action?: ReactNode; id?: string }) {
  return (
    <div className="flex items-center justify-between gap-3 mb-2">
      <h2 id={id} className="text-sm font-semibold text-muted">
        {children}
      </h2>
      {action}
    </div>
  );
}

export function Empty({ title, children, action }: { title: string; children?: ReactNode; action?: ReactNode }) {
  return (
    <div className="rounded-xl border border-dashed border-line px-6 py-10 text-center">
      <p className="font-medium">{title}</p>
      {children && <div className="mt-1 text-sm text-muted max-w-md mx-auto">{children}</div>}
      {action && <div className="mt-4 flex justify-center">{action}</div>}
    </div>
  );
}

export function PageHeader({ title, subtitle, actions }: { title: string; subtitle?: ReactNode; actions?: ReactNode }) {
  return (
    <header className="flex flex-wrap items-end justify-between gap-3 mb-6">
      <div>
        <h1 className="text-[2rem] leading-[1.1] font-bold tracking-tight">{title}</h1>
        {subtitle && <p className="text-muted mt-1">{subtitle}</p>}
      </div>
      {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
    </header>
  );
}

export function Tabs<T extends string>({ value, onChange, tabs, label }: { value: T; onChange: (v: T) => void; tabs: { value: T; label: string; count?: number }[]; label: string }) {
  return (
    <div role="tablist" aria-label={label} className="flex gap-1 overflow-x-auto scrollbar-none border-b border-line mb-5 -mx-1 px-1">
      {tabs.map((t) => (
        <button
          key={t.value}
          role="tab"
          type="button"
          aria-selected={value === t.value}
          onClick={() => onChange(t.value)}
          className={cx('h-11 shrink-0 px-3 text-sm font-medium border-b-2 -mb-px transition-colors', value === t.value ? 'border-accent text-ink' : 'border-transparent text-muted hover:text-ink')}
        >
          {t.label}
          {t.count !== undefined && <span className="ml-1.5 text-xs text-muted">{t.count}</span>}
        </button>
      ))}
    </div>
  );
}

/* ---------------- Sheet / Dialog ---------------- */

/** Stack of open sheets so only the top one reacts to Escape and traps focus. */
const sheetStack: number[] = [];
let sheetSeq = 0;

export function Sheet({
  open,
  onClose,
  title,
  children,
  footer,
  wide,
  labelledBy,
  dismissable = true,
}: {
  open: boolean;
  onClose: () => void;
  title?: ReactNode;
  children: ReactNode;
  footer?: ReactNode;
  wide?: boolean;
  labelledBy?: string;
  dismissable?: boolean;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const titleId = useId();
  useEffect(() => {
    if (!open) return;
    const myId = ++sheetSeq;
    sheetStack.push(myId);
    const isTop = () => sheetStack[sheetStack.length - 1] === myId;
    const prev = document.activeElement as HTMLElement | null;
    const el = ref.current;
    const focusable = () => Array.from(el?.querySelectorAll<HTMLElement>('button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])') ?? []).filter((x) => !x.hasAttribute('disabled'));
    setTimeout(() => (el?.querySelector<HTMLElement>('[autofocus]') ?? el)?.focus(), 30);
    const onKey = (e: KeyboardEvent) => {
      if (!isTop() || document.querySelector('[role="alertdialog"]')) return;
      if (e.key === 'Escape' && document.querySelector('[role="listbox"]')) return; // the open list closes first
      if (e.key === 'Escape' && dismissable) {
        e.stopPropagation();
        onClose();
      }
      if (e.key === 'Tab') {
        const f = focusable();
        if (!f.length) return;
        if (e.shiftKey && document.activeElement === f[0]) {
          e.preventDefault();
          f[f.length - 1].focus();
        } else if (!e.shiftKey && document.activeElement === f[f.length - 1]) {
          e.preventDefault();
          f[0].focus();
        }
      }
    };
    document.addEventListener('keydown', onKey, true);
    const overflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', onKey, true);
      sheetStack.splice(sheetStack.indexOf(myId), 1);
      document.body.style.overflow = sheetStack.length ? 'hidden' : overflow;
      prev?.focus?.();
    };
  }, [open, onClose, dismissable]);
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-end md:items-stretch md:justify-end" role="presentation">
      <div className="absolute inset-0 bg-black/30 dark:bg-black/50" onClick={dismissable ? onClose : undefined} aria-hidden />
      <div
        ref={ref}
        role="dialog"
        aria-modal="true"
        aria-labelledby={labelledBy ?? (title ? titleId : undefined)}
        tabIndex={-1}
        className={cx(
          'anim-sheet relative flex w-full flex-col bg-bg shadow-2xl outline-none',
          'max-h-[94dvh] rounded-t-3xl md:max-h-none md:h-full md:rounded-none md:border-l md:border-line',
          wide ? 'md:w-[min(760px,92vw)]' : 'md:w-[min(560px,92vw)]',
        )}
      >
        {title !== undefined && (
          <div className="flex items-center justify-between gap-3 border-b border-line px-5 py-3">
            <h2 id={titleId} className="text-base font-semibold truncate">
              {title}
            </h2>
            {dismissable && (
              <IconButton label="Close" onClick={onClose}>
                <X size={20} strokeWidth={1.75} />
              </IconButton>
            )}
          </div>
        )}
        <div className="flex-1 overflow-y-auto overscroll-contain px-5 py-5">{children}</div>
        {footer && <div className="border-t border-line px-5 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] flex flex-wrap items-center justify-end gap-2 bg-bg">{footer}</div>}
      </div>
    </div>
  );
}

export function ConfirmDialog({
  open,
  title,
  body,
  confirmLabel = 'Confirm',
  danger,
  onConfirm,
  onCancel,
  children,
}: {
  open: boolean;
  title: string;
  body?: ReactNode;
  confirmLabel?: string;
  danger?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
  children?: ReactNode;
}) {
  const ref = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!open) return;
    setTimeout(() => ref.current?.focus(), 20);
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onCancel();
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [open, onCancel]);
  if (!open) return null;
  // On the body, so a moving row it was opened from cannot trap it
  return createPortal(
    <div className="fixed inset-0 z-[60] flex items-center justify-center p-4">
      <div className="absolute inset-0 bg-black/35" onClick={onCancel} aria-hidden />
      <div role="alertdialog" aria-modal="true" aria-label={title} className="anim-in relative w-full max-w-md rounded-2xl bg-surface p-6 shadow-2xl border border-line">
        <h2 className="text-lg font-semibold">{title}</h2>
        {body && <div className="mt-2 text-sm text-muted leading-relaxed">{body}</div>}
        {children}
        <div className="mt-6 flex justify-end gap-2">
          <Button onClick={onCancel}>Cancel</Button>
          <Button ref={ref} variant={danger ? 'danger' : 'primary'} onClick={onConfirm}>
            {confirmLabel}
          </Button>
        </div>
      </div>
    </div>,
    document.body,
  );
}

export function Spinner({ className }: { className?: string }) {
  return <span className={cx('inline-block h-4 w-4 animate-spin rounded-full border-2 border-current border-r-transparent', className)} aria-hidden />;
}

export function Notice({ tone = 'neutral', children, icon, className }: { tone?: 'neutral' | 'warn' | 'danger' | 'accent'; children: ReactNode; icon?: ReactNode; className?: string }) {
  return (
    <div
      className={cx(
        'flex gap-3 rounded-xl px-4 py-3 text-sm leading-relaxed',
        tone === 'neutral' && 'bg-raised text-ink',
        tone === 'warn' && 'bg-warn/10 text-ink',
        tone === 'danger' && 'bg-danger/10 text-ink',
        tone === 'accent' && 'bg-accent/10 text-ink',
        className,
      )}
    >
      {icon && <span className={cx('mt-0.5 shrink-0', tone === 'warn' && 'text-warn', tone === 'danger' && 'text-danger', tone === 'accent' && 'text-accent', tone === 'neutral' && 'text-muted')}>{icon}</span>}
      <div className="min-w-0 flex-1">{children}</div>
    </div>
  );
}

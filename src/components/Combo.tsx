import { useEffect, useId, useRef, useState } from 'react';
import { Check, ChevronDown } from 'lucide-react';
import { cx, normalise } from '@/lib/util';
import { Input } from './ui';

/** A list to choose from that also accepts anything typed. The arrow opens the whole list without the keyboard. */
export function Combo({ id, value, options, placeholder, onChange }: { id: string; value: string; options: string[]; placeholder?: string; onChange: (v: string) => void }) {
  const [open, setOpen] = useState(false);
  const [all, setAll] = useState(false);
  const [at, setAt] = useState(-1);
  const list = useId();
  const box = useRef<HTMLDivElement>(null);
  const q = normalise(value);
  const words = q.split(' ').filter(Boolean);
  const exact = options.some((o) => normalise(o) === q);
  const shown = all || !q || exact ? options : options.filter((o) => words.every((w) => normalise(o).includes(w)));
  const visible = open && shown.length > 0;

  useEffect(() => {
    if (!open) return;
    const away = (e: PointerEvent) => !box.current?.contains(e.target as Node) && setOpen(false);
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    document.addEventListener('pointerdown', away);
    document.addEventListener('keydown', esc);
    return () => {
      document.removeEventListener('pointerdown', away);
      document.removeEventListener('keydown', esc);
    };
  }, [open]);
  useEffect(() => {
    if (visible && at >= 0) document.getElementById(`${list}-${at}`)?.scrollIntoView({ block: 'nearest' });
  }, [at, visible, list]);

  const pick = (o: string) => {
    onChange(o);
    setOpen(false);
  };
  return (
    <div ref={box} className="relative" onBlur={(e) => !box.current?.contains(e.relatedTarget as Node) && setOpen(false)}>
      <Input
        id={id}
        role="combobox"
        aria-expanded={visible}
        aria-controls={visible ? list : undefined}
        aria-autocomplete="list"
        aria-activedescendant={visible && at >= 0 ? `${list}-${at}` : undefined}
        value={value}
        placeholder={placeholder}
        autoComplete="off"
        className="pr-12"
        onFocus={() => (setAll(false), setAt(-1))}
        onChange={(e) => {
          onChange(e.target.value);
          setAll(false);
          setAt(-1);
          // Close once the words match an entry exactly, so the list never covers the next field
          setOpen(!!e.target.value && !options.some((o) => normalise(o) === normalise(e.target.value)));
        }}
        onKeyDown={(e) => {
          if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
            e.preventDefault();
            if (!open) setOpen(true);
            else setAt((i) => (i + (e.key === 'ArrowDown' ? 1 : -1) + shown.length) % Math.max(1, shown.length));
          } else if (e.key === 'Enter' && visible && at >= 0) {
            e.preventDefault();
            pick(shown[at]);
          }
        }}
      />
      {options.length > 0 && (
        <button type="button" tabIndex={-1} aria-label="Show the list" onClick={() => (setAll(true), setAt(-1), setOpen((o) => !o))} className="absolute inset-y-0 right-0 flex w-12 items-center justify-center text-muted">
          <ChevronDown size={19} className={cx('transition-transform', visible && 'rotate-180')} />
        </button>
      )}
      {visible && (
        <ul id={list} role="listbox" aria-label={placeholder ?? 'Choices'} className="absolute inset-x-0 top-full z-20 mt-1 max-h-64 overflow-y-auto overscroll-contain rounded-xl border border-line bg-surface py-1 shadow-xl">
          {shown.map((o, i) => (
            <li key={o} id={`${list}-${i}`} role="option" aria-selected={normalise(o) === q} onPointerDown={(e) => e.preventDefault()} onClick={() => pick(o)} className={cx('flex min-h-11 cursor-pointer items-center justify-between gap-2 px-3.5 py-2', i === at ? 'bg-raised' : 'hover:bg-raised')}>
              {o}
              {normalise(o) === q && <Check size={17} className="text-accent" />}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

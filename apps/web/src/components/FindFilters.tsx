import { useId, useState, type ReactNode } from 'react';
import { Check, ChevronDown, SlidersHorizontal } from 'lucide-react';
import {
  COLOR_FAMILIES,
  PATTERNS,
  PLATFORMS,
  type ColorFamily,
  type FindCriteria,
} from '@strato/shared';
import type { Facets } from '../lib/findIndex';

/** The colour each family is shown as. Data, not theme: the same in light and dark. */
export const SWATCHES: Record<ColorFamily, { name: string; hex: string; check: string }> = {
  red: { name: 'Red', hex: '#dc2626', check: '#ffffff' },
  orange: { name: 'Orange', hex: '#c2410c', check: '#ffffff' },
  yellow: { name: 'Yellow', hex: '#d9a21b', check: '#18181b' },
  green: { name: 'Green', hex: '#15803d', check: '#ffffff' },
  teal: { name: 'Teal', hex: '#0f766e', check: '#ffffff' },
  blue: { name: 'Blue', hex: '#1d4ed8', check: '#ffffff' },
  violet: { name: 'Violet', hex: '#6d28d9', check: '#ffffff' },
  pink: { name: 'Pink', hex: '#be185d', check: '#ffffff' },
  black: { name: 'Black', hex: '#18181b', check: '#ffffff' },
  white: { name: 'White', hex: '#f4f4f5', check: '#18181b' },
};

interface FindChipProps {
  label: string;
  selected: boolean;
  onClick: () => void;
  /** Stays focusable so keyboard and screen-reader users can find out why. */
  unavailable?: boolean;
  describedBy?: string;
}

export function FindChip({ label, selected, onClick, unavailable = false, describedBy }: FindChipProps) {
  return (
    <button
      type="button"
      aria-pressed={selected}
      aria-disabled={unavailable || undefined}
      aria-describedby={describedBy}
      onClick={unavailable ? undefined : onClick}
      className={`min-h-[44px] sm:min-h-[32px] min-w-11 px-3 rounded-lg border inline-flex items-center justify-center gap-1.5 text-xs font-medium whitespace-nowrap ui-transition ${
        selected
          ? 'bg-[var(--accent-soft)] text-[var(--accent-soft-fg)] border-[var(--accent)]'
          : unavailable
            ? 'bg-[var(--bg-surface)] text-[var(--text-muted)] border-dashed border-[var(--border-strong)]'
            : 'bg-[var(--bg-surface)] text-[var(--text-primary)] border-[var(--border-input)] hover:bg-[var(--bg-subtle)]'
      }`}
    >
      {selected && <Check className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />}
      {label}
    </button>
  );
}

/** A labelled set of toggles. */
export function FindGroup({
  label,
  children,
  hint,
  labelClassName = 'text-xs font-medium text-[var(--text-muted)]',
}: {
  label: string;
  children: ReactNode;
  hint?: ReactNode;
  labelClassName?: string;
}) {
  const id = useId();
  return (
    <div role="group" aria-labelledby={id} className="space-y-1.5 min-w-0">
      <p id={id} className={labelClassName}>
        {label}
      </p>
      <div className="flex flex-wrap gap-2">{children}</div>
      {hint}
    </div>
  );
}

function Swatch({ color, selected, onClick }: { color: ColorFamily; selected: boolean; onClick: () => void }) {
  const { name, hex, check } = SWATCHES[color];
  return (
    <button
      type="button"
      aria-pressed={selected}
      aria-label={name}
      title={name}
      onClick={onClick}
      className="w-11 h-11 sm:w-8 sm:h-8 rounded-lg flex items-center justify-center focus-visible:outline-offset-[5px] max-sm:focus-visible:outline-offset-0"
    >
      {/* The ring is outside the swatch so forced-colors mode can still recolour it. */}
      <span
        className={`rounded-lg ${selected ? 'outline-2 outline-solid outline-[var(--text-primary)] outline-offset-2' : ''}`}
      >
        <span
          style={{ backgroundColor: hex, color: check }}
          className="w-8 h-8 rounded-lg border border-[var(--border-input)] flex items-center justify-center [forced-color-adjust:none]"
        >
          {selected && <Check className="w-4 h-4" strokeWidth={3} aria-hidden="true" />}
        </span>
      </span>
    </button>
  );
}

const toggle = <T,>(list: T[], value: T, order: readonly T[]) =>
  list.includes(value) ? list.filter((v) => v !== value) : order.filter((v) => v === value || list.includes(v));

interface FindFiltersProps {
  find: FindCriteria;
  /** Values that occur in the current scope. */
  available: Facets;
  onChange: (find: FindCriteria) => void;
}

export function FindFilters({ find, available, onChange }: FindFiltersProps) {
  const [open, setOpen] = useState(false);
  const panelId = useId();

  // A selected value is always offered, so it can be turned off.
  const patterns = PATTERNS.filter((p) => available.patterns.includes(p.id) || find.patterns.includes(p.id));
  const platforms = PLATFORMS.filter((p) => available.platforms.includes(p.id) || find.platform === p.id);
  const colors = COLOR_FAMILIES.filter((c) => available.colors.includes(c) || find.colors.includes(c));
  if (!patterns.length && !platforms.length && !colors.length) return null;

  const active = find.patterns.length + (find.platform ? 1 : 0) + find.colors.length;

  return (
    <div className="mb-6" data-testid="find-filters">
      <button
        type="button"
        aria-expanded={open}
        aria-controls={panelId}
        onClick={() => setOpen((prev) => !prev)}
        className="md:hidden min-h-[44px] px-3.5 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-input)] text-[var(--text-primary)] text-sm font-medium inline-flex items-center gap-2 hover:bg-[var(--bg-subtle)] ui-transition"
      >
        <SlidersHorizontal className="w-4 h-4" aria-hidden="true" />
        <span>{active ? `Filters, ${active} active` : 'Filters'}</span>
        <ChevronDown className={`w-4 h-4 ${open ? 'rotate-180' : ''}`} aria-hidden="true" />
      </button>

      <div
        id={panelId}
        className={`${open ? 'flex mt-3' : 'hidden'} md:flex md:mt-0 flex-col md:flex-row md:flex-wrap md:items-start gap-x-7 gap-y-4`}
      >
        {patterns.length > 0 && (
          <FindGroup label="Pattern">
            {patterns.map((p) => (
              <FindChip
                key={p.id}
                label={p.label}
                selected={find.patterns.includes(p.id)}
                onClick={() =>
                  onChange({ ...find, patterns: toggle(find.patterns, p.id, PATTERNS.map((x) => x.id)) })
                }
              />
            ))}
          </FindGroup>
        )}
        {platforms.length > 0 && (
          <FindGroup label="Platform">
            {platforms.map((p) => (
              <FindChip
                key={p.id}
                label={p.label}
                selected={find.platform === p.id}
                onClick={() => onChange({ ...find, platform: find.platform === p.id ? null : p.id })}
              />
            ))}
          </FindGroup>
        )}
        {colors.length > 0 && (
          <FindGroup label="Colour">
            {colors.map((c) => (
              <Swatch
                key={c}
                color={c}
                selected={find.colors.includes(c)}
                onClick={() => onChange({ ...find, colors: toggle(find.colors, c, COLOR_FAMILIES) })}
              />
            ))}
          </FindGroup>
        )}
      </div>
    </div>
  );
}

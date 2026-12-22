import { useId } from 'react';
import { MAX_PATTERNS, PATTERNS, PLATFORMS, itemColors, type Item } from '@strato/shared';
import { showsSuggestion, type FindDraft } from '../lib/findSave';
import { FindChip, FindGroup, SWATCHES } from './FindFilters';

const SUGGESTED = 'Suggested from the title, note, tags and link. Save to keep.';

interface DetailFindFieldsProps {
  item: Item;
  draft: FindDraft;
  onChange: (draft: FindDraft) => void;
}

/** Pattern and platform as editable chips, plus the colours found in the image. */
export function DetailFindFields({ item, draft, onChange }: DetailFindFieldsProps) {
  const patternHint = useId();
  const platformHint = useId();
  const limitHint = useId();
  const colorsLabel = useId();
  const suggested = showsSuggestion(item, draft);
  const full = draft.patterns.length >= MAX_PATTERNS;
  const colors = itemColors(item);
  const hintClass = 'text-xs text-[var(--text-secondary)]';
  // Same as the other field labels in the dialog.
  const labelClass = 'text-sm font-medium text-[var(--text-primary)]';
  const describedBy = (...ids: (string | false)[]) => ids.filter(Boolean).join(' ') || undefined;

  return (
    <>
      <FindGroup
        label="Pattern"
        labelClassName={labelClass}
        hint={
          <>
            {suggested.patterns && (
              <p id={patternHint} className={hintClass}>
                {SUGGESTED}
              </p>
            )}
            {full && (
              <p id={limitHint} className={hintClass}>
                Up to {MAX_PATTERNS} patterns. Remove one to add another.
              </p>
            )}
          </>
        }
      >
        {PATTERNS.map((p) => {
          const selected = draft.patterns.includes(p.id);
          return (
            <FindChip
              key={p.id}
              label={p.label}
              selected={selected}
              unavailable={full && !selected}
              describedBy={describedBy(suggested.patterns && patternHint, full && !selected && limitHint)}
              onClick={() =>
                onChange({
                  ...draft,
                  patterns: PATTERNS.map((x) => x.id).filter((id) =>
                    id === p.id ? !selected : draft.patterns.includes(id)
                  ),
                })
              }
            />
          );
        })}
      </FindGroup>

      <FindGroup
        label="Platform"
        labelClassName={labelClass}
        hint={
          suggested.platform && (
            <p id={platformHint} className={hintClass}>
              {SUGGESTED}
            </p>
          )
        }
      >
        {[...PLATFORMS, { id: null, label: 'None' }].map((p) => (
          <FindChip
            key={p.label}
            label={p.label}
            selected={draft.platform === p.id}
            describedBy={describedBy(suggested.platform && platformHint)}
            onClick={() => onChange({ ...draft, platform: p.id })}
          />
        ))}
      </FindGroup>

      {colors.length > 0 && (
        <div className="space-y-1.5">
          <p id={colorsLabel} className={labelClass}>
            Colours
          </p>
          <ul aria-labelledby={colorsLabel} className="flex flex-wrap gap-x-3 gap-y-1.5">
            {colors.map((c) => (
              <li key={c} className="inline-flex items-center gap-1.5 text-xs text-[var(--text-primary)]">
                <span
                  aria-hidden="true"
                  style={{ backgroundColor: SWATCHES[c].hex }}
                  className="w-4 h-4 rounded border border-[var(--border-input)] [forced-color-adjust:none]"
                />
                {SWATCHES[c].name}
              </li>
            ))}
          </ul>
        </div>
      )}
    </>
  );
}

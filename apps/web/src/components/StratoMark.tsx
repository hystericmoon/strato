interface StratoMarkProps {
  className?: string;
}

// Geometry mirrors packages/shared/brand/strato-mark.svg.
export function StratoMark({ className = 'w-4 h-4' }: StratoMarkProps) {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" className={className}>
      <rect x="9" y="3" width="13" height="5" rx="2.5" />
      <rect x="2" y="9.5" width="20" height="5" rx="2.5" />
      <rect x="2" y="16" width="13" height="5" rx="2.5" />
    </svg>
  );
}

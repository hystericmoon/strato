interface StratoMarkProps {
  className?: string;
}

export function StratoMark({ className = 'w-4 h-4' }: StratoMarkProps) {
  return (
    <svg
      viewBox="0 0 20 20"
      fill="none"
      aria-hidden="true"
      className={className}
    >
      <rect x="3" y="3.5" width="14" height="3.25" rx="1" fill="currentColor" />
      <rect x="3" y="8.375" width="10.5" height="3.25" rx="1" fill="currentColor" opacity="0.72" />
      <rect x="3" y="13.25" width="7" height="3.25" rx="1" fill="currentColor" opacity="0.45" />
    </svg>
  );
}

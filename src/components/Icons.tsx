/**
 * Minimal custom geometric SVG primitives (1.5px stroke, Swiss style).
 * Strictly zero Lucide / Lucide React imports per project specification.
 */
interface IconProps {
  className?: string;
}

export function BrandMark({ className = 'w-5 h-5' }: IconProps) {
  return (
    <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
      <rect x="2" y="2" width="9" height="9" rx="1.5" fill="currentColor" />
      <rect x="13" y="2" width="9" height="9" rx="1.5" stroke="currentColor" strokeWidth="2" />
      <rect x="2" y="13" width="9" height="9" rx="1.5" stroke="currentColor" strokeWidth="2" />
      <rect x="13" y="13" width="9" height="9" rx="1.5" fill="#2563EB" />
    </svg>
  );
}

export function IconGrid({ className = 'w-4 h-4' }: IconProps) {
  return (
    <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.4" className={className} aria-hidden="true">
      <rect x="1.75" y="1.75" width="5" height="5" rx="0.75" />
      <rect x="9.25" y="1.75" width="5" height="5" rx="0.75" />
      <rect x="1.75" y="9.25" width="5" height="5" rx="0.75" />
      <rect x="9.25" y="9.25" width="5" height="5" rx="0.75" />
    </svg>
  );
}

export function IconLayers({ className = 'w-4 h-4' }: IconProps) {
  return (
    <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.4" className={className} aria-hidden="true">
      <path d="M8 2L14 5.2L8 8.4L2 5.2L8 2Z" />
      <path d="M2 8.2L8 11.4L14 8.2" />
      <path d="M2 11.2L8 14.4L14 11.2" />
    </svg>
  );
}

export function IconFlow({ className = 'w-4 h-4' }: IconProps) {
  return (
    <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.4" className={className} aria-hidden="true">
      <rect x="1.5" y="2" width="4.5" height="3.5" rx="0.75" />
      <rect x="10" y="6.25" width="4.5" height="3.5" rx="0.75" />
      <rect x="1.5" y="10.5" width="4.5" height="3.5" rx="0.75" />
      <path d="M6 3.75H8V12.25H6M8 8H10" />
    </svg>
  );
}

export function IconPalette({ className = 'w-4 h-4' }: IconProps) {
  return (
    <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.4" className={className} aria-hidden="true">
      <rect x="2" y="2" width="12" height="12" rx="1.5" />
      <path d="M2 7H14M7 7V14" />
    </svg>
  );
}

export function IconCode({ className = 'w-4 h-4' }: IconProps) {
  return (
    <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.4" className={className} aria-hidden="true">
      <path d="M5.5 4.5L2 8L5.5 11.5" />
      <path d="M10.5 4.5L14 8L10.5 11.5" />
      <path d="M9 3L7 13" />
    </svg>
  );
}

export function IconBars({ className = 'w-4 h-4' }: IconProps) {
  return (
    <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.4" className={className} aria-hidden="true">
      <path d="M2.5 13.5V9.5M6.25 13.5V5.5M10 13.5V7.5M13.75 13.5V2.5" />
    </svg>
  );
}

export function IconList({ className = 'w-4 h-4' }: IconProps) {
  return (
    <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.4" className={className} aria-hidden="true">
      <path d="M2 4H14M2 8H14M2 12H10" />
    </svg>
  );
}

export function IconCard({ className = 'w-4 h-4' }: IconProps) {
  return (
    <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.4" className={className} aria-hidden="true">
      <rect x="1.5" y="3" width="13" height="10" rx="1.25" />
      <path d="M1.5 6.5H14.5" />
    </svg>
  );
}

export function IconSliders({ className = 'w-4 h-4' }: IconProps) {
  return (
    <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.4" className={className} aria-hidden="true">
      <path d="M2 4.5H14M2 11.5H14" />
      <rect x="4.5" y="2.75" width="3" height="3.5" fill="#fff" />
      <rect x="8.5" y="9.75" width="3" height="3.5" fill="#fff" />
    </svg>
  );
}

export function IconPlus({ className = 'w-3.5 h-3.5' }: IconProps) {
  return (
    <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.6" className={className} aria-hidden="true">
      <path d="M8 2.5V13.5M2.5 8H13.5" />
    </svg>
  );
}

export function IconSearch({ className = 'w-3.5 h-3.5' }: IconProps) {
  return (
    <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" className={className} aria-hidden="true">
      <circle cx="7" cy="7" r="4.5" />
      <path d="M10.5 10.5L14 14" />
    </svg>
  );
}

export function IconClose({ className = 'w-4 h-4' }: IconProps) {
  return (
    <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" className={className} aria-hidden="true">
      <path d="M3.5 3.5L12.5 12.5M12.5 3.5L3.5 12.5" />
    </svg>
  );
}

export function IconMenu({ className = 'w-4 h-4' }: IconProps) {
  return (
    <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" className={className} aria-hidden="true">
      <path d="M2 4H14M2 8H14M2 12H14" />
    </svg>
  );
}

export function IconPlug({ className = 'w-4 h-4' }: IconProps) {
  return (
    <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.4" className={className} aria-hidden="true">
      <rect x="4" y="5" width="8" height="6" rx="1" />
      <path d="M6 2.5V5M10 2.5V5M8 11V14" />
    </svg>
  );
}

export function IconCopy({ className = 'w-3.5 h-3.5' }: IconProps) {
  return (
    <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.4" className={className} aria-hidden="true">
      <rect x="5" y="5" width="8.5" height="8.5" rx="1" />
      <path d="M10.5 5V3.25C10.5 2.83579 10.1642 2.5 9.75 2.5H3.25C2.83579 2.5 2.5 2.83579 2.5 3.25V9.75C2.5 10.1642 2.83579 10.5 3.25 10.5H5" />
    </svg>
  );
}

export function IconCheck({ className = 'w-3.5 h-3.5' }: IconProps) {
  return (
    <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.8" className={className} aria-hidden="true">
      <path d="M2.5 8.5L6.25 12.25L13.5 4" />
    </svg>
  );
}

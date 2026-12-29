import React from 'react';
import { MARK_DOT, MARK_T, MARK_VIEWBOX } from './tracklyMark';

interface Props {
  /** width and height in pixels */
  size?: number;
  /**
   * What it sits on.
   * - surface: light backgrounds. Green "t" (cream in dark mode).
   * - primary: the brand-color panels (login hero). Cream "t" (green in dark mode, where the panel turns amber).
   */
  on?: 'surface' | 'primary';
  /** Leave it unset when the word "Trackly" is right next to it; otherwise screen readers read "Trackly". */
  label?: string;
  className?: string;
}

/** The Trackly symbol: a lowercase green "t" with an amber dot. The "t" follows currentColor. */
export default function TracklyLogo({ size = 32, on = 'surface', label, className = '' }: Props) {
  const tone = on === 'primary'
    ? 'text-[#F5F1E8] dark:text-[#0F3E37]'
    : 'text-[#0F3E37] dark:text-[#F5F1E8]';
  // on the amber panel of dark mode an amber dot would vanish, so there it takes the color of the "t"
  const dot = on === 'primary' ? 'fill-[#F8B03D] dark:fill-current' : 'fill-[#F8B03D]';
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox={MARK_VIEWBOX}
      width={size}
      height={size}
      className={`shrink-0 ${tone} ${className}`}
      role={label ? 'img' : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : true}
      focusable="false"
      data-testid="trackly-logo"
    >
      <path d={MARK_T} fill="currentColor" />
      <circle cx={MARK_DOT.cx} cy={MARK_DOT.cy} r={MARK_DOT.r} className={dot} />
    </svg>
  );
}

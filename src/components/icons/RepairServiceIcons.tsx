import React from 'react';

interface IconProps {
  className?: string;
}

export function FrontGlassIcon({ className }: IconProps) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden="true"
    >
      <rect x="4" y="5" width="12" height="17" rx="2" />
      <path d="M8 5V4a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2v13a2 2 0 0 1-2 2h-2" />
      <path d="M12.5 6.5l3-2" />
    </svg>
  );
}

export function VerticalLaserScanIcon({ className }: IconProps) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden="true"
    >
      <rect x="5" y="2" width="14" height="20" rx="2.5" />
      <line x1="12" y1="4.5" x2="12" y2="19.5" />
      <path d="M8.5 12h7" />
      <path d="M10 7.5h4" />
      <path d="M10 16.5h4" />
    </svg>
  );
}

export function FlexCableIcon({ className }: IconProps) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden="true"
    >
      <rect x="4" y="3" width="8" height="4" rx="1" />
      <path d="M9.5 7v2.5a1 1 0 0 0 1 1h6a1 1 0 0 1 1 1V17" />
      <path d="M6.5 7v5.5a1 1 0 0 0 1 1h6a1 1 0 0 1 1 1V17" />
      <rect x="12" y="17" width="8" height="4" rx="1" />
    </svg>
  );
}

export function ScreenGlitchIcon({ className }: IconProps) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden="true"
    >
      <rect x="5" y="2" width="14" height="20" rx="2.5" />
      <path d="M12 7.5v4.5" />
      <path d="M12 15.5h.01" />
      <path d="M8 10h1.5" />
      <path d="M14.5 13.5H16" />
    </svg>
  );
}

export function BackGlassIcon({ className }: IconProps) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden="true"
    >
      <rect x="5" y="2" width="14" height="20" rx="2.5" />
      <rect x="7.5" y="4.5" width="5" height="5" rx="1.2" />
      <path d="M9.5 17.5l5.5-5.5" />
      <path d="M12.5 18.5l3-3" />
    </svg>
  );
}

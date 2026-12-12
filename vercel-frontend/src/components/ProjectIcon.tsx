import React from 'react';

interface ProjectIconProps {
  seed: string;
  className?: string;
}

function hashSeed(str: string): number {
  let hash = 0;
  for (let i = 0; i < str.length; i++) {
    hash = (hash * 31 + str.charCodeAt(i)) >>> 0;
  }
  return hash;
}

export function ProjectIcon({ seed, className = '' }: ProjectIconProps) {
  const variant = hashSeed(seed || 'acme') % 6;

  return (
    <div
      className={`h-9 w-9 rounded-[8px] border border-[#292929] bg-[#111111] flex items-center justify-center shrink-0 text-[#FAFAFA] ${className}`}
      aria-hidden="true"
    >
      {variant === 0 && (
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none">
          <path d="M12 3L15.5 6.5L12 10L8.5 6.5L12 3Z" fill="currentColor" />
          <path d="M12 14L15.5 17.5L12 21L8.5 17.5L12 14Z" fill="currentColor" />
          <path d="M3 12L6.5 8.5L10 12L6.5 15.5L3 12Z" fill="currentColor" opacity="0.7" />
          <path d="M14 12L17.5 8.5L21 12L17.5 15.5L14 12Z" fill="currentColor" opacity="0.7" />
        </svg>
      )}
      {variant === 1 && (
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none">
          <path
            d="M12 3L20 7.5V16.5L12 21L4 16.5V7.5L12 3Z"
            stroke="currentColor"
            strokeWidth="1.75"
            strokeLinejoin="round"
          />
          <path
            d="M12 12L20 7.5M12 12V21M12 12L4 7.5"
            stroke="currentColor"
            strokeWidth="1.5"
            opacity="0.7"
          />
        </svg>
      )}
      {variant === 2 && (
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none">
          <path
            d="M12 3L19.8 7.5V16.5L12 21L4.2 16.5V7.5L12 3Z"
            fill="currentColor"
            fillOpacity="0.16"
            stroke="currentColor"
            strokeWidth="1.75"
          />
          <circle cx="12" cy="12" r="3" fill="currentColor" />
        </svg>
      )}
      {variant === 3 && (
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none">
          <path
            d="M12 4L20.5 19H3.5L12 4Z"
            stroke="currentColor"
            strokeWidth="1.75"
            strokeLinejoin="round"
          />
          <path
            d="M12 10L16 17H8L12 10Z"
            fill="currentColor"
            opacity="0.75"
          />
        </svg>
      )}
      {variant === 4 && (
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none">
          <rect x="4" y="4" width="7" height="7" rx="1.5" fill="currentColor" />
          <rect x="13" y="4" width="7" height="7" rx="1.5" fill="currentColor" opacity="0.45" />
          <rect x="4" y="13" width="7" height="7" rx="1.5" fill="currentColor" opacity="0.45" />
          <rect x="13" y="13" width="7" height="7" rx="1.5" fill="currentColor" />
        </svg>
      )}
      {variant === 5 && (
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none">
          <circle cx="12" cy="12" r="8" stroke="currentColor" strokeWidth="1.75" />
          <path d="M12 4V20M4 12H20" stroke="currentColor" strokeWidth="1.5" opacity="0.65" />
          <circle cx="12" cy="12" r="2.5" fill="currentColor" />
        </svg>
      )}
    </div>
  );
}

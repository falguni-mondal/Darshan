'use client';

export default function DiyaMark({ className = 'w-8 h-8' }) {
  return (
    <svg
      viewBox="0 0 64 64"
      fill="none"
      aria-hidden="true"
      className={className}
    >
      <circle
        cx="32"
        cy="32"
        r="29"
        fill="#141A26"
        stroke="#1E7E7A"
        strokeWidth="2.5"
      />
      <circle cx="32" cy="26" r="14" fill="#E6A832" fillOpacity="0.16" />
      <path
        d="M32 13C32 13 40 22.2 40 28.5C40 32.918 36.418 36.5 32 36.5C27.582 36.5 24 32.918 24 28.5C24 22.2 32 13 32 13Z"
        fill="#E6A832"
      />
      <path
        d="M32 20.5C32 20.5 36 25.5 36 29C36 31.209 34.209 33 32 33C29.791 33 28 31.209 28 29C28 25.5 32 20.5 32 20.5Z"
        fill="#F5EFE6"
      />
      <path
        d="M17.5 39.5C17.5 38.672 18.172 38 19 38H45C45.828 38 46.5 38.672 46.5 39.5C46.5 46.404 40.008 52 32 52C23.992 52 17.5 46.404 17.5 39.5Z"
        fill="#1E7E7A"
      />
      <path
        d="M21.5 40.5H42.5C41.6 45 37.3 48.5 32 48.5C26.7 48.5 22.4 45 21.5 40.5Z"
        fill="#E6A832"
      />
    </svg>
  );
}
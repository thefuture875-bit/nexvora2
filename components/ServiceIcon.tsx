import type { ReactNode } from 'react';

const icons: Record<string, ReactNode> = {
  engineering: (
    <>
      <path d="M12 3.5 19 20H5z" />
      <path d="M9.2 14h5.6M12 9.5v4.5" />
    </>
  ),
  software: (
    <>
      <path d="M8.5 8 4.5 12l4 4" />
      <path d="M15.5 8l4 4-4 4" />
      <path d="M13.5 5.5 10.5 18.5" />
    </>
  ),
  ai: (
    <>
      <path d="M12 3.5l1.9 5.6L19.5 11l-5.6 1.9L12 18.5l-1.9-5.6L4.5 11l5.6-1.9z" />
      <circle cx="18.5" cy="5.5" r="1.3" />
    </>
  ),
  design: (
    <>
      <path d="M12 3.5l7 7-8 8-5 1 1-5z" />
      <path d="M14.5 6l3.5 3.5" />
    </>
  ),
  '3d': (
    <>
      <path d="M12 3.5l8 4.5v8L12 20.5 4 16V8z" />
      <path d="M12 12l8-4M12 12v8.5M12 12 4 8" />
    </>
  ),
  consulting: (
    <>
      <circle cx="12" cy="12" r="8.5" />
      <path d="M15.5 8.5 13 13l-4.5 2.5L11 11z" />
    </>
  ),
};

export default function ServiceIcon({ name }: { name: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      width="26"
      height="26"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.8}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
    >
      {icons[name] ?? icons.software}
    </svg>
  );
}

// The portal mark: a rising path through three points (a "golden path").
// The same drawing is used by the favicons in packages/app/public.
export const LogoIcon = ({ size = 32 }: { size?: number }) => (
  <svg
    xmlns="http://www.w3.org/2000/svg"
    width={size}
    height={size}
    viewBox="0 0 32 32"
    aria-hidden="true"
    focusable="false"
  >
    <rect width="32" height="32" rx="8" fill="#4F46E5" />
    <path
      d="M8 23 L14 15 L19 19 L24 9"
      fill="none"
      stroke="#FFFFFF"
      strokeWidth="2.5"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
    <circle cx="8" cy="23" r="2.75" fill="#FFFFFF" />
    <circle cx="24" cy="9" r="2.75" fill="#FFFFFF" />
  </svg>
);

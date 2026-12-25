export function MoodMdLogo({ className = 'h-9 w-9' }: { className?: string }) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 256 256"
      className={className}
      aria-hidden="true"
    >
      <rect width="256" height="256" rx="56" fill="#1C1917" />
      <rect x="54" y="64" width="96" height="72" rx="14" fill="#F5F5F4" fillOpacity="0.22" />
      <rect x="84" y="92" width="96" height="72" rx="14" fill="#F5F5F4" fillOpacity="0.5" />
      <rect x="108" y="120" width="96" height="72" rx="14" fill="#FAFAF9" />
    </svg>
  );
}

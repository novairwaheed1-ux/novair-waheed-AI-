interface NovairMarkProps {
  size?: number;
  className?: string;
}

export function NovairMark({ size = 22, className = '' }: NovairMarkProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 28 28"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-hidden="true"
    >
      <rect
        x="1.5"
        y="1.5"
        width="25"
        height="25"
        rx="7"
        stroke="currentColor"
        strokeOpacity="0.2"
        strokeWidth="1.25"
      />
      <path
        d="M8.5 19.5V8.5L19.5 19.5V8.5"
        stroke="currentColor"
        strokeWidth="2.1"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <circle cx="19.5" cy="8.5" r="2" fill="#C8FF2E" />
      <circle cx="8.5" cy="19.5" r="1.4" fill="#FF4D9D" />
    </svg>
  );
}

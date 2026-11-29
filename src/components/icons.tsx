interface IconProps {
  className?: string;
}

function base(className: string | undefined, path: React.ReactNode, viewBox = '0 0 24 24') {
  return (
    <svg
      className={className ?? 'w-4 h-4'}
      viewBox={viewBox}
      fill="none"
      stroke="currentColor"
      strokeWidth={1.8}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {path}
    </svg>
  );
}

export function HomeIcon({ className }: IconProps) {
  return base(
    className,
    <>
      <path d="M3 10.5 12 3l9 7.5" />
      <path d="M5 9.5V20a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1V9.5" />
      <path d="M9 20v-6h6v6" />
    </>
  );
}

export function DownloadIcon({ className }: IconProps) {
  return base(
    className,
    <>
      <path d="M12 3v12" />
      <path d="m7 10 5 5 5-5" />
      <path d="M4 20h16" />
    </>
  );
}

export function LogsIcon({ className }: IconProps) {
  return base(
    className,
    <>
      <path d="M8 6h13" />
      <path d="M8 12h13" />
      <path d="M8 18h13" />
      <path d="M3.5 6h.01M3.5 12h.01M3.5 18h.01" />
    </>
  );
}

export function SettingsIcon({ className }: IconProps) {
  return base(
    className,
    <>
      <circle cx="12" cy="12" r="3" />
      <path d="M19.4 15a1.7 1.7 0 0 0 .34 1.87l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.7 1.7 0 0 0-1.87-.34 1.7 1.7 0 0 0-1 1.55V21a2 2 0 1 1-4 0v-.09a1.7 1.7 0 0 0-1.11-1.55 1.7 1.7 0 0 0-1.87.34l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06A1.7 1.7 0 0 0 4.6 15a1.7 1.7 0 0 0-1.55-1H3a2 2 0 1 1 0-4h.09A1.7 1.7 0 0 0 4.6 8.89a1.7 1.7 0 0 0-.34-1.87l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.7 1.7 0 0 0 1.87.34h.09A1.7 1.7 0 0 0 10.11 3V3a2 2 0 1 1 4 0v.09c0 .68.4 1.3 1 1.55.61.26 1.32.11 1.87-.34l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.7 1.7 0 0 0-.34 1.87v.09c.26.61.88 1 1.55 1H21a2 2 0 1 1 0 4h-.09c-.68 0-1.3.4-1.51 1Z" />
    </>
  );
}

export function ClipboardIcon({ className }: IconProps) {
  return base(
    className,
    <>
      <rect x="8" y="2" width="8" height="4" rx="1" />
      <path d="M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2" />
    </>
  );
}

export function InboxIcon({ className }: IconProps) {
  return base(
    className ?? 'w-10 h-10',
    <>
      <path d="M22 12h-5l-2 3h-6l-2-3H2" />
      <path d="M5.45 5.11 2 12v6a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-6l-3.45-6.89A2 2 0 0 0 16.76 4H7.24a2 2 0 0 0-1.79 1.11Z" />
    </>
  );
}

export function CheckCircleIcon({ className }: IconProps) {
  return base(
    className ?? 'w-10 h-10',
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="m8.5 12.5 2.5 2.5 5-5.5" />
    </>
  );
}

export function CheckIcon({ className }: IconProps) {
  return base(
    className,
    <>
      <path d="m4.5 12.5 5 5 10-11" />
    </>
  );
}

export function XIcon({ className }: IconProps) {
  return base(
    className,
    <>
      <path d="M18 6 6 18M6 6l12 12" />
    </>
  );
}

export function ArrowRightIcon({ className }: IconProps) {
  return base(
    className,
    <>
      <path d="M5 12h14" />
      <path d="m13 6 6 6-6 6" />
    </>
  );
}

export function WarningIcon({ className }: IconProps) {
  return base(
    className,
    <>
      <path d="M12 3 2.5 20h19L12 3Z" />
      <path d="M12 9.5V14" />
      <path d="M12 17h.01" />
    </>
  );
}

export function LogoutIcon({ className }: IconProps) {
  return base(
    className,
    <>
      <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" />
      <path d="m16 17 5-5-5-5" />
      <path d="M21 12H9" />
    </>
  );
}

export function FilmIcon({ className }: IconProps) {
  return base(
    className,
    <>
      <rect x="2.5" y="4" width="19" height="16" rx="2.5" />
      <path d="M7 4v16M17 4v16M2.5 9H7M2.5 15H7M17 9h4.5M17 15h4.5" />
    </>
  );
}

export function TvIcon({ className }: IconProps) {
  return base(
    className,
    <>
      <rect x="2.5" y="6" width="19" height="12.5" rx="2" />
      <path d="m8.5 20.5 3.5-2 3.5 2" />
    </>
  );
}

export function FolderIcon({ className }: IconProps) {
  return base(
    className,
    <>
      <path d="M2.25 12.75V12A2.25 2.25 0 0 1 4.5 9.75h15A2.25 2.25 0 0 1 21.75 12v.75m-8.69-6.44-2.12-2.12a1.5 1.5 0 0 0-1.061-.44H4.5A2.25 2.25 0 0 0 2.25 6v12a2.25 2.25 0 0 0 2.25 2.25h15A2.25 2.25 0 0 0 21.75 18V9a2.25 2.25 0 0 0-2.25-2.25h-5.379a1.5 1.5 0 0 1-1.06-.44Z" />
    </>
  );
}

export function SparklesIcon({ className }: IconProps) {
  return base(
    className,
    <>
      <path d="M12 3v3M12 18v3M3 12h3M18 12h3M5.6 5.6l2.1 2.1M16.3 16.3l2.1 2.1M18.4 5.6l-2.1 2.1M7.7 16.3l-2.1 2.1" />
      <circle cx="12" cy="12" r="3.2" />
    </>
  );
}

export function KeyIcon({ className }: IconProps) {
  return base(
    className,
    <>
      <circle cx="8" cy="15" r="4.5" />
      <path d="m11.2 11.8 8.3-8.3" />
      <path d="m17 5 2.5 2.5M14.5 7.5 17 10" />
    </>
  );
}

export function PlusIcon({ className }: IconProps) {
  return base(
    className,
    <>
      <path d="M12 5v14M5 12h14" />
    </>
  );
}

export function TrashIcon({ className }: IconProps) {
  return base(
    className,
    <>
      <path d="M4 7h16" />
      <path d="M9 7V5a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2" />
      <path d="M6.5 7l.8 12a2 2 0 0 0 2 1.8h5.4a2 2 0 0 0 2-1.8l.8-12" />
      <path d="M10 11v6M14 11v6" />
    </>
  );
}

export function ClockIcon({ className }: IconProps) {
  return base(
    className,
    <>
      <circle cx="12" cy="12" r="8.5" />
      <path d="M12 7.5V12l3 2" />
    </>
  );
}

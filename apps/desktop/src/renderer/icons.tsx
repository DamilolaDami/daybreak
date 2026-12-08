// Inline 16px stroke icons. Buttons render them aria-hidden.
import type { ReactNode } from 'react';

const Svg = ({ children }: { children: ReactNode }) => (
  <svg
    viewBox="0 0 16 16"
    fill="none"
    stroke="currentColor"
    strokeWidth={1.5}
    strokeLinecap="round"
    strokeLinejoin="round"
  >
    {children}
  </svg>
);

export const PlusIcon = () => (
  <Svg>
    <path d="M8 3v10M3 8h10" />
  </Svg>
);
export const RefreshIcon = () => (
  <Svg>
    <path d="M13 8a5 5 0 1 1-1.5-3.6M13 2.5v2.5h-2.5" />
  </Svg>
);
export const ThemeIcon = () => (
  <Svg>
    <circle cx="8" cy="8" r="5.5" />
    <path d="M8 2.5a5.5 5.5 0 0 0 0 11z" fill="currentColor" />
  </Svg>
);
export const SunriseIcon = () => (
  <Svg>
    <path d="M1.5 12.5h13M4.5 12.5a3.5 3.5 0 0 1 7 0M8 2.5v3M3 5.5l1.4 1.4M13 5.5l-1.4 1.4" />
  </Svg>
);
export const InboxIcon = () => (
  <Svg>
    <path d="M2 9.5 3.6 3.6a1 1 0 0 1 1-.6h6.8a1 1 0 0 1 1 .6L14 9.5v3a1 1 0 0 1-1 1H3a1 1 0 0 1-1-1z" />
    <path d="M2 9.5h3.5l1 1.5h3l1-1.5H14" />
  </Svg>
);
export const BugIcon = () => (
  <Svg>
    <rect x="4.5" y="5" width="7" height="8.5" rx="3.5" />
    <path d="M6 5V4a2 2 0 0 1 4 0v1M2 9h2.5M11.5 9H14M2.5 5.5l2 1M13.5 5.5l-2 1M2.5 13l2-1.5M13.5 13l-2-1.5" />
  </Svg>
);
export const ChartIcon = () => (
  <Svg>
    <path d="M2 13.5h12M3.5 11 6.5 7.5l2.5 2 4-5" />
  </Svg>
);
export const StoreIcon = () => (
  <Svg>
    <path d="M2.5 6 3.5 2.5h9l1 3.5M2.5 6v7.5h11V6M2.5 6a1.8 1.8 0 0 0 3.7 0 1.8 1.8 0 0 0 3.6 0 1.8 1.8 0 0 0 3.7 0" />
  </Svg>
);
export const PlanIcon = () => (
  <Svg>
    <rect x="3" y="2.5" width="10" height="11.5" rx="1.5" />
    <path d="M5.5 6.5 6.5 7.5 8.5 5.5M5.5 10.5h5" />
  </Svg>
);
export const TerminalIcon = () => (
  <Svg>
    <rect x="2" y="3" width="12" height="10" rx="1.5" />
    <path d="M4.5 6.5 6.5 8l-2 1.5M8 10h3" />
  </Svg>
);
export const GearIcon = () => (
  <Svg>
    <circle cx="8" cy="8" r="2" />
    <path d="M8 1.5v1.8M8 12.7v1.8M14.5 8h-1.8M3.3 8H1.5M12.6 3.4l-1.3 1.3M4.7 11.3l-1.3 1.3M12.6 12.6l-1.3-1.3M4.7 4.7 3.4 3.4" />
  </Svg>
);
export const SidebarIcon = () => (
  <Svg>
    <rect x="1.5" y="2.5" width="13" height="11" rx="2" />
    <path d="M6 2.5v11" />
  </Svg>
);
export const SparkIcon = () => (
  <Svg>
    <path d="M8 1.5 9.3 6.7 14.5 8l-5.2 1.3L8 14.5 6.7 9.3 1.5 8l5.2-1.3z" />
  </Svg>
);
export const ArrowUpRight = () => (
  <Svg>
    <path d="M5 11 11 5M6 5h5v5" />
  </Svg>
);
export const AppleGlyph = () => (
  <svg viewBox="0 0 16 16" fill="currentColor">
    <path d="M11.2 8.4c0-1.5 1.2-2.2 1.3-2.3-.7-1-1.8-1.2-2.2-1.2-.9-.1-1.8.6-2.3.6-.5 0-1.2-.5-2-.5-1 0-2 .6-2.5 1.6-1.1 1.9-.3 4.6.8 6.1.5.7 1.1 1.6 1.9 1.5.8 0 1-.5 2-.5s1.2.5 2 .5c.8 0 1.3-.8 1.8-1.5.6-.8.8-1.6.8-1.7 0 0-1.6-.6-1.6-2.6zM9.7 3.9c.4-.5.7-1.2.6-1.9-.6 0-1.4.4-1.8.9-.4.4-.7 1.1-.6 1.8.7.1 1.4-.3 1.8-.8z" />
  </svg>
);
export const PlayGlyph = () => (
  <svg viewBox="0 0 16 16" fill="currentColor">
    <path d="M3 1.8c-.2.2-.3.5-.3.9v10.6c0 .4.1.7.3.9l6-6.2zM9.7 8.7l1.9 1.9-7.8 4.4 5.9-6.3zM9.7 7.3 3.8 1l7.8 4.4zM12.4 5.8l2 1.1c.6.4.6 1 0 1.4l-2 1.1L10.3 8z" />
  </svg>
);
export const ArrowUpIcon = () => (
  <Svg>
    <path d="M8 13V3M3.5 7.5 8 3l4.5 4.5" />
  </Svg>
);
export const ComposeIcon = () => (
  <Svg>
    <path d="M13.5 8.5v4a1.5 1.5 0 0 1-1.5 1.5H4a1.5 1.5 0 0 1-1.5-1.5V4A1.5 1.5 0 0 1 4 2.5h4" />
    <path d="m11.5 2 2.5 2.5L8.5 10H6V7.5z" />
  </Svg>
);
export const CloseIcon = () => (
  <Svg>
    <path d="m4 4 8 8M12 4l-8 8" />
  </Svg>
);
export const AgentPanelIcon = () => (
  <Svg>
    <rect x="1.5" y="2.5" width="13" height="11" rx="2" />
    <path d="M10 2.5v11" />
  </Svg>
);
export const ChevronIcon = () => (
  <Svg>
    <path d="m4 6 4 4 4-4" />
  </Svg>
);
export const GlobeIcon = () => (
  <Svg>
    <circle cx="8" cy="8" r="5.75" />
    <path d="M2.25 8h11.5M8 2.25c1.6 1.6 2.4 3.5 2.4 5.75S9.6 12.15 8 13.75C6.4 12.15 5.6 10.25 5.6 8S6.4 3.85 8 2.25Z" />
  </Svg>
);
export const CheckIcon = () => (
  <Svg>
    <path d="m3.5 8.5 3 3 6-7" />
  </Svg>
);
export const LockIcon = () => (
  <Svg>
    <rect x="3" y="7" width="10" height="7" rx="1.5" />
    <path d="M5.5 7V5a2.5 2.5 0 0 1 5 0v2" />
  </Svg>
);
export const KeyIcon = () => (
  <Svg>
    <circle cx="5.5" cy="10.5" r="3" />
    <path d="m7.7 8.3 5.8-5.8M11 5l1.5 1.5M12.5 3.5 14 5" />
  </Svg>
);
export const FolderIcon = () => (
  <Svg>
    <path d="M1.5 4.5a1 1 0 0 1 1-1h3.6l1.4 1.5h6a1 1 0 0 1 1 1v6.5a1 1 0 0 1-1 1h-11a1 1 0 0 1-1-1z" />
  </Svg>
);
export const SearchIcon = () => (
  <Svg>
    <circle cx="7" cy="7" r="4.5" />
    <path d="m10.5 10.5 3.5 3.5" />
  </Svg>
);
export const PencilIcon = () => (
  <Svg>
    <path d="m10.5 2.5 3 3L6 13H3v-3z" />
    <path d="m9 4 3 3" />
  </Svg>
);
export const ClockIcon = () => (
  <Svg>
    <circle cx="8" cy="8" r="6" />
    <path d="M8 4.5V8l2.5 1.5" />
  </Svg>
);
export const ArrowLeftIcon = () => (
  <Svg>
    <path d="M13 8H3.5M7.5 4 3.5 8l4 4" />
  </Svg>
);
export const InfoIcon = () => (
  <Svg>
    <circle cx="8" cy="8" r="6.25" />
    <path d="M8 7.25V11M8 5h.01" />
  </Svg>
);

export const PaletteIcon = () => (
  <Svg>
    <path d="M8 1.5a6.5 6.5 0 1 0 0 13h.7a1.5 1.5 0 0 0 1.2-2.4l-.3-.4a.8.8 0 0 1 .6-1.3h1.3a3 3 0 0 0 3-3c0-3.3-3-5.9-6.5-5.9Z" />
    <circle cx="4.5" cy="6" r=".55" fill="currentColor" stroke="none" />
    <circle cx="7.5" cy="4.3" r=".55" fill="currentColor" stroke="none" />
    <circle cx="10.6" cy="5.1" r=".55" fill="currentColor" stroke="none" />
    <circle cx="3.8" cy="9" r=".55" fill="currentColor" stroke="none" />
  </Svg>
);
export const CalendarIcon = () => (
  <Svg>
    <rect x="2.5" y="3.5" width="11" height="10" rx="2" />
    <path d="M2.5 7h11M5.5 2v3M10.5 2v3" />
  </Svg>
);
export const UndoIcon = () => (
  <Svg>
    <path d="M5.5 4 2.5 7l3 3" />
    <path d="M2.5 7H10a3.5 3.5 0 0 1 0 7H8" />
  </Svg>
);
export const OpenWindowIcon = () => (
  <Svg>
    <path d="M9.5 2.5h4v4M13.5 2.5 8 8" />
    <path d="M11.5 9.5v2.5a1.5 1.5 0 0 1-1.5 1.5H4A1.5 1.5 0 0 1 2.5 12V6A1.5 1.5 0 0 1 4 4.5h2.5" />
  </Svg>
);
export const MoreIcon = () => (
  <Svg>
    <circle cx="3.5" cy="8" r="0.6" fill="currentColor" />
    <circle cx="8" cy="8" r="0.6" fill="currentColor" />
    <circle cx="12.5" cy="8" r="0.6" fill="currentColor" />
  </Svg>
);
export const BookIcon = () => (
  <Svg>
    <path d="M3 2.5h7.5a2 2 0 0 1 2 2v9H5a2 2 0 0 1-2-2z" />
    <path d="M3 11.5a2 2 0 0 1 2-2h7.5" />
  </Svg>
);

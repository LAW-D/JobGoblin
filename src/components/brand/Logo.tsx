import { Gobby } from "./Gobby";

const MARK_PATH =
  "M24 12c7 0 12.6 4.6 13.7 10.8L47 18.5 41 30c-1.4 6.9-8.6 12-17 12S8.4 36.9 7 30L1 18.5l9.3 4.3C11.4 16.6 17 12 24 12Zm-9.2 14.6 6.6 1.2-.4 2.8a3.1 3.1 0 0 1-6.2-1.1Zm18.4 0-.1 2.9a3.1 3.1 0 0 1-6.2 1.1l-.4-2.8Z";

export function Mark({ size = 28, className, title }: { size?: number; className?: string; title?: string }) {
  return (
    <svg className={className} width={size} height={size} viewBox="0 0 48 48" fill="currentColor" role={title ? "img" : undefined} aria-hidden={title ? undefined : true} aria-label={title}>
      <path fillRule="evenodd" d={MARK_PATH} />
    </svg>
  );
}

export function Wordmark({ size = 28, className, live }: { size?: number; className?: string; live?: boolean }) {
  return (
    <span className={`wordmark${className ? " " + className : ""}`}>
      {live ? <Gobby size={size} logo className="wm-mark" /> : <Mark size={size} className="wm-mark" />}
      <span className="wm-text">JobGoblin</span>
    </span>
  );
}

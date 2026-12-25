const P: Record<string, string> = {
  tasks: '<rect x="4" y="4" width="16" height="16" rx="4"/><path d="M8.5 12.5l2.5 2.5 4.5-5"/>',
  calendar: '<rect x="3.5" y="5" width="17" height="15" rx="3"/><path d="M3.5 10h17M8 3v4M16 3v4"/>',
  today: '<rect x="3.5" y="5" width="17" height="15" rx="3"/><path d="M3.5 9.5h17M8 3v3M16 3v3"/>',
  matrix: '<rect x="4" y="4" width="7" height="7" rx="2"/><rect x="13" y="4" width="7" height="7" rx="2"/><rect x="4" y="13" width="7" height="7" rx="2"/><rect x="13" y="13" width="7" height="7" rx="2"/>',
  habits: '<circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/>',
  inbox: '<path d="M4 13l2.2-6.5A2 2 0 018.1 5h7.8a2 2 0 011.9 1.5L20 13v4a2 2 0 01-2 2H6a2 2 0 01-2-2z"/><path d="M4 13h4.5l1 2h5l1-2H20"/>',
  all: '<path d="M8.5 6.5H20M8.5 12H20M8.5 17.5H20"/><circle cx="4.5" cy="6.5" r=".9"/><circle cx="4.5" cy="12" r=".9"/><circle cx="4.5" cy="17.5" r=".9"/>',
  done: '<circle cx="12" cy="12" r="8.5"/><path d="M8.5 12.5l2.5 2.5 4.5-5"/>',
  flag: '<path d="M6 21V4.5M6 5h11l-2.2 3.5L17 12H6"/>',
  trash: '<path d="M4.5 7h15M9.5 7V4.5h5V7M6.5 7l.8 12.2a1.5 1.5 0 001.5 1.3h6.4a1.5 1.5 0 001.5-1.3L17.5 7M10 11v6M14 11v6"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  focus: '<circle cx="12" cy="12" r="8.5"/><circle cx="12" cy="12" r="3.4"/>',
  folder: '<path d="M3.5 7.5A2 2 0 015.5 5.5h4l2 2.5h7a2 2 0 012 2v7a2 2 0 01-2 2h-13a2 2 0 01-2-2z"/>',
  kind: '<path d="M4 12.5V5h7.5L20 13.5 13.5 20z"/><circle cx="8.6" cy="9" r="1"/>',
  search: '<circle cx="11" cy="11" r="6.5"/><path d="M16 16l4.5 4.5"/>',
  download: '<path d="M12 4v10M7.5 10l4.5 4.5 4.5-4.5M5 19h14"/>',
  upload: '<path d="M12 15V5M7.5 9l4.5-4.5L16.5 9M5 19h14"/>',
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 3v2M12 19v2M3 12h2M19 12h2M5.6 5.6L7 7M17 17l1.4 1.4M5.6 18.4L7 17M17 7l1.4-1.4"/>',
  moon: '<path d="M20 14.5A8 8 0 019.5 4a8 8 0 1010.5 10.5z"/>',
  auto: '<circle cx="12" cy="12" r="8.5"/><path d="M12 3.5a8.5 8.5 0 010 17z" fill="currentColor"/>',
  countdown: '<path d="M7 3h10M7 21h10M8 3v3.5a4 4 0 001.6 3.2L12 12l-2.4 2.3A4 4 0 008 17.5V21M16 3v3.5a4 4 0 01-1.6 3.2L12 12l2.4 2.3A4 4 0 0116 17.5V21"/>',
  out: '<path d="M9 4H6a2 2 0 00-2 2v12a2 2 0 002 2h3M15 8l4 4-4 4M19 12H9"/>',
};

/** Small line icon. `label` (digits only) is drawn inside a calendar icon. */
export function Icon({ n, size = 20, label }: { n: string; size?: number; label?: string }) {
  const num = label && /^\d{1,2}$/.test(label)
    ? `<text x="12" y="17.2" text-anchor="middle" font-size="8.5" font-weight="700" fill="currentColor" stroke="none">${label}</text>` : "";
  return <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8"
    strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false" dangerouslySetInnerHTML={{ __html: (P[n] ?? "") + num }} />;
}

/** Filled triangle like Notion's toggle arrow; the parent button rotates it when the toggle is open. */
export function Tri() {
  return <svg className="tri" width="12" height="12" viewBox="0 0 12 12" aria-hidden="true" focusable="false"><path d="M3 1.2l7 4.8-7 4.8z" fill="currentColor" /></svg>;
}

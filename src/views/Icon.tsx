// 24×24 stroke icons in the iOS tab-bar style, for the tabs and the section headings; colour follows `color`.
const PATHS = {
  /** Arrows round a circle: try the wrong answers again. */
  mistakes: "M19.5 12A7.5 7.5 0 0 1 6.2 16.8M4.5 12a7.5 7.5 0 0 1 13.3-4.8M18 3.5v4h-4M6 20.5v-4h4",
  lessons: "M6 3.5a2 2 0 1 0 0 4 2 2 0 0 0 0-4zM18 10a2 2 0 1 0 0 4 2 2 0 0 0 0-4zM6 16.5a2 2 0 1 0 0 4 2 2 0 0 0 0-4zM7.9 6.3l8.2 4.4M16.1 13.3l-8.2 4.4",
  exam: "M9 4h6v3H9zM7 5.5H6a1 1 0 0 0-1 1V20a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1V6.5a1 1 0 0 0-1-1h-1M9 14l2 2 4-4",
  stats: "M5 20V11M12 20V5M19 20v-6M3 20h18",
  guide: "M12 6.5C10.3 5 7.8 4.5 3.5 4.5v13c4.3 0 6.8.5 8.5 2 1.7-1.5 4.2-2 8.5-2v-13c-4.3 0-6.8.5-8.5 2zM12 6.5v13",
  // Progress sections.
  /** A gauge: the score forecast. */
  forecast: "M3.5 17a8.5 8.5 0 1 1 17 0M12 17l4.5-5.5M6.5 17h.01M17.5 17h.01",
  /** A target: practice results. */
  practice: "M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM12 7.5a4.5 4.5 0 1 0 0 9 4.5 4.5 0 0 0 0-9zM12 11.5a.5.5 0 1 0 0 1 .5.5 0 0 0 0-1z",
  /** A flame: the hardest cards. */
  hardest: "M12 3c.6 3.4 5.5 5.6 5.5 10.5a5.5 5.5 0 0 1-11 0c0-2.4 1.2-4 2.5-5.2.3 1.7 1.2 2.8 2.3 3.2-.2-3.4-.3-6 .7-8.5z",
  /** Dots on a line: the timeline of events. */
  events: "M3 12h18M7 9.5a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5zM17 9.5a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5z",
  /** A box with an arrow: export and import. */
  backup: "M4 4.5h16v4H4zM5.5 8.5V19a1 1 0 0 0 1 1h11a1 1 0 0 0 1-1V8.5M12 11.5v5M9.5 14l2.5 2.5 2.5-2.5",
  /** Sliders: settings. */
  settings: "M4 7h9M17 7h3M4 17h3M11 17h9M15 5v4M9 15v4",
  /** A speaker: read the question aloud. */
  speak: "M4 9.5h3.5L12 5.5v13l-4.5-4H4zM15.5 9a4 4 0 0 1 0 6M18 6.5a7.5 7.5 0 0 1 0 11",
  /** 文A, after Tabler's "language" icon (MIT): translate the hint. */
  translate: "M4 5h7M9 3v2c0 4.418-2.239 8-5 8M5 9c0 2.144 2.952 3.908 6.7 4M12 20l4-9 4 9M19.1 18h-6.2",
  // Guide sections.
  /** A bulb: hints. */
  hint: "M9.5 18h5M10.5 21h3M12 3a6 6 0 0 0-3.6 10.8c.7.5 1.1 1.3 1.1 2.1V18h5v-2.1c0-.8.4-1.6 1.1-2.1A6 6 0 0 0 12 3z",
  /** A shield: rank and items. */
  rank: "M12 3l7.5 3v5.5c0 4.6-3.2 8.3-7.5 9.5-4.3-1.2-7.5-4.9-7.5-9.5V6z",
  /** A flag: something wrong. */
  flag: "M5.5 21V4M5.5 4h12l-2.5 4.5 2.5 4.5h-12",
} as const;

export type IconName = keyof typeof PATHS;

export function Icon({ name }: { name: IconName }) {
  return (
    <svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
      <path d={PATHS[name]} />
    </svg>
  );
}

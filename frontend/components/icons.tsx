const paths: Record<string, string> = {
  person: "M12 3a4 4 0 1 0 .01 0M4 21v-2a6 6 0 0 1 6-6h4a6 6 0 0 1 6 6v2",
  logout: "M10 3H4v18h6M9 12h12m-5-5 5 5-5 5",
  home: "M3 10 12 3l9 7v11h-6v-7H9v7H3Z",
  projects: "M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z",
  brief: "M5 2h10l4 4v16H5zM9 10h6m-6 4h6m-6 4h3",
  clients: "M2 4h20v13H9l-5 4v-4H2zM7 9h10m-10 4h6",
  scope:
    "M6 9v6m0-3c8 0 12 1 12-4M6 3a3 3 0 1 0 .01 0M6 15a3 3 0 1 0 .01 0M18 2a3 3 0 1 0 .01 0",
  play: "M6 3v18l14-9Z",
  sun: "M12 7a5 5 0 1 0 .01 0M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1 1m12 12 1 1M5 19l1-1M18 6l1-1",
  moon: "M21 14A9 9 0 0 1 10 3a9 9 0 1 0 11 11Z",
  plus: "M4 12h16M12 4v16",
  arrow: "M4 12h16m-6-6 6 6-6 6",
  history: "M3 5v5h5M3 10a9 9 0 1 1 1 7M12 7v5l4 2",
  check: "m4 12 5 5L20 6",
  spark: "M10 4Q9 12 2 13q7 1 8 9 1-8 8-9-7-1-8-9ZM19 2v6m-3-3h6",
  refresh: "M21 4v6h-6m6 0a9 9 0 1 0-2 8",
  copy: "M8 8h13v13H8zM4 16H3V3h13v1",
  archive: "M2 3h20v5H2zM4 8v13h16V8m-11 5h6",
  trash: "M3 6h18M9 6V3h6v3M5 6l1 15h12l1-15M10 10v7m4-7v7",
};
export function Icon({ name, size = 18 }: { name: string; size?: number }) {
  return (
    <svg
      aria-hidden="true"
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      {name === "github" ? (
        <path
          stroke="none"
          fill="currentColor"
          d="M12 1a11.2 11.2 0 0 0-3.54 21.83c.56.1.76-.24.76-.54v-2.1c-3.12.68-3.78-1.32-3.78-1.32-.51-1.3-1.25-1.64-1.25-1.64-1.02-.7.08-.68.08-.68 1.13.08 1.72 1.16 1.72 1.16 1 1.72 2.63 1.22 3.27.94.1-.73.39-1.22.72-1.5-2.49-.28-5.1-1.24-5.1-5.54 0-1.22.43-2.23 1.15-3.01-.12-.28-.5-1.42.11-2.97 0 0 .94-.3 3.08 1.15a10.7 10.7 0 0 1 5.6 0c2.14-1.45 3.08-1.15 3.08-1.15.61 1.55.23 2.69.11 2.97.72.78 1.15 1.79 1.15 3.01 0 4.31-2.62 5.25-5.11 5.53.4.35.76 1.03.76 2.08v3.07c0 .3.2.65.77.54A11.2 11.2 0 0 0 12 1Z"
        />
      ) : (
        <path d={paths[name]} />
      )}
    </svg>
  );
}

/** @type {import('tailwindcss').Config} */
export default {
  content: ["./index.html", "./src/**/*.{js,ts,jsx,tsx}"],
  theme: {
    extend: {
      colors: {
        desk: {
          wood: "var(--desk-wood)",
          woodDark: "var(--desk-wood-dark)",
          paper: "var(--desk-paper)",
          paperAged: "var(--desk-paper-aged)",
          ink: "var(--desk-ink)",
          inkMuted: "var(--desk-ink-muted)",
          accent: "var(--desk-accent)",
          accentHover: "var(--desk-accent-hover)",
          stamp: "var(--desk-stamp)",
          brass: "var(--desk-brass)",
          border: "var(--desk-border)",
          surface: "var(--desk-surface)",
        },
      },
      fontFamily: {
        serif: ["Georgia", "Cambria", "Times New Roman", "serif"],
        sans: ["Inter", "system-ui", "-apple-system", "Segoe UI", "Roboto", "sans-serif"],
        mono: ["JetBrains Mono", "ui-monospace", "SFMono-Regular", "monospace"],
      },
      boxShadow: {
        paper: "var(--shadow-paper)",
        postcard: "var(--shadow-postcard)",
        lifted: "var(--shadow-lifted)",
      },
    },
  },
  plugins: [],
};

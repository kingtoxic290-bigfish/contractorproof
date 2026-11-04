/** @type {import('tailwindcss').Config} */
export default {
  content: ["./index.html", "./src/**/*.{js,ts,jsx,tsx}"],
  theme: {
    extend: {
      colors: {
        cp: {
          bg: "var(--cp-bg)",
          surface: "var(--cp-surface)",
          "surface-alt": "var(--cp-surface-alt)",
          border: "var(--cp-border)",
          "border-strong": "var(--cp-border-strong)",
          text: "var(--cp-text)",
          "text-soft": "var(--cp-text-soft)",
          primary: "var(--cp-primary)",
          "primary-soft": "var(--cp-primary-soft)",
          success: "var(--cp-success)",
          "success-soft": "var(--cp-success-soft)",
          warning: "var(--cp-warning)",
          "warning-soft": "var(--cp-warning-soft)",
          error: "var(--cp-error)",
          "error-soft": "var(--cp-error-soft)",
          info: "var(--cp-info)",
          "info-soft": "var(--cp-info-soft)",
        },
      },
      fontFamily: {
        sans: ["Source Sans 3", "Segoe UI", "sans-serif"],
        serif: ["Source Serif 4", "Georgia", "serif"],
      },
      borderRadius: {
        xl: "1rem",
        "2xl": "1.25rem",
      },
    },
  },
  plugins: [],
};

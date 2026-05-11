import type { Config } from "tailwindcss";

const config: Config = {
  content: [
    "./src/**/*.{js,ts,jsx,tsx,mdx}",
    "./components/**/*.{js,ts,jsx,tsx,mdx}",
  ],
  darkMode: "class",
  theme: {
    extend: {
      boxShadow: {
        neon: "0 0 35px rgba(79, 172, 254, 0.25), 0 0 70px rgba(168, 85, 247, 0.18)",
      },
      colors: {
        cyber: {
          blue: "#4facfe",
          cyan: "#00f2fe",
          violet: "#a855f7",
          purple: "#7c3aed",
        },
      },
    },
  },
  plugins: [],
};

export default config;


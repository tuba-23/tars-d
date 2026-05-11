import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Allow both LAN IP and localhost for HMR/dev resources
  allowedDevOrigins: ["172.30.134.124", "127.0.0.1", "localhost"],
  // Turbopack disabled — use stable Webpack to avoid OS error 1450
  // on Windows/OneDrive paths.
};

export default nextConfig;

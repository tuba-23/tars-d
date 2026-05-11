/** @type {import('next').NextConfig} */
const nextConfig = {
  // Allow both LAN IP and localhost for HMR/dev resources
  allowedDevOrigins: ["172.30.134.124", "127.0.0.1", "localhost"],
  // Disable Turbopack to avoid OS error 1450 on Windows/OneDrive paths
  // Set via environment variable NEXT_TURBOPACK=0 or NEXT_DEV=0
};

module.exports = nextConfig;


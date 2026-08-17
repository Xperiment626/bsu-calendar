import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  reactStrictMode: true,
  // The app is rendered inside an iframe by XM Cloud. Next.js does not set
  // X-Frame-Options by default, but be explicit that framing is expected:
  // the host origin is not known at build time, so we rely on the Marketplace
  // SDK handshake (origin-checked postMessage) rather than a CSP allow-list.
  // See OPEN_QUESTIONS.md - "Host origin allow-list".
};

export default nextConfig;

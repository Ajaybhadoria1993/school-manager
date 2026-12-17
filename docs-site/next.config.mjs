/** A static export: plain files in out/, served by the same Caddy that serves the app (deploy/Caddyfile). */
const nextConfig = {
  // next dev would write an AGENTS.md of its own into this folder.
  agentRules: false,
  experimental: { agentUpgrade: false },
  output: "export",
  images: { unoptimized: true },
  poweredByHeader: false,
};

export default nextConfig;

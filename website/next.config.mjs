/** A static export: plain files in out/, served by the same Caddy that serves the app (deploy/Caddyfile). */
const nextConfig = {
  output: "export",
  images: { unoptimized: true },
  poweredByHeader: false,
};

export default nextConfig;

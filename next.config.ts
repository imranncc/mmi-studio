import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Vinext checks multipart POST bodies before dispatching API routes. Keep
  // ingress aligned with the 64 MiB recording cap plus multipart overhead.
  experimental: { serverActions: { bodySizeLimit: '65mb' } },
};

export default nextConfig;

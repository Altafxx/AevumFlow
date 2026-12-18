import allowedOrigins from "@/lib/next-config/allowed-origin";
import allowedRemotePattern from "@/lib/next-config/allowed-remote-pattern";
import type { NextConfig } from "next";
import { RemotePattern } from "next/dist/shared/lib/image-config";

const nextConfig: NextConfig = {
  /* config options here */
  output: "standalone",
  experimental: {
    proxyClientMaxBodySize: "100mb",
    serverActions: {
      bodySizeLimit: "100mb",
      allowedOrigins: allowedOrigins() as string[],
    },
  },
  serverExternalPackages: ["fluent-ffmpeg", "nodemailer"],
  images: {
    remotePatterns: allowedRemotePattern() as RemotePattern[],
    // Thumbnails come from MinIO on the private Docker network; remotePatterns limits which URLs are fetched.
    dangerouslyAllowLocalIP: true,
  },
  env: {
    LOCALHOST: process.env.LOCALHOST || 'false',
  },
};

export default nextConfig;

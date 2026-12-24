import allowedOrigins from "@/lib/next-config/allowed-origin";
import allowedRemotePattern from "@/lib/next-config/allowed-remote-pattern";
import securityHeaders from "@/lib/next-config/security-headers";
import { createMDX } from "fumadocs-mdx/next";
import type { NextConfig } from "next";
import { RemotePattern } from "next/dist/shared/lib/image-config";

const withMDX = createMDX({
  macro: {
    include: ["src/lib/docs-source.ts"],
  },
});

const nextConfig: NextConfig = {
  /* config options here */
  output: "standalone",
  experimental: {
    proxyClientMaxBodySize: "6mb",
    serverActions: {
      bodySizeLimit: "6mb",
      allowedOrigins: allowedOrigins() as string[],
    },
  },
  serverExternalPackages: ["fluent-ffmpeg", "nodemailer"],
  images: {
    remotePatterns: allowedRemotePattern() as RemotePattern[],
  },
  env: {
    LOCALHOST: process.env.LOCALHOST || 'false',
  },
  headers: securityHeaders,
};

export default withMDX(nextConfig);

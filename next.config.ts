import allowedOrigins from "@/lib/next-config/allowed-origin";
import allowedRemotePattern from "@/lib/next-config/allowed-remote-pattern";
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
    proxyClientMaxBodySize: "8000mb",
    serverActions: {
      bodySizeLimit: "8000mb",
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
};

export default withMDX(nextConfig);

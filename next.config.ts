import type { NextConfig } from "next";
import path from "path";

const nextConfig: NextConfig = {
  // Pin the project root so a stray package-lock.json in a parent folder is ignored.
  outputFileTracingRoot: path.join(__dirname),
};

export default nextConfig;

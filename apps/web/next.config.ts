import path from "node:path";
import type { NextConfig } from "next";

const config: NextConfig = {
  output: "standalone",
  // The workspace root, so that the shared engine is included in the build.
  outputFileTracingRoot: path.join(import.meta.dirname, "../.."),
  transpilePackages: ["@koi/engine"],
  poweredByHeader: false,
};

export default config;

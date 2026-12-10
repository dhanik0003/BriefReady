import type { NextConfig } from "next";

export default {
  poweredByHeader: false,
  transpilePackages: ["@briefready/contracts"],
} satisfies NextConfig;

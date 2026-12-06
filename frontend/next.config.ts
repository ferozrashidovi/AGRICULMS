import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  ...(process.env.NEXT_PUBLIC_STATIC_EXPORT === "1" ? { output: "export" } : {}),
};

export default nextConfig;

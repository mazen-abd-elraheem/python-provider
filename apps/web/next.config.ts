import os from "os";
import type { NextConfig } from "next";

function localIpv4Origins(): string[] {
  const hosts = new Set<string>(["localhost", "127.0.0.1"]);
  const nets = os.networkInterfaces();
  for (const iface of Object.values(nets)) {
    for (const addr of iface ?? []) {
      if (addr.family === "IPv4" && !addr.internal) {
        hosts.add(addr.address);
      }
    }
  }
  return Array.from(hosts);
}

const nextConfig: NextConfig = {
  reactStrictMode: true,
  allowedDevOrigins: localIpv4Origins(),
};

export default nextConfig;

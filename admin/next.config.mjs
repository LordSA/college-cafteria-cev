const nextConfig = {
  output: 'export',
  images: {
    unoptimized: true,
  },
  trailingSlash: true,
  reactStrictMode: true,
  allowedDevOrigins: ['http://192.168.137.1'],
  experimental: {
    cpus: 1,
    agentUpgrade: 'security',
  },
};

export default nextConfig;

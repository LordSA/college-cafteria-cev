const internalHost = process.env.TAURI_DEV_HOST || 'localhost';
const nextConfig = {
  output: 'export',
  images: {
    unoptimized: true,
  },
  trailingSlash: true,
  reactStrictMode: true,
  allowedDevOrigins: [internalHost],
  assetPrefix:
    process.env.NODE_ENV === 'production'
      ? undefined
      : `http://${internalHost}:3000`,

  experimental: {
    cpus: 1,
    agentUpgrade: 'security',
  },
};

export default nextConfig;

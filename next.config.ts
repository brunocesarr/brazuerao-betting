import type { NextConfig } from 'next'

const nextConfig: NextConfig = {
  reactStrictMode: true,
  images: {
    remotePatterns: [
      { protocol: 'https', hostname: 'e1.pxfuel.com' },
      { protocol: 'https', hostname: 'img.freepik.com' },
      { protocol: 'https', hostname: 'api.sofascore.com' },
      // Team shields from the Globo Esporte table (Season.finalStandings).
      { protocol: 'https', hostname: 's.sde.globo.com' },
    ],
    unoptimized: process.env.NODE_ENV === 'development',
  },
}

export default nextConfig

/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  images: {
    remotePatterns: [
      {
        protocol: 'https',
        hostname: 'images.unsplash.com',
      },
      {
        protocol: 'https',
        hostname: 'illustrations.popertee.com',
      },
      {
        protocol: 'https',
        hostname: 'assets.avorainnovations.com',
      },
    ],
  },
  async redirects() {
    return [
      {
        source: '/resources',
        destination: '/case-studies',
        permanent: false,
      },
    ];
  },
};

export default nextConfig;

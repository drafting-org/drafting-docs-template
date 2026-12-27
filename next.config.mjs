/** @type {import('next').NextConfig} */
const nextConfig = {
  output: 'standalone',
  images: {
    unoptimized: true,
  },
  outputFileTracingIncludes: {
    '/**': ['./content/**/*', './public/media/**/*'],
  },
};

export default nextConfig;

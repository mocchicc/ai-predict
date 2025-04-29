/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  swcMinify: true,
  // 画像最適化を無効化
  images: { unoptimized: true }
};

module.exports = nextConfig; 
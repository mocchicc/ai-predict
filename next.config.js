/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  swcMinify: true,
  // 静的エクスポート用の設定
  output: 'export',
  // 画像最適化を無効化（静的エクスポート時に必要）
  images: { unoptimized: true }
};

module.exports = nextConfig; 
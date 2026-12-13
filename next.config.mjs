/** @type {import('next').NextConfig} */
const securityHeaders = [
  { key: 'X-Content-Type-Options', value: 'nosniff' },
  { key: 'X-Frame-Options', value: 'SAMEORIGIN' },
  { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
  { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=()' },
  { key: 'Cross-Origin-Opener-Policy', value: 'same-origin' },
];

const nextConfig = {
  poweredByHeader: false,
  experimental: {
    serverComponentsExternalPackages: ['sharp', 'googleapis', 'pg', '@huggingface/transformers'],
  },
  async headers() {
    return [{ source: '/(.*)', headers: securityHeaders }];
  },
  eslint: { ignoreDuringBuilds: true },
};

export default nextConfig;

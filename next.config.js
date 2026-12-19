/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,

  // Generates a self-contained .next/standalone build that traces only the
  // files actually used at runtime — eliminates unused node_modules from the
  // deployment footprint and enables Phase 2 (standalone start command).
  output: 'standalone',
  async headers() {
    return [
      {
        source: '/(.*)',
        headers: [
          { key: 'X-Content-Type-Options', value: 'nosniff' },
          { key: 'X-Frame-Options', value: 'DENY' },
          { key: 'X-XSS-Protection', value: '1; mode=block' },
          { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
          {
            key: 'Permissions-Policy',
            value: 'camera=(), microphone=(), geolocation=()',
          },
          {
            key: 'Strict-Transport-Security',
            value: 'max-age=63072000; includeSubDomains; preload',
          },
        ],
      },
      {
        // The onboarding assessment records the interpreter's camera and microphone.
        // Declared after the global rule so it overrides Permissions-Policy for these pages only.
        source: '/onboarding/:path*',
        headers: [
          { key: 'Permissions-Policy', value: 'camera=(self), microphone=(self), geolocation=()' },
        ],
      },
    ];
  },
};

module.exports = nextConfig;

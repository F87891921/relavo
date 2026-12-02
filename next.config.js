/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  // Lar verifiseringsbygg skrive til en egen mappe, så de ikke ødelegger
  // dev-serverens cache. Uten dette feiler nettleseren med
  // «__webpack_require__.n is not a function» etter et build under dev.
  distDir: process.env.NEXT_DIST_DIR || ".next",
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "X-Frame-Options", value: "SAMEORIGIN" },
          { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
        ],
      },
    ];
  },
};

module.exports = nextConfig;

import type { NextConfig } from "next";

const isDev = process.env.NODE_ENV === "development";
const apiUrl = process.env.NEXT_PUBLIC_API_URL || "http://localhost:3002";
const wsOrigin = process.env.NEXT_PUBLIC_WS_URL && new URL(process.env.NEXT_PUBLIC_WS_URL).origin;

// Every host that track artwork, avatars and server icons come from.
const imageHosts = [
  "https://cdn.discordapp.com",
  "https://i.ytimg.com",
  "https://img.youtube.com",
  "https://*.scdn.co", // Spotify
  "https://*.spotifycdn.com",
  "https://*.sndcdn.com", // SoundCloud
  "https://*.dzcdn.net", // Deezer
  "https://*.mzstatic.com", // Apple Music
];

const policy = (...extra: string[]) => [
  "default-src 'self'",
  // shortcut: prerendered pages carry inline scripts that cannot have a nonce, use nonces in proxy.ts once pages render per request
  `script-src 'self' 'unsafe-inline'${isDev ? " 'unsafe-eval'" : ""}`,
  "style-src 'self' 'unsafe-inline'",
  `img-src 'self' data: ${imageHosts.join(" ")}`,
  "font-src 'self'",
  `connect-src 'self'${wsOrigin ? ` ${wsOrigin} ${wsOrigin.replace(/^http/, "ws")}` : ""}`,
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
  ...extra,
].join("; ");

const nextConfig: NextConfig = {
  poweredByHeader: false,
  // The browser loads images from the hosts above itself, so the server never fetches remote files.
  images: { unoptimized: true },
  // socket.io always asks for "/socket.io/", and a redirect breaks the WebSocket handshake.
  skipTrailingSlashRedirect: true,
  // Starting a bot can take longer than the default limit of 30 seconds.
  experimental: { proxyTimeout: 60_000 },
  async rewrites() {
    return [
      {
        source: "/api/:path*",
        destination: `${apiUrl}/api/:path*`,
      },
      {
        // Matches with and without the trailing slash, the socket.io server only answers with it.
        source: "/socket.io",
        destination: `${apiUrl}/socket.io/`,
      },
    ];
  },
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "Content-Security-Policy", value: policy() },
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "X-Frame-Options", value: "DENY" },
          { key: "Referrer-Policy", value: "same-origin" },
          { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
        ],
      },
      {
        // The background music of this page is a YouTube player. A later entry wins over the one above.
        source: "/wrapped",
        headers: [
          {
            key: "Content-Security-Policy",
            value: policy("frame-src https://www.youtube-nocookie.com"),
          },
        ],
      },
    ];
  },
};

export default nextConfig;

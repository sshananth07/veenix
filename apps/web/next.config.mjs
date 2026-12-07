// Images may load only from this site and from file storage (presigned links). Anything else, such as an image
// URL in text the assistant was tricked into writing, is blocked by the browser. Only img-src is limited here.
const storage = process.env.STORAGE_ORIGIN;
if (!storage) throw new Error("Set STORAGE_ORIGIN to where stored files are served from (the origin of presigned URLs), e.g. http://localhost:8333");
const imgSrc = `img-src 'self' data: blob: ${new URL(storage).origin}`;

/** @type {import('next').NextConfig} */
const nextConfig = {
  // A second dev server (for testing on a copy of the data) sets its own
  // build folder so the two never overwrite each other's cache.
  distDir: process.env.NEXT_DIST_DIR || ".next",
  experimental: {
    serverActions: {
      bodySizeLimit: "1mb", // files go straight to storage
    },
  },
  // Native or server-only packages that must not be bundled.
  serverExternalPackages: ["@node-rs/argon2", "mongodb", "ioredis", "nodemailer"],
  headers: () => [{ source: "/(.*)", headers: [{ key: "Content-Security-Policy", value: imgSrc }] }],
};

export default nextConfig;

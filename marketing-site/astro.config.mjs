import { defineConfig } from "astro/config";
import { rename, rm } from "node:fs/promises";

const isGitHubPages = process.env.GITHUB_PAGES === "true";
const cloudflarePreviewUrl =
  process.env.CF_PAGES === "1" && process.env.CF_PAGES_BRANCH !== "main"
    ? process.env.CF_PAGES_URL
    : undefined;
const site =
  cloudflarePreviewUrl ??
  process.env.SITE_URL ??
  (isGitHubPages ? "https://oguzbay-del.github.io" : "https://gristora.com");
const base = process.env.SITE_BASE ?? (isGitHubPages ? "/brewery" : "/");

// Astro writes src/pages/tr/404.astro as tr/404/index.html. Cloudflare Pages serves the
// nearest 404.html for an unknown route, so move it to tr/404.html after the build.
const localizedNotFound = {
  name: "gristora-localized-not-found",
  hooks: {
    "astro:build:done": async ({ dir }) => {
      await rename(new URL("tr/404/index.html", dir), new URL("tr/404.html", dir));
      await rm(new URL("tr/404/", dir), { recursive: true });
    },
  },
};

export default defineConfig({
  integrations: [localizedNotFound],
  site,
  base,
  trailingSlash: "always",
  output: "static",
  build: {
    format: "directory",
  },
});

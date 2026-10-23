import { useEffect } from "react";

const SITE_URL = "https://vintagevilla.lk";
const DEFAULT_OG_IMAGE = `${SITE_URL}/og-image.webp`;

interface SeoMetaOptions {
  /** Browser tab title and <title> tag - also used for og:title/twitter:title. */
  title: string;
  /** Meta description - also used for og:description/twitter:description. */
  description: string;
  /** Route path, e.g. "/reservations" - used to build the canonical URL and og:url. */
  path: string;
  /** Defaults to the site's standard social-share image. */
  image?: string;
}

function upsertMeta(attr: "name" | "property", key: string, content: string) {
  let el = document.head.querySelector<HTMLMetaElement>(`meta[${attr}="${key}"]`);
  if (!el) {
    el = document.createElement("meta");
    el.setAttribute(attr, key);
    document.head.appendChild(el);
  }
  el.setAttribute("content", content);
}

/**
 * Sets per-route document title + meta description/canonical/OG/Twitter tags.
 *
 * This is a React single-page app with one static index.html, so without
 * this every route shared the exact same title/description/canonical/OG
 * tags (and the shared canonical pointing at "/" told Google every other
 * route was a duplicate of the homepage, suppressing them from being
 * indexed on their own).
 *
 * Note: this updates the live DOM, which Google's renderer picks up fine,
 * but crawlers/bots that only read the raw HTML (most social-share link
 * preview bots) won't see it unless prerendering is active for this site.
 */
export function useSeoMeta({ title, description, path, image = DEFAULT_OG_IMAGE }: SeoMetaOptions) {
  useEffect(() => {
    const url = `${SITE_URL}${path}`;

    document.title = title;

    upsertMeta("name", "description", description);

    let canonical = document.head.querySelector<HTMLLinkElement>('link[rel="canonical"]');
    if (!canonical) {
      canonical = document.createElement("link");
      canonical.setAttribute("rel", "canonical");
      document.head.appendChild(canonical);
    }
    canonical.setAttribute("href", url);

    upsertMeta("property", "og:title", title);
    upsertMeta("property", "og:description", description);
    upsertMeta("property", "og:url", url);
    upsertMeta("property", "og:image", image);

    upsertMeta("name", "twitter:title", title);
    upsertMeta("name", "twitter:description", description);
    upsertMeta("name", "twitter:image", image);
  }, [title, description, path, image]);
}

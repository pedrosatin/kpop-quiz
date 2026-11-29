import type { APIRoute } from "astro";
import { CONNECTIONS_ARCHIVE_SITEMAP_ROUTES } from "../lib/connections-archive";
import { INDEXABLE_SEO_ROUTES } from "../lib/seo-routes";
import { buildSitemapXml } from "../lib/sitemap";

export const GET: APIRoute = () => {
  return new Response(buildSitemapXml([...INDEXABLE_SEO_ROUTES, ...CONNECTIONS_ARCHIVE_SITEMAP_ROUTES]), {
    headers: { "Content-Type": "application/xml; charset=utf-8" },
  });
};

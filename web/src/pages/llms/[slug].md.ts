import type { APIRoute, GetStaticPaths } from "astro";
import { routeMarkdown } from "../../lib/route-markdown";
import { INDEXABLE_SEO_ROUTES, seoRouteSlug } from "../../lib/seo-routes";

const ROUTE_BY_SLUG = new Map(INDEXABLE_SEO_ROUTES.map((route) => [seoRouteSlug(route), route]));

export const getStaticPaths: GetStaticPaths = () =>
  [...ROUTE_BY_SLUG.keys()].map((slug) => ({ params: { slug } }));

export const GET: APIRoute = ({ params }) => {
  const route = ROUTE_BY_SLUG.get(params.slug ?? "");
  if (!route) return new Response(null, { status: 404 });
  return new Response(routeMarkdown(route), {
    headers: { "Content-Type": "text/markdown; charset=utf-8" },
  });
};

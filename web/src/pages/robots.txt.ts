import type { APIRoute } from "astro";
import { buildRobotsTxt } from "../lib/robots";

export const GET: APIRoute = () => {
  const isStaging = import.meta.env.BASE_URL.replace(/\/$/, "") !== "";
  return new Response(buildRobotsTxt(isStaging), {
    headers: { "Content-Type": "text/plain; charset=utf-8" },
  });
};

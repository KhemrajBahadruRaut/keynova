import { NextRequest } from "next/server";

export function isAllowedOrigin(request: NextRequest): boolean {
  const origin = request.headers.get("origin");
  if (!origin) return true;

  const allowed = new Set(
    [
      request.nextUrl.origin,
      process.env.SITE_URL,
      "https://khemrajbahadurraut.com.np",
      "https://keynovagrp.com",
      "https://www.keynovagrp.com",
      "https://keynova.khemrajbahadurraut.com.np"
    ].filter(Boolean) as string[],
  );
  return allowed.has(origin);
}
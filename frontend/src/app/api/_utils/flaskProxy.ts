import type { RequestInit } from "next/dist/server/web/spec-extension/request";

function normalizeBaseUrl(url: string) {
  return url.replace(/\/$/, "");
}

export function getFlaskBaseUrl() {
  const env = process.env.FLASK_BASE_URL;
  if (env && env.trim()) return normalizeBaseUrl(env.trim());
  return "http://localhost:5000";
}

export async function proxyFetch<T = unknown>(
  path: string,
  init?: RequestInit
) {
  const base = getFlaskBaseUrl();
  const url = `${base}${path.startsWith("/") ? "" : "/"}${path}`;

  const upstream = await fetch(url, {
    ...init,
    // Ensure Node doesn't cache responses to rapidly changing state
    cache: "no-store",
  });

  let data: T;
  try {
    data = (await upstream.json()) as T;
  } catch {
    // If upstream returns non-JSON
    data = (await upstream.text()) as unknown as T;
  }

  return {
    url,
    status: upstream.status,
    data,
  };
}


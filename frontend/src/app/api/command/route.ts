import { NextResponse } from "next/server";
import { proxyFetch } from "../_utils/flaskProxy";

export async function POST(req: Request) {
  try {
    const body = await req.json().catch(() => ({}));
    const query = body?.query;

    const { status, data } = await proxyFetch("/api/command", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ query }),
    });

    return NextResponse.json(data as unknown as Record<string, unknown>, { status });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return NextResponse.json(
      { reply: "Server proxy error", error: message },
      { status: 500 }
    );
  }
}



import { NextResponse } from "next/server";
import { proxyFetch } from "../../_utils/flaskProxy";

export async function POST(req: Request) {
  try {
    const body = await req.json().catch(() => ({}));

    const { status, data } = await proxyFetch("/api/screen/analyze", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });

    return NextResponse.json(data as unknown as Record<string, unknown>, { status });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return NextResponse.json(
      { error: "screen analyze proxy error", detail: message },
      { status: 500 }
    );
  }
}



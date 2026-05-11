import { NextResponse } from "next/server";
import { proxyFetch } from "../_utils/flaskProxy";

export async function GET() {
  try {
    const { status, data } = await proxyFetch("/api/wake_status");
    return NextResponse.json(data as unknown as Record<string, unknown>, { status });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return NextResponse.json(
      { enabled: false, listening: false, available: false, error: message },
      { status: 500 }
    );
  }
}



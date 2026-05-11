import { NextResponse } from "next/server";
import { proxyFetch } from "../_utils/flaskProxy";

export async function GET() {
  try {
    const { status, data } = await proxyFetch("/get_notifications");
    return NextResponse.json(data as unknown as Record<string, unknown>, { status });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return NextResponse.json(
      { notifications: [], error: message },
      { status: 500 }
    );
  }
}



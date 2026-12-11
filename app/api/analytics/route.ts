// GET (supervisor only): aggregate numbers for the analytics page.
import { NextResponse } from "next/server";
import { handleError, requireApiRole } from "@/lib/api";
import { loadAnalytics } from "@/lib/analytics-loader";

export async function GET() {
  try {
    const { supabase } = await requireApiRole(["supervisor"]);
    return NextResponse.json(await loadAnalytics(supabase));
  } catch (e) {
    return handleError(e);
  }
}

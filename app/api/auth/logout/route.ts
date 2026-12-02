import { NextRequest, NextResponse } from "next/server";
import { isAllowedOrigin } from "@/lib/auth/origin";
import { deleteMailSettingsAccess } from "@/lib/auth/mail-settings-access";
import { deleteAdminSession } from "@/lib/auth/session";

export async function POST(request: NextRequest) {
  const origin = request.headers.get("origin");
  if (!isAllowedOrigin(request))  {
    return NextResponse.json(
      { status: "error", message: "Invalid request origin." },
      { status: 403, headers: { "Cache-Control": "no-store" } },
    );
  }

  await deleteAdminSession();
  await deleteMailSettingsAccess();
  return NextResponse.json(
    { status: "success" },
    { headers: { "Cache-Control": "no-store" } },
  );
}

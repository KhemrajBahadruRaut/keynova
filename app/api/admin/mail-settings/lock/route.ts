import { NextRequest, NextResponse } from "next/server";

import { deleteMailSettingsAccess } from "@/lib/auth/mail-settings-access";
import { isAllowedOrigin } from "@/lib/auth/origin";

export async function POST(request: NextRequest) {
  if (!isAllowedOrigin(request)) {
    return NextResponse.json(
      { status: "error", message: "Invalid request origin." },
      { status: 403, headers: { "Cache-Control": "no-store" } },
    );
  }

  await deleteMailSettingsAccess();
  return NextResponse.json(
    { status: "success" },
    { headers: { "Cache-Control": "no-store" } },
  );
}

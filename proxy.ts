import { NextResponse, type NextRequest } from "next/server";
import { localRequest } from "@/lib/localRequest";

/** The board holds the CV and the applications: every page and API route answers only this computer (see localRequest). */
export function proxy(req: NextRequest) {
  if (localRequest(req.method, req.headers)) return NextResponse.next();
  return NextResponse.json({ error: "Tropiciel odpowiada tylko na tym komputerze i tylko własnej tablicy." }, { status: 403 });
}

export const config = {
  // Everything but the built files and the two icons, which hold nothing private.
  matcher: ["/((?!_next/static|_next/image|icon.svg|favicon.svg).*)"],
};

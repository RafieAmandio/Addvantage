import { NextResponse, type NextRequest } from "next/server";
import { apiPostForm } from "@/lib/api/client-server";

// Passes the editor's pictures to the API. It sits under /admin so the middleware renews an expired login first;
// the API checks the admin, the type and the size.
export async function POST(req: NextRequest) {
  try {
    return NextResponse.json(await apiPostForm<{ imageUrl: string }>("/blog/image", await req.formData()));
  } catch {
    return NextResponse.json({ error: "Upload failed" }, { status: 502 });
  }
}

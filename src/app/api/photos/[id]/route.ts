import { readFile } from "node:fs/promises";
import path from "node:path";
import { scanById } from "@/lib/queries";
import { UPLOAD_DIR } from "@/lib/scan";
import { currentUser } from "@/lib/session";

/** A user's own scan photo. Photos are private to the person who took them. */
export async function GET(_req: Request, ctx: RouteContext<"/api/photos/[id]">) {
  const { id } = await ctx.params;
  const [row, user] = await Promise.all([scanById(id), currentUser()]);
  if (!row || !user || row.scan.userId !== user.id) return new Response("Not found", { status: 404 });
  try {
    const file = await readFile(path.join(UPLOAD_DIR, path.basename(row.scan.photoPath)));
    return new Response(new Uint8Array(file), {
      headers: { "Content-Type": "image/jpeg", "Cache-Control": "private, max-age=31536000, immutable" },
    });
  } catch {
    return new Response("Not found", { status: 404 });
  }
}

import { getCurrentUser } from "@/lib/server/auth/current-user";
import { logUnexpected } from "@/lib/server/errors";
import { findThanksImage } from "@/lib/server/thanks";
import { loadImage } from "@/lib/server/wish-images";

// Gift pictures on the Thanks wall, for signed-in members only. The wall is
// public to members, so any member may load any of them.

const notFound = () => new Response("Not found", { status: 404, headers: { "Cache-Control": "no-store" } });

export async function GET(_req: Request, ctx: RouteContext<"/thanks-image/[name]">) {
  const user = await getCurrentUser();
  if (!user || user.status !== "active" || user.mustChangePassword) return notFound();

  const { name } = await ctx.params;
  const image = await findThanksImage(user, name);
  if (!image) return notFound();

  let bytes: Uint8Array;
  try {
    bytes = await loadImage(image.key);
  } catch (err) {
    logUnexpected("thanks-image.get", err);
    return notFound();
  }
  return new Response(Buffer.from(bytes), {
    headers: {
      "Content-Type": image.type,
      "Content-Length": String(bytes.byteLength),
      "Cache-Control": "private, max-age=31536000, immutable",
      "Content-Security-Policy": "default-src 'none'; sandbox",
    },
  });
}

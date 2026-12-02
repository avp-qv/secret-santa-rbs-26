import { getCurrentUser } from "@/lib/server/auth/current-user";
import { logUnexpected } from "@/lib/server/errors";
import { loadImage } from "@/lib/server/wish-images";
import { findVisibleImage } from "@/lib/server/wishlist";

// Wish pictures from the private bucket, for signed-in members only. The name
// is the random part of the storage key, so the URL says nothing about whose
// wish it is. The wishlist board loads every picture up front, so these
// requests never show which wish someone looked at more closely.

const notFound = () => new Response("Not found", { status: 404, headers: { "Cache-Control": "no-store" } });

export async function GET(_req: Request, ctx: RouteContext<"/wish-image/[name]">) {
  const user = await getCurrentUser();
  if (!user || user.status !== "active" || user.mustChangePassword) return notFound();

  const { name } = await ctx.params;
  const image = await findVisibleImage(user, name);
  if (!image) return notFound();

  let bytes: Uint8Array;
  try {
    bytes = await loadImage(image.key);
  } catch (err) {
    logUnexpected("wish-image.get", err);
    return notFound();
  }
  return new Response(Buffer.from(bytes), {
    headers: {
      "Content-Type": image.type,
      "Content-Length": String(bytes.byteLength),
      // A key is never reused (a new picture gets a new key), so the browser can keep it.
      "Cache-Control": "private, max-age=31536000, immutable",
      "Content-Security-Policy": "default-src 'none'; sandbox",
    },
  });
}

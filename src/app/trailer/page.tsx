import { notFound } from "next/navigation";
import { Trailer } from "./trailer";

// A cinematic promo for the app, made of the app's own artwork and mock
// screens (no real data, no database). Dev-only: it is never served in
// production. Open /trailer to watch it; /trailer?record=1 is the frame-by-frame
// mode used to render it to a video file.
export const metadata = { title: "Trailer · RBS Secret Santa" };

export default function TrailerPage() {
  if (process.env.NODE_ENV === "production") notFound();
  return <Trailer />;
}

import type { Metadata } from "next";
import { connection } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { aggregateRatings, type RatingStats } from "./ratings";
import { TutorialsView } from "./tutorials-view";

export const metadata: Metadata = { title: "Tutoriais" };

// each video's average for the cards; RLS only lets members read (no ratings if it fails)
async function readRatings(): Promise<Record<string, RatingStats>> {
  await connection(); // per request: without this cacheComponents tries to prerender the read
  const sb = await createClient();
  const { data } = await sb.from("tutorial_ratings").select("slug,stars");
  return aggregateRatings(data ?? []);
}

// the promise is passed without await: the list shows immediately and only each card's rating waits for the database
export default function TutorialsPage() {
  return <TutorialsView ratings={readRatings().catch(() => ({}))} />;
}

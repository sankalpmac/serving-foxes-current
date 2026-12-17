import type { AppRole } from "./roles";

export type LemlistReview = "positive" | "negative" | null;

export function canReviewLemlist(role: AppRole | null, csvLabel: string | undefined): boolean {
  return role === "admin" && csvLabel?.trim().toLowerCase() === "lemlist";
}
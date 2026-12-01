import type { Metadata } from "next";

/*
 * The portfolio as a climb: one mountain, camp by camp, with the work waiting
 * at each stop. The 2D site stays the canonical page.
 *
 * The climb itself is ExploreHost, in the root layout, so that it outlives
 * this route: this page only names it.
 */

export const metadata: Metadata = {
  title: "Explore in 3D — Suraj Adhikari",
  description: "Climb one Himalayan peak, camp by camp, to find Suraj Adhikari's work: skills and projects on the way to the summit.",
  alternates: { canonical: "/explore" },
};

export default function ExplorePage() {
  return null;
}

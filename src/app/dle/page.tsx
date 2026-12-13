import type { Metadata } from "next";
import DleGame from "@/components/DleGame";

export const metadata: Metadata = {
  title: "Bigg Boss-dle: guess today's mystery housemate",
  description:
    "A new Bigg Boss housemate every day. Guess them in 6 tries using season, result, work and gender hints. Free, daily, with streaks.",
  alternates: { canonical: "/dle" },
  openGraph: {
    title: "Bigg Boss-dle: guess today's mystery housemate",
    description: "Ek naya housemate roz. 6 tries. Kitne mein pakdoge?",
  },
};

export default function DlePage() {
  return <DleGame />;
}

import type { Metadata } from "next";
import QuizGame from "@/components/QuizGame";

export const metadata: Metadata = {
  title: "Andaaza Quiz: 5 reality show questions a day",
  description: "A free daily Bigg Boss and Roadies quiz. 5 questions, mostly easy, one curveball. Score points, keep your streak, push your fan army up.",
  alternates: { canonical: "/quiz" },
  openGraph: { title: "Andaaza Quiz: 5 reality show sawaal roz", description: "Kitne sahi karoge? Roz naye sawaal." },
};

export default function QuizPage() {
  return <QuizGame />;
}

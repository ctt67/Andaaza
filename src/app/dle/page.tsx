import { redirect } from "next/navigation";

// Bigg Boss-dle was replaced by the daily quiz.
export default function DlePage() {
  redirect("/quiz");
}

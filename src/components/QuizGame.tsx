"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { supabaseBrowser } from "@/lib/supabase/client";
import { track } from "@/lib/client-actions";
import SaveNudge, { canNudge } from "@/components/SaveNudge";

type Question = {
  q: string;
  options: string[];
  level: "easy" | "medium" | "hard";
  points: number;
  answered: boolean;
  picked: number | null;
  answer: number | null;
  explain: string | null;
};
type Quiz = {
  number: number;
  questions: Question[];
  done: boolean;
  correct: number;
  points: number;
  max: number;
  guest: boolean;
  played: number;
  avg_correct: number;
  next_at: string;
  error?: string;
};
type Streak = { streak: number; active_today: boolean; saver_left: boolean };

const SHOW_CROWD_FROM = 100;
const LEVEL: Record<Question["level"], { label: string; cls: string }> = {
  easy: { label: "Aasan", cls: "bg-[#16a34a]/20 text-[#5ee08f]" },
  medium: { label: "Thoda tricky", cls: "bg-marigold/20 text-marigold" },
  hard: { label: "Curveball 🌶️", cls: "bg-rani/25 text-[#ff7cc0]" },
};

function bonusFor(streak: number) {
  return streak > 1 ? Math.min(3 * (streak - 1), 21) : 0;
}
function countdown(to: string, now: number) {
  const s = Math.max(0, Math.floor((new Date(to).getTime() - now) / 1000));
  return `${String(Math.floor(s / 3600)).padStart(2, "0")}:${String(Math.floor((s % 3600) / 60)).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`;
}

export default function QuizGame() {
  const supabase = useMemo(() => supabaseBrowser(), []);
  const [quiz, setQuiz] = useState<Quiz | null>(null);
  const [streak, setStreak] = useState<Streak | null>(null);
  const [total, setTotal] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [showing, setShowing] = useState<number | null>(null); // index of the answered question still on screen
  const [now, setNow] = useState(() => Date.now());
  const [nudge, setNudge] = useState(false);
  useEffect(() => {
    setNudge(canNudge("quiz_streak"));
  }, []);

  const refreshMe = useCallback(async () => {
    const [{ data: st }, { data: stats }] = await Promise.all([supabase.rpc("my_streak"), supabase.rpc("get_my_stats")]);
    const s = (st as Streak[] | null)?.[0];
    if (s) setStreak(s);
    const p = (stats as { points: number }[] | null)?.[0];
    if (p) setTotal(Number(p.points));
  }, [supabase]);

  useEffect(() => {
    void (async () => {
      const { data } = await supabase.rpc("quiz_today");
      setQuiz(data as Quiz);
      const { data: sess } = await supabase.auth.getSession();
      if (sess.session) await refreshMe();
      track("quiz_open", {});
    })();
  }, [supabase, refreshMe]);

  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);

  async function answer(index: number, choice: number) {
    if (busy || !quiz || quiz.done) return;
    setBusy(true);
    setError(null);
    try {
      const { data: sess } = await supabase.auth.getSession();
      if (!sess.session) {
        const { error: e } = await supabase.auth.signInAnonymously();
        if (e) throw new Error("Couldn't start. Try again.");
      }
      const { data, error: e } = await supabase.rpc("quiz_answer", { p_index: index + 1, p_choice: choice });
      if (e) throw new Error(e.message);
      const next = data as Quiz;
      setQuiz(next);
      setShowing(index);
      const q = next.questions[index];
      track("quiz_answer", { n: index + 1, right: q?.picked === q?.answer, level: q?.level ?? "" });
      if (next.done) track("quiz_done", { correct: next.correct });
      await refreshMe();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong");
    } finally {
      setBusy(false);
    }
  }

  if (!quiz) return <p className="pt-10 text-center text-muted">Loading…</p>;
  if (quiz.error) return <p className="pt-10 text-center text-muted">Aaj ka quiz abhi ready nahi hai. Thodi der mein aao.</p>;

  const answered = quiz.questions.filter((q) => q.answered).length;
  const current = showing ?? answered; // keep the just-answered question on screen until Next
  const q = quiz.questions[current];
  const s = streak?.streak ?? 0;
  const nextDayBonus = bonusFor(s + 1);
  const ticks = quiz.questions.map((x) => (x.answered ? (x.picked === x.answer ? "✅" : "❌") : "⬜"));

  const shareText = [
    `Andaaza Quiz #${quiz.number}: ${quiz.correct}/${quiz.questions.length} sahi${s > 1 ? ` 🔥${s}` : ""}`,
    ticks.join(""),
    "Tu kitne sahi karega?",
    "andaaza.in/quiz?s=quiz_share",
  ].join("\n");

  return (
    <div className="space-y-4 pb-6">
      <div className="flex items-center justify-between">
        <span className="rounded-full border-[1.5px] border-[#ff8a3d] bg-[#ff7828]/15 px-3 py-1 text-[13px] font-black text-[#ffb37a]">
          🔥 {s > 0 ? `Day ${s}` : "Streak shuru karo"}
        </span>
        {total !== null && (
          <span className="rounded-full bg-violet-2 px-3 py-1 text-[13px] font-black">
            Aaj tak <span className="text-marigold">{total}</span> pts
          </span>
        )}
      </div>

      <header className="rounded-[24px] bg-[linear-gradient(135deg,#ff2d95,#5b21b6)] px-4 py-4">
        <p className="text-[11px] font-black tracking-[0.14em] text-[#ffe08a]">ANDAAZA QUIZ #{quiz.number} · ROZ NAYA</p>
        <h1 className="mt-1 font-display text-[1.7rem] font-extrabold leading-none tracking-[-0.03em]">
          {quiz.done ? `${quiz.correct}/${quiz.questions.length} sahi!` : "5 sawaal. Kitne sahi karoge?"}
        </h1>
        <div className="mt-3 flex gap-1.5">
          {quiz.questions.map((x, i) => (
            <span
              key={i}
              className={`h-2 flex-1 rounded-full ${
                x.answered ? (x.picked === x.answer ? "bg-[#2ee59d]" : "bg-white/35") : i === current ? "bg-[#ffe08a]" : "bg-white/20"
              }`}
            />
          ))}
        </div>
        <p className="mt-2 text-xs font-bold text-white/85">
          {quiz.done ? `+${quiz.points} pts aaj` : `${quiz.max} pts tak · har sahi jawab pe points`}
          {quiz.guest ? " · guest = half" : ""}
        </p>
      </header>

      {!quiz.done || showing !== null ? (
        q && (
          <section className="space-y-3 rounded-[24px] bg-violet-2 p-4">
            <div className="flex items-center justify-between">
              <span className="text-xs font-black text-muted">
                Sawaal {current + 1}/{quiz.questions.length}
              </span>
              <span className={`rounded-full px-2.5 py-1 text-[11px] font-black ${LEVEL[q.level].cls}`}>
                {LEVEL[q.level].label} · +{q.points}
              </span>
            </div>
            <p className="font-display text-[1.35rem] font-extrabold leading-tight tracking-[-0.02em]">{q.q}</p>
            <div className="grid gap-2">
              {q.options.map((o, i) => {
                const isRight = q.answered && i === q.answer;
                const isWrongPick = q.answered && i === q.picked && q.picked !== q.answer;
                return (
                  <button
                    key={o}
                    onClick={() => answer(current, i)}
                    disabled={busy || q.answered}
                    className={`min-h-[52px] rounded-[16px] border-2 px-4 text-left font-display text-[16px] font-extrabold transition-transform active:scale-[0.98] ${
                      isRight
                        ? "border-[#2ee59d] bg-[#16a34a] text-white"
                        : isWrongPick
                          ? "border-rani bg-rani/30 text-white"
                          : q.answered
                            ? "border-violet-3 bg-violet text-muted"
                            : "border-violet-3 bg-violet"
                    }`}
                  >
                    {o}
                    {isRight && " ✓"}
                  </button>
                );
              })}
            </div>
            {q.answered && (
              <div className="space-y-3">
                <p className={`text-sm font-extrabold ${q.picked === q.answer ? "text-[#5ee08f]" : "text-[#ff7cc0]"}`}>
                  {q.picked === q.answer ? `Sahi! +${q.points} pts` : "Galat. Koi baat nahi, agla pakka."}
                </p>
                {q.explain && <p className="text-sm leading-snug text-muted">{q.explain}</p>}
                <button
                  onClick={() => setShowing(null)}
                  className="w-full rounded-[16px] bg-[linear-gradient(180deg,#ffe08a,#ffb627)] py-3 font-display text-base font-extrabold text-[#3b0a45] shadow-[0_4px_0_#b8730a]"
                >
                  {quiz.done && current === quiz.questions.length - 1 ? "Result dekho ›" : "Agla sawaal ›"}
                </button>
              </div>
            )}
            {error && <p className="text-center text-sm font-bold text-rani">{error}</p>}
          </section>
        )
      ) : (
        <section className="space-y-3">
          <div className="rounded-[20px] bg-ink p-4 text-center text-violet">
            <p className="text-[2.2rem] leading-none">{ticks.join(" ")}</p>
            <p className="mt-2 font-display text-2xl font-extrabold">+{quiz.points} pts</p>
            {streak?.active_today && bonusFor(streak.streak) > 0 && (
              <p className="text-sm font-bold text-[#6b5a99]">
                + 🔥 Day {streak.streak} streak bonus: +{quiz.guest ? Math.round(bonusFor(streak.streak) / 2) : bonusFor(streak.streak)}
              </p>
            )}
            {quiz.guest && <p className="mt-1 text-xs font-semibold text-[#6b5a99]">Guest = half points. Sign in for full.</p>}
            {quiz.played >= SHOW_CROWD_FROM && (
              <p className="mt-2 text-xs font-bold text-[#6b5a99]">
                {quiz.played} fans ne khela · average {quiz.avg_correct}/5
              </p>
            )}
          </div>
          <div className="flex items-center gap-3 rounded-[16px] border-[1.5px] border-[#ff8a3d] bg-[#ff7828]/15 px-4 py-3">
            <span className="text-3xl">🔥</span>
            <p className="text-[13px] font-semibold text-[#ffd2b0]">
              <span className="block font-display text-base font-extrabold text-white">
                Kal aana, Day {s + 1} = +{nextDayBonus} bonus
              </span>
              Miss kiya toh streak zero.{streak?.saver_left ? " Is hafte ek free streak-saver bacha hai." : ""}
            </p>
          </div>
          {quiz.guest && s >= 2 && nudge && (
            <SaveNudge
              from="quiz_streak"
              title={`Day ${s} streak! Isse bacha le.`}
              body="Guest pe streak sirf is browser mein hai. Clear hua toh zero. Google se save kar, ya WhatsApp channel join kar taaki kal ka quiz yaad rahe."
              onDismiss={() => setNudge(false)}
            />
          )}
          <a
            href={`https://wa.me/?text=${encodeURIComponent(shareText)}`}
            target="_blank"
            rel="noopener noreferrer"
            onClick={() => track("quiz_share", { correct: quiz.correct })}
            className="block rounded-[16px] bg-[#25d366] py-3 text-center font-display text-base font-extrabold text-[#0b2b17]"
          >
            Dosto ko challenge karo
          </a>
          <Link
            href="/play/bigg-boss-20?s=quiz"
            onClick={() => track("quiz_to_picks", {})}
            className="block rounded-[16px] bg-[linear-gradient(180deg,#ffe08a,#ffb627)] py-3 text-center font-display text-base font-extrabold text-[#3b0a45] shadow-[0_4px_0_#b8730a]"
          >
            Ab aaj ka andaaza lagao ›
          </Link>
          <p suppressHydrationWarning className="text-center text-xs font-bold text-muted">
            Naye sawaal in {countdown(quiz.next_at, now)}
          </p>
        </section>
      )}
    </div>
  );
}

// Facts about each season used for search pages and FAQs. Keep them to what has been reported,
// and say "reported" where a date is not official. Update when a season ends or a date is confirmed.

export type ShowFacts = {
  slug: string;
  name: string;
  live: boolean;
  host: string;
  watch: string; // channel and streaming
  airs?: string;
  finale?: string; // as reported
  extra?: { q: string; a: string }[];
};

export const SHOW_FACTS: ShowFacts[] = [
  {
    slug: "bigg-boss-20",
    name: "Bigg Boss 20",
    live: true,
    host: "Salman Khan",
    watch: "Colors TV and JioHotstar",
    finale: "Sunday 20 December 2026 (reported, not officially confirmed)",
  },
  {
    slug: "bigg-boss-telugu-10",
    name: "Bigg Boss Telugu 10",
    live: false,
    host: "Nagarjuna Akkineni",
    watch: "Star Maa and JioHotstar",
    airs: "every night at 9:30 pm on Star Maa",
    finale: "Sunday 20 December 2026 (reported)",
    extra: [
      {
        q: "Who is the first finalist of Bigg Boss Telugu 10?",
        a: "Ramakrishna (RK) won the Ticket to Finale and became the first finalist.",
      },
      {
        q: "Did Aman leave Bigg Boss Telugu 10?",
        a: "Yes. On Day 94 Aman took the Rs 10 lakh cash offer and walked out of the house.",
      },
    ],
  },
  {
    slug: "bigg-boss-tamil-10",
    name: "Bigg Boss Tamil 10",
    live: false,
    host: "Vijay Sethupathi",
    watch: "Vijay TV and JioHotstar",
    airs: "every night at 9:30 pm on Vijay TV, and 24/7 on JioHotstar",
    finale: "Sunday 20 December 2026 from 6 pm (reported)",
    extra: [
      {
        q: "Who won the Bigg Boss Tamil 10 Ticket to Finale?",
        a: "Jason won it, then gave the ticket back after admitting a foul push on TTF Vasan during the task, so he is back in the race like everyone else.",
      },
    ],
  },
  {
    slug: "roadies-rebirth",
    name: "Roadies Rebirth",
    live: true,
    host: "Rannvijay Singha",
    watch: "MTV, JioHotstar and Netflix",
    airs: "every Friday and Saturday at 7 pm on MTV",
    extra: [
      {
        q: "Who are the gang leaders in Roadies Rebirth?",
        a: "Two camps of three. The OGs are Prince Narula, Neha Dhupia and Nikhil Chinapa. The NewGs are Abhishek Malhan (Fukra Insaan), Bani J and Baseer Ali.",
      },
      {
        q: "What is Roadies Rebirth?",
        a: "Roadies season 21. It premiered on 16 October 2026 with an OGs vs NewGs format, where the two camps bid Roadiums for contestants and then battle in tasks and vote-outs on the journey.",
      },
    ],
  },
];

export function factsFor(slug: string): ShowFacts | undefined {
  return SHOW_FACTS.find((s) => s.slug === slug);
}

// Standard questions for a season hub, from the facts above.
export function seasonFaq(f: ShowFacts): { q: string; a: string }[] {
  const out: { q: string; a: string }[] = [
    { q: `Who is the host of ${f.name}?`, a: `${f.host} hosts ${f.name}.` },
    {
      q: `Where can I watch ${f.name}?`,
      a: `${f.name} airs on ${f.watch}${f.airs ? `, ${f.airs}` : ""}.`,
    },
  ];
  if (f.finale) out.push({ q: `When is the ${f.name} finale?`, a: `The grand finale is on ${f.finale}.` });
  out.push(...(f.extra ?? []));
  out.push({
    q: "Is this the official vote?",
    a: `No. Andaaza is a free fan prediction game and is not linked to the show. Official voting for ${f.name} happens on the show's own app, and picks here don't affect it.`,
  });
  return out;
}

-- Daily quiz (replaces Bigg Boss-dle in the UI). 5 questions a day: mostly easy, one curveball.
-- Points: easy 5, medium 10, hard 15 (max 40). They go to daily_points (kind 'quiz'), so they count
-- for overall points and every fan army, like Bigg Boss-dle did. Answers never reach the client early.

create table if not exists public.quiz_questions (
  id int primary key,
  q text not null,
  options text[] not null,
  answer int not null,          -- 0-based index into options
  level text not null,          -- easy | medium | hard
  explain text not null,
  tag text not null default ''
);
create table if not exists public.quiz_days (
  day date primary key,
  qids int[] not null
);
create table if not exists public.quiz_plays (
  user_id uuid not null references auth.users(id) on delete cascade,
  day date not null,
  answers int[] not null default '{}',
  correct int not null default 0,
  points int not null default 0,
  finished_at timestamptz,
  created_at timestamptz not null default now(),
  primary key (user_id, day)
);
alter table public.quiz_questions enable row level security;
alter table public.quiz_days enable row level security;
alter table public.quiz_plays enable row level security;

create or replace function public.quiz_points(p_level text) returns int language sql immutable as $$
  select case p_level when 'easy' then 5 when 'medium' then 10 else 15 end
$$;

create or replace function public.quiz_number(p_day date) returns int language sql immutable as $$
  select (p_day - date '2026-12-13') + 1
$$;

-- Today's quiz: every question, but the answer and explanation only for questions already answered.
create or replace function public.quiz_today()
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  v_day date := public.ist_today();
  v_ids int[];
  v_play public.quiz_plays;
  v_guest boolean := public.is_guest(auth.uid());
  v_qs jsonb := '[]'::jsonb;
  v_i int;
  v_q public.quiz_questions;
  v_done int;
  v_played int;
  v_avg numeric;
begin
  select qids into v_ids from public.quiz_days where day = v_day;
  if v_ids is null then return jsonb_build_object('error', 'No quiz today'); end if;
  if auth.uid() is not null then
    select * into v_play from public.quiz_plays where user_id = auth.uid() and day = v_day;
  end if;
  v_done := coalesce(cardinality(v_play.answers), 0);
  for v_i in 1 .. cardinality(v_ids) loop
    select * into v_q from public.quiz_questions where id = v_ids[v_i];
    v_qs := v_qs || jsonb_build_object(
      'q', v_q.q, 'options', to_jsonb(v_q.options), 'level', v_q.level,
      'points', public.guest_half(public.quiz_points(v_q.level), v_guest),
      'answered', v_i <= v_done,
      'picked', case when v_i <= v_done then v_play.answers[v_i] end,
      'answer', case when v_i <= v_done then v_q.answer end,
      'explain', case when v_i <= v_done then v_q.explain end);
  end loop;
  select count(*), avg(correct) into v_played, v_avg
  from public.quiz_plays where day = v_day and finished_at is not null and not public.is_test_user(user_id);
  return jsonb_build_object(
    'number', public.quiz_number(v_day),
    'questions', v_qs,
    'done', v_play.finished_at is not null,
    'correct', coalesce(v_play.correct, 0),
    'points', public.guest_half(coalesce(v_play.points, 0), v_guest),
    'max', public.guest_half((select sum(public.quiz_points(level))::int from public.quiz_questions where id = any (v_ids)), v_guest),
    'guest', v_guest,
    'played', v_played,
    'avg_correct', round(coalesce(v_avg, 0), 1),
    'next_at', ((v_day + 1)::timestamp at time zone 'Asia/Kolkata'));
end $$;
grant execute on function public.quiz_today() to anon, authenticated;

-- Answer the next question in order. Returns the updated quiz.
create or replace function public.quiz_answer(p_index int, p_choice int)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_day date := public.ist_today();
  v_ids int[];
  v_play public.quiz_plays;
  v_q public.quiz_questions;
  v_n int;
  v_right boolean;
begin
  if auth.uid() is null then raise exception 'Start a session first'; end if;
  select qids into v_ids from public.quiz_days where day = v_day;
  if v_ids is null then raise exception 'No quiz today'; end if;
  insert into public.quiz_plays (user_id, day) values (auth.uid(), v_day) on conflict do nothing;
  select * into v_play from public.quiz_plays where user_id = auth.uid() and day = v_day for update;
  if v_play.finished_at is not null then raise exception 'Aaj ka quiz ho gaya. Kal naye sawaal'; end if;
  v_n := cardinality(v_play.answers) + 1;
  if p_index <> v_n then return public.quiz_today(); end if;   -- double tap or stale screen: no change
  select * into v_q from public.quiz_questions where id = v_ids[v_n];
  if p_choice < 0 or p_choice >= cardinality(v_q.options) then raise exception 'Pick an option'; end if;
  if v_n = 1 then perform public.mark_active(auth.uid()); end if;
  v_right := p_choice = v_q.answer;
  update public.quiz_plays
  set answers = answers || p_choice,
      correct = correct + case when v_right then 1 else 0 end,
      points = points + case when v_right then public.quiz_points(v_q.level) else 0 end,
      finished_at = case when v_n >= cardinality(v_ids) then now() end
  where user_id = auth.uid() and day = v_day
  returning * into v_play;
  if v_play.finished_at is not null and v_play.points > 0 then
    insert into public.daily_points (user_id, day, kind, points) values (auth.uid(), v_day, 'quiz', v_play.points)
    on conflict do nothing;
  end if;
  return public.quiz_today();
end $$;
grant execute on function public.quiz_answer(int, int) to authenticated;
insert into public.quiz_questions (id, q, options, answer, level, explain, tag) values
(1, 'Bigg Boss 1 kisne jeeta?', array['Rahul Roy','Vindu Dara Singh','Carol Gracias','Ashutosh Kaushik'], 0, 'hard', 'Rahul Roy ne Bigg Boss 1 jeeta. Runner-up the Carol Gracias.', 'winner'),
(2, 'Bigg Boss 1 mein runner-up kaun raha?', array['Carol Gracias','Rahul Roy','Raja Chaudhary','Pravesh Rana'], 0, 'hard', 'Bigg Boss 1 ke runner-up Carol Gracias the. Trophy Rahul Roy ne jeeti.', 'runner'),
(3, 'Rahul Roy ne Bigg Boss ka kaunsa season jeeta?', array['Season 5','Season 1','Season 13','Season 2'], 1, 'hard', 'Rahul Roy Bigg Boss 1 (2006) ke winner hain.', 'which'),
(4, 'Bigg Boss 2 kisne jeeta?', array['Raja Chaudhary','Rahul Roy','Vindu Dara Singh','Ashutosh Kaushik'], 3, 'hard', 'Ashutosh Kaushik ne Bigg Boss 2 jeeta. Runner-up the Raja Chaudhary.', 'winner'),
(5, 'Bigg Boss 2 mein runner-up kaun raha?', array['Ashutosh Kaushik','Pravesh Rana','Carol Gracias','Raja Chaudhary'], 3, 'hard', 'Bigg Boss 2 ke runner-up Raja Chaudhary the. Trophy Ashutosh Kaushik ne jeeti.', 'runner'),
(6, 'Ashutosh Kaushik ne Bigg Boss ka kaunsa season jeeta?', array['Season 3','Season 2','Season 18','Season 13'], 1, 'hard', 'Ashutosh Kaushik Bigg Boss 2 (2008) ke winner hain.', 'which'),
(7, 'Bigg Boss 3 kisne jeeta?', array['Ashutosh Kaushik','Shweta Tiwari','Vindu Dara Singh','Pravesh Rana'], 2, 'hard', 'Vindu Dara Singh ne Bigg Boss 3 jeeta. Runner-up the Pravesh Rana.', 'winner'),
(8, 'Bigg Boss 3 mein runner-up kaun raha?', array['Raja Chaudhary','The Great Khali','Vindu Dara Singh','Pravesh Rana'], 3, 'hard', 'Bigg Boss 3 ke runner-up Pravesh Rana the. Trophy Vindu Dara Singh ne jeeti.', 'runner'),
(9, 'Vindu Dara Singh ne Bigg Boss ka kaunsa season jeeta?', array['Season 5','Season 3','Season 9','Season 1'], 1, 'hard', 'Vindu Dara Singh Bigg Boss 3 (2009) ke winner hain.', 'which'),
(10, 'Bigg Boss 4 kisne jeeta?', array['The Great Khali','Juhi Parmar','Vindu Dara Singh','Shweta Tiwari'], 3, 'hard', 'Shweta Tiwari ne Bigg Boss 4 jeeta. Runner-up the The Great Khali.', 'winner'),
(11, 'Bigg Boss 4 mein runner-up kaun raha?', array['Mahek Chahal','Pravesh Rana','Shweta Tiwari','The Great Khali'], 3, 'hard', 'Bigg Boss 4 ke runner-up The Great Khali the. Trophy Shweta Tiwari ne jeeti.', 'runner'),
(12, 'Shweta Tiwari ne Bigg Boss ka kaunsa season jeeta?', array['Season 7','Season 10','Season 12','Season 4'], 3, 'hard', 'Shweta Tiwari Bigg Boss 4 (2010) ke winner hain.', 'which'),
(13, 'Bigg Boss 5 kisne jeeta?', array['Shweta Tiwari','Mahek Chahal','Juhi Parmar','Urvashi Dholakia'], 2, 'hard', 'Juhi Parmar ne Bigg Boss 5 jeeta. Runner-up the Mahek Chahal.', 'winner'),
(14, 'Bigg Boss 5 mein runner-up kaun raha?', array['The Great Khali','Imam Siddique','Juhi Parmar','Mahek Chahal'], 3, 'hard', 'Bigg Boss 5 ke runner-up Mahek Chahal the. Trophy Juhi Parmar ne jeeti.', 'runner'),
(15, 'Juhi Parmar ne Bigg Boss ka kaunsa season jeeta?', array['Season 8','Season 6','Season 5','Season 15'], 2, 'hard', 'Juhi Parmar Bigg Boss 5 (2011) ke winner hain.', 'which'),
(16, 'Bigg Boss 6 kisne jeeta?', array['Juhi Parmar','Urvashi Dholakia','Imam Siddique','Gauahar Khan'], 1, 'hard', 'Urvashi Dholakia ne Bigg Boss 6 jeeta. Runner-up the Imam Siddique.', 'winner'),
(17, 'Bigg Boss 6 mein runner-up kaun raha?', array['Imam Siddique','Urvashi Dholakia','Mahek Chahal','Tanishaa Mukerji'], 0, 'hard', 'Bigg Boss 6 ke runner-up Imam Siddique the. Trophy Urvashi Dholakia ne jeeti.', 'runner'),
(18, 'Urvashi Dholakia ne Bigg Boss ka kaunsa season jeeta?', array['Season 6','Season 10','Season 13','Season 18'], 0, 'hard', 'Urvashi Dholakia Bigg Boss 6 (2012) ke winner hain.', 'which'),
(19, 'Bigg Boss 7 kisne jeeta?', array['Urvashi Dholakia','Gauahar Khan','Tanishaa Mukerji','Gautam Gulati'], 1, 'hard', 'Gauahar Khan ne Bigg Boss 7 jeeta. Runner-up the Tanishaa Mukerji.', 'winner'),
(20, 'Bigg Boss 7 mein runner-up kaun raha?', array['Imam Siddique','Gauahar Khan','Karishma Tanna','Tanishaa Mukerji'], 3, 'hard', 'Bigg Boss 7 ke runner-up Tanishaa Mukerji the. Trophy Gauahar Khan ne jeeti.', 'runner'),
(21, 'Gauahar Khan ne Bigg Boss ka kaunsa season jeeta?', array['Season 9','Season 6','Season 16','Season 7'], 3, 'hard', 'Gauahar Khan Bigg Boss 7 (2013) ke winner hain.', 'which'),
(22, 'Bigg Boss 8 kisne jeeta?', array['Karishma Tanna','Gauahar Khan','Prince Narula','Gautam Gulati'], 3, 'hard', 'Gautam Gulati ne Bigg Boss 8 jeeta. Runner-up the Karishma Tanna.', 'winner'),
(23, 'Bigg Boss 8 mein runner-up kaun raha?', array['Tanishaa Mukerji','Karishma Tanna','Rishabh Sinha','Gautam Gulati'], 1, 'hard', 'Bigg Boss 8 ke runner-up Karishma Tanna the. Trophy Gautam Gulati ne jeeti.', 'runner'),
(24, 'Gautam Gulati ne Bigg Boss ka kaunsa season jeeta?', array['Season 3','Season 8','Season 4','Season 16'], 1, 'hard', 'Gautam Gulati Bigg Boss 8 (2015) ke winner hain.', 'which'),
(25, 'Bigg Boss 9 kisne jeeta?', array['Manveer Gurjar','Rishabh Sinha','Gautam Gulati','Prince Narula'], 3, 'medium', 'Prince Narula ne Bigg Boss 9 jeeta. Runner-up the Rishabh Sinha.', 'winner'),
(26, 'Bigg Boss 9 mein runner-up kaun raha?', array['Bani J','Prince Narula','Karishma Tanna','Rishabh Sinha'], 3, 'hard', 'Bigg Boss 9 ke runner-up Rishabh Sinha the. Trophy Prince Narula ne jeeti.', 'runner'),
(27, 'Prince Narula ne Bigg Boss ka kaunsa season jeeta?', array['Season 18','Season 9','Season 8','Season 3'], 1, 'medium', 'Prince Narula Bigg Boss 9 (2015) ke winner hain.', 'which'),
(28, 'Bigg Boss 10 kisne jeeta?', array['Shilpa Shinde','Manveer Gurjar','Prince Narula','Bani J'], 1, 'medium', 'Manveer Gurjar ne Bigg Boss 10 jeeta. Runner-up the Bani J.', 'winner'),
(29, 'Bigg Boss 10 mein runner-up kaun raha?', array['Bani J','Manveer Gurjar','Rishabh Sinha','Hina Khan'], 0, 'hard', 'Bigg Boss 10 ke runner-up Bani J the. Trophy Manveer Gurjar ne jeeti.', 'runner'),
(30, 'Manveer Gurjar ne Bigg Boss ka kaunsa season jeeta?', array['Season 11','Season 15','Season 1','Season 10'], 3, 'medium', 'Manveer Gurjar Bigg Boss 10 (2016) ke winner hain.', 'which'),
(31, 'Bigg Boss 11 kisne jeeta?', array['Shilpa Shinde','Hina Khan','Dipika Kakar','Manveer Gurjar'], 0, 'medium', 'Shilpa Shinde ne Bigg Boss 11 jeeta. Runner-up the Hina Khan.', 'winner'),
(32, 'Bigg Boss 11 mein runner-up kaun raha?', array['S. Sreesanth','Hina Khan','Bani J','Shilpa Shinde'], 1, 'hard', 'Bigg Boss 11 ke runner-up Hina Khan the. Trophy Shilpa Shinde ne jeeti.', 'runner'),
(33, 'Shilpa Shinde ne Bigg Boss ka kaunsa season jeeta?', array['Season 1','Season 11','Season 12','Season 2'], 1, 'medium', 'Shilpa Shinde Bigg Boss 11 (2017) ke winner hain.', 'which'),
(34, 'Bigg Boss 12 kisne jeeta?', array['Dipika Kakar','Shilpa Shinde','Sidharth Shukla','S. Sreesanth'], 0, 'medium', 'Dipika Kakar ne Bigg Boss 12 jeeta. Runner-up the S. Sreesanth.', 'winner'),
(35, 'Bigg Boss 12 mein runner-up kaun raha?', array['Dipika Kakar','Asim Riaz','S. Sreesanth','Hina Khan'], 2, 'hard', 'Bigg Boss 12 ke runner-up S. Sreesanth the. Trophy Dipika Kakar ne jeeti.', 'runner'),
(36, 'Dipika Kakar ne Bigg Boss ka kaunsa season jeeta?', array['Season 11','Season 15','Season 2','Season 12'], 3, 'medium', 'Dipika Kakar Bigg Boss 12 (2018) ke winner hain.', 'which'),
(37, 'Bigg Boss 13 kisne jeeta?', array['Sidharth Shukla','Asim Riaz','Rubina Dilaik','Dipika Kakar'], 0, 'easy', 'Sidharth Shukla ne Bigg Boss 13 jeeta. Runner-up the Asim Riaz.', 'winner'),
(38, 'Bigg Boss 13 mein runner-up kaun raha?', array['Sidharth Shukla','Asim Riaz','Rahul Vaidya','S. Sreesanth'], 1, 'medium', 'Bigg Boss 13 ke runner-up Asim Riaz the. Trophy Sidharth Shukla ne jeeti.', 'runner'),
(39, 'Sidharth Shukla ne Bigg Boss ka kaunsa season jeeta?', array['Season 3','Season 17','Season 13','Season 19'], 2, 'easy', 'Sidharth Shukla Bigg Boss 13 (2019) ke winner hain.', 'which'),
(40, 'Bigg Boss 14 kisne jeeta?', array['Rubina Dilaik','Sidharth Shukla','Tejasswi Prakash','Rahul Vaidya'], 0, 'easy', 'Rubina Dilaik ne Bigg Boss 14 jeeta. Runner-up the Rahul Vaidya.', 'winner'),
(41, 'Bigg Boss 14 mein runner-up kaun raha?', array['Rubina Dilaik','Pratik Sehajpal','Rahul Vaidya','Asim Riaz'], 2, 'medium', 'Bigg Boss 14 ke runner-up Rahul Vaidya the. Trophy Rubina Dilaik ne jeeti.', 'runner'),
(42, 'Rubina Dilaik ne Bigg Boss ka kaunsa season jeeta?', array['Season 3','Season 11','Season 15','Season 14'], 3, 'easy', 'Rubina Dilaik Bigg Boss 14 (2020) ke winner hain.', 'which'),
(43, 'Bigg Boss 15 kisne jeeta?', array['Pratik Sehajpal','Tejasswi Prakash','Rubina Dilaik','MC Stan'], 1, 'easy', 'Tejasswi Prakash ne Bigg Boss 15 jeeta. Runner-up the Pratik Sehajpal.', 'winner'),
(44, 'Bigg Boss 15 mein runner-up kaun raha?', array['Rahul Vaidya','Shiv Thakare','Tejasswi Prakash','Pratik Sehajpal'], 3, 'medium', 'Bigg Boss 15 ke runner-up Pratik Sehajpal the. Trophy Tejasswi Prakash ne jeeti.', 'runner'),
(45, 'Tejasswi Prakash ne Bigg Boss ka kaunsa season jeeta?', array['Season 12','Season 15','Season 14','Season 9'], 1, 'easy', 'Tejasswi Prakash Bigg Boss 15 (2021) ke winner hain.', 'which'),
(46, 'Bigg Boss 16 kisne jeeta?', array['Tejasswi Prakash','Shiv Thakare','Munawar Faruqui','MC Stan'], 3, 'easy', 'MC Stan ne Bigg Boss 16 jeeta. Runner-up the Shiv Thakare.', 'winner'),
(47, 'Bigg Boss 16 mein runner-up kaun raha?', array['Pratik Sehajpal','Shiv Thakare','Abhishek Kumar','MC Stan'], 1, 'medium', 'Bigg Boss 16 ke runner-up Shiv Thakare the. Trophy MC Stan ne jeeti.', 'runner'),
(48, 'MC Stan ne Bigg Boss ka kaunsa season jeeta?', array['Season 3','Season 15','Season 16','Season 12'], 2, 'easy', 'MC Stan Bigg Boss 16 (2022) ke winner hain.', 'which'),
(49, 'Bigg Boss 17 kisne jeeta?', array['Karan Veer Mehra','Munawar Faruqui','MC Stan','Abhishek Kumar'], 1, 'easy', 'Munawar Faruqui ne Bigg Boss 17 jeeta. Runner-up the Abhishek Kumar.', 'winner'),
(50, 'Bigg Boss 17 mein runner-up kaun raha?', array['Munawar Faruqui','Abhishek Kumar','Vivian Dsena','Shiv Thakare'], 1, 'medium', 'Bigg Boss 17 ke runner-up Abhishek Kumar the. Trophy Munawar Faruqui ne jeeti.', 'runner'),
(51, 'Munawar Faruqui ne Bigg Boss ka kaunsa season jeeta?', array['Season 19','Season 3','Season 5','Season 17'], 3, 'easy', 'Munawar Faruqui Bigg Boss 17 (2023) ke winner hain.', 'which'),
(52, 'Bigg Boss 18 kisne jeeta?', array['Munawar Faruqui','Karan Veer Mehra','Gaurav Khanna','Vivian Dsena'], 1, 'easy', 'Karan Veer Mehra ne Bigg Boss 18 jeeta. Runner-up the Vivian Dsena.', 'winner'),
(53, 'Bigg Boss 18 mein runner-up kaun raha?', array['Karan Veer Mehra','Vivian Dsena','Farrhana Bhatt','Abhishek Kumar'], 1, 'medium', 'Bigg Boss 18 ke runner-up Vivian Dsena the. Trophy Karan Veer Mehra ne jeeti.', 'runner'),
(54, 'Karan Veer Mehra ne Bigg Boss ka kaunsa season jeeta?', array['Season 4','Season 19','Season 18','Season 8'], 2, 'easy', 'Karan Veer Mehra Bigg Boss 18 (2024) ke winner hain.', 'which'),
(55, 'Bigg Boss 19 kisne jeeta?', array['Farrhana Bhatt','Gaurav Khanna','Karan Veer Mehra','Munawar Faruqui'], 1, 'easy', 'Gaurav Khanna ne Bigg Boss 19 jeeta. Runner-up the Farrhana Bhatt.', 'winner'),
(56, 'Bigg Boss 19 mein runner-up kaun raha?', array['Vivian Dsena','Gaurav Khanna','Farrhana Bhatt','Abhishek Kumar'], 2, 'medium', 'Bigg Boss 19 ke runner-up Farrhana Bhatt the. Trophy Gaurav Khanna ne jeeti.', 'runner'),
(57, 'Gaurav Khanna ne Bigg Boss ka kaunsa season jeeta?', array['Season 18','Season 3','Season 5','Season 19'], 3, 'easy', 'Gaurav Khanna Bigg Boss 19 (2025) ke winner hain.', 'which'),
(58, 'Bigg Boss Hindi ka pehla season kis saal aaya tha?', array['2008','2010','2004','2006'], 3, 'medium', 'Bigg Boss 1 2006 mein aaya, Arshad Warsi host the.', 'history'),
(59, 'Bigg Boss 1 ke host kaun the?', array['Salman Khan','Shilpa Shetty','Amitabh Bachchan','Arshad Warsi'], 3, 'hard', 'Pehle season ko Arshad Warsi ne host kiya tha.', 'host'),
(60, 'Bigg Boss 2 kisne host kiya tha?', array['Farah Khan','Arshad Warsi','Salman Khan','Shilpa Shetty'], 3, 'hard', 'Bigg Boss 2 (2008) ki host Shilpa Shetty thi.', 'host'),
(61, 'Bigg Boss 3 ke host kaun the?', array['Shah Rukh Khan','Amitabh Bachchan','Arshad Warsi','Salman Khan'], 1, 'hard', 'Bigg Boss 3 (2009) Amitabh Bachchan ne host kiya.', 'host'),
(62, 'Salman Khan ne Bigg Boss pehli baar kaunse season se host kiya?', array['Season 1','Season 6','Season 4','Season 3'], 2, 'medium', 'Salman Khan Bigg Boss 4 (2010) se host kar rahe hain.', 'host'),
(63, 'Bigg Boss 5 mein Salman Khan ke saath kisne host kiya?', array['Farah Khan','Shah Rukh Khan','Karan Johar','Sanjay Dutt'], 3, 'hard', 'Bigg Boss 5 mein Salman Khan aur Sanjay Dutt dono host the.', 'host'),
(64, 'Bigg Boss Halla Bol kisne host kiya tha?', array['Arshad Warsi','Farah Khan','Salman Khan','Karan Johar'], 1, 'hard', 'Bigg Boss Halla Bol (2015) Farah Khan ne host kiya tha.', 'host'),
(65, 'Bigg Boss Halla Bol ka winner kaun tha?', array['Karishma Tanna','Gauahar Khan','Gautam Gulati','Prince Narula'], 2, 'hard', 'Gautam Gulati ne Bigg Boss 8 Halla Bol jeeta, Karishma Tanna runner-up rahi.', 'winner'),
(66, 'Bigg Boss Hindi ke host kaun hain?', array['Salman Khan','Ajay Devgn','Akshay Kumar','Shah Rukh Khan'], 0, 'easy', 'Salman Khan season 4 se Bigg Boss host kar rahe hain.', 'host'),
(67, 'Bigg Boss kis international show pe based hai?', array['Big Brother','The Apprentice','Love Island','Survivor'], 0, 'easy', 'Bigg Boss Dutch show Big Brother pe based hai.', 'history'),
(68, 'Host wale weekend episodes ko kya kehte hain?', array['Weekend Ka Vaar','Sunday Funday','Bigg Bulletin','Ghar Ki Baat'], 0, 'easy', 'Weekend Ka Vaar mein host housemates se hafte ka hisaab leta hai.', 'history'),
(69, 'Kaunsa cricketer Bigg Boss 12 ka runner-up bana?', array['Harbhajan Singh','S. Sreesanth','Yuvraj Singh','Virender Sehwag'], 1, 'medium', 'S. Sreesanth Bigg Boss 12 ke runner-up the. Dipika Kakar ne jeeta.', 'trivia'),
(70, 'Kaunse rapper ne Bigg Boss 16 jeeta?', array['Divine','MC Stan','Raftaar','Badshah'], 1, 'easy', 'MC Stan Bigg Boss 16 ke winner bane, Shiv Thakare runner-up.', 'trivia'),
(71, 'Kaunse comedian ne Bigg Boss 17 jeeta?', array['Zakir Khan','Kapil Sharma','Bharti Singh','Munawar Faruqui'], 3, 'easy', 'Munawar Faruqui ne Bigg Boss 17 jeeta.', 'trivia'),
(72, 'Wrestler The Great Khali Bigg Boss 4 mein kahan tak pahunche?', array['Evicted early','Winner','Runner-up','Walked out'], 2, 'hard', 'The Great Khali Bigg Boss 4 ke runner-up the. Shweta Tiwari ne jeeta.', 'trivia'),
(73, 'Singer jo Bigg Boss 14 mein runner-up raha?', array['Arijit Singh','Darshan Raval','Armaan Malik','Rahul Vaidya'], 3, 'medium', 'Rahul Vaidya Bigg Boss 14 ke runner-up the, Rubina Dilaik winner.', 'trivia'),
(74, 'Bigg Boss 11 ke finale mein Shilpa Shinde ne kise haraya?', array['Rubina Dilaik','Dipika Kakar','Hina Khan','Gauahar Khan'], 2, 'medium', 'Bigg Boss 11 mein Shilpa Shinde winner aur Hina Khan runner-up thi.', 'trivia'),
(75, 'Bigg Boss 18 ke finale mein Karan Veer Mehra ke saath top 2 mein kaun tha?', array['Vivian Dsena','Sidharth Shukla','Abhishek Kumar','Gaurav Khanna'], 0, 'easy', 'Bigg Boss 18 mein Karan Veer Mehra jeete, Vivian Dsena runner-up.', 'trivia'),
(76, 'Bigg Boss 13 mein Sidharth Shukla ke baad runner-up kaun tha?', array['Asim Riaz','Pratik Sehajpal','Rahul Vaidya','Shiv Thakare'], 0, 'easy', 'Asim Riaz Bigg Boss 13 ke runner-up the.', 'trivia'),
(77, 'Bigg Boss 19 ka winner kaun bana?', array['Karan Veer Mehra','Vivian Dsena','Farrhana Bhatt','Gaurav Khanna'], 3, 'easy', 'Gaurav Khanna ne Bigg Boss 19 jeeta, Farrhana Bhatt runner-up.', 'winner'),
(78, 'Bigg Boss 20 kis channel pe aata hai?', array['Sony TV','Colors TV','Zee TV','Star Plus'], 1, 'easy', 'Bigg Boss 20 Colors TV pe aata hai aur JioHotstar pe stream hota hai.', 'bb20'),
(79, 'Bigg Boss 20 mein Ticket to Finale kisne jeeta?', array['Arishfa Khan','Gullu','Qazi Touqeer','Yung DSA'], 2, 'easy', 'Qazi Touqeer ne Ticket to Finale jeeta aur season ke pehle finalist bane.', 'bb20'),
(80, '12 December ko Bigg Boss 20 se kaun evict hua?', array['Aamrapali Dubey','Arishfa Khan','ScoutOP','Kanika Mann'], 3, 'easy', 'Kanika Mann 12 December ke Weekend Ka Vaar mein evict hui.', 'bb20'),
(81, 'Bigg Boss 20 mein kaun Olympic medal jeet chuki boxer thi?', array['Sakshi Malik','Mary Kom','Saina Nehwal','Vinesh Phogat'], 1, 'easy', 'Boxer Mary Kom Bigg Boss 20 mein thi aur Weekend Ka Vaar pe evict hui.', 'bb20'),
(82, 'Bigg Boss 20 se sabse pehle kaun evict hua?', array['Isha Rikhi','Mary Kom','Aasif Khan','Rohed Khan'], 3, 'medium', 'Rohed Khan Bigg Boss 20 ke pehle evicted housemate the.', 'bb20'),
(83, 'Bigg Boss 20 ka pehla mid-week eviction kiska hua?', array['Love Gill','Mahhi Vij','Rhiti Tiwari','Uditi Singh'], 2, 'medium', 'Rhiti Tiwari season 20 ke pehle mid-week eviction mein bahar hui.', 'bb20'),
(84, 'Bigg Boss 20 ke double eviction mein Mahhi Vij ke saath kaun bahar hua?', array['Uditi Singh','Love Gill','Aasif Khan','Kanika Mann'], 0, 'medium', 'Mahhi Vij aur Uditi Singh double eviction mein bahar hue.', 'bb20'),
(85, 'Bigg Boss 20 ke ek Weekend Ka Vaar ko kisne host kiya?', array['Sanjay Dutt','Karan Johar','Farah Khan','Rohit Shetty'], 1, 'hard', 'Mahhi Vij ki eviction wala Weekend Ka Vaar Karan Johar ne host kiya.', 'bb20'),
(86, 'Bigg Boss 20 ka premiere kab hua?', array['15 August 2026','2 October 2026','6 September 2026','1 November 2026'], 2, 'medium', 'Bigg Boss 20 6 September 2026 ko shuru hua.', 'bb20'),
(87, 'ScoutOP ka asli naam kya hai?', array['Tanmay Gupta','Tanmay Singh','Tanmay Sharma','Tanmay Bhat'], 1, 'hard', 'Gaming creator ScoutOP ka naam Tanmay Singh hai.', 'bb20'),
(88, 'Bigg Boss 20 mein ''Gullu'' kaun hain?', array['Kunal Tanwar','Gaurav Tanwar','Kushal Tanwar','Kushal Tandon'], 2, 'medium', 'Gullu ka asli naam Kushal Tanwar hai.', 'bb20'),
(89, 'Bigg Boss Telugu 10 ke host kaun hain?', array['Nani','Chiranjeevi','Nagarjuna','Jr NTR'], 2, 'easy', 'Bigg Boss Telugu 10 Nagarjuna host kar rahe hain.', 'bb20'),
(90, 'Bigg Boss Telugu kis channel pe aata hai?', array['Star Maa','ETV','Gemini TV','Zee Telugu'], 0, 'easy', 'Bigg Boss Telugu Star Maa pe aata hai.', 'bb20'),
(91, 'Bigg Boss Tamil 10 ke host kaun hain?', array['Vijay Sethupathi','Rajinikanth','Kamal Haasan','Suriya'], 0, 'easy', 'Bigg Boss Tamil 10 Vijay Sethupathi host kar rahe hain.', 'bb20'),
(92, 'Bigg Boss Tamil kis channel pe aata hai?', array['Sun TV','Vijay TV','Zee Tamil','Colors Tamil'], 1, 'easy', 'Bigg Boss Tamil Vijay TV pe aata hai, aur JioHotstar pe 24/7.', 'bb20'),
(93, 'Bigg Boss Telugu 10 ka pehla finalist kaun bana?', array['Sudheer','Ramakrishna','Mukesh','Thrigun'], 1, 'medium', 'Ramakrishna ne Telugu 10 ka pehla finale ticket jeeta.', 'bb20')
on conflict (id) do nothing;
insert into public.quiz_days (day, qids) values
(public.ist_today() + 0, array[78,77,45,34,87]),
(public.ist_today() + 1, array[79,67,92,44,18]),
(public.ist_today() + 2, array[80,48,91,33,64]),
(public.ist_today() + 3, array[81,51,37,47,1]),
(public.ist_today() + 4, array[57,49,90,83,24]),
(public.ist_today() + 5, array[89,66,75,86,4]),
(public.ist_today() + 6, array[46,68,71,82,65]),
(public.ist_today() + 7, array[54,42,70,88,26]),
(public.ist_today() + 8, array[40,39,55,84,22]),
(public.ist_today() + 9, array[76,43,52,25,85]),
(public.ist_today() + 10, array[30,62,56,58,7]),
(public.ist_today() + 11, array[28,74,38,53,9]),
(public.ist_today() + 12, array[41,31,69,27,13]),
(public.ist_today() + 13, array[36,50,93,73,2])
on conflict do nothing;
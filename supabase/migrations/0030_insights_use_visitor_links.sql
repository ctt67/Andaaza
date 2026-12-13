-- Insights read the permanent visitor-to-player link instead of raw events (which are now pruned).
do $do$
declare d text;
begin
  select pg_get_functiondef('public.insights_v2(timestamptz)'::regprocedure) into d;
  if position('from public.visitor_users' in d) = 0 then
    d := replace(d,
      'vu as (select distinct props->>''vid'' vid, user_id from public.app_events where user_id is not null and props ? ''vid'')',
      'vu as (select vid, user_id from public.visitor_users)');
    if position('from public.visitor_users' in d) = 0 then raise exception 'pattern not found'; end if;
    execute d;
  end if;
end $do$;

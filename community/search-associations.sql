-- Apply in NOVA Supabase. No raw user search strings are stored.
begin;
create schema if not exists nova_private;
revoke all on schema nova_private from public, anon, authenticated;
create table if not exists nova_private.clue_votes (
  viewer uuid not null references auth.users(id) on delete cascade,
  topics smallint[] not null,
  movie bigint not null check(movie between 1 and 9007199254740991),
  voted_at timestamptz not null default now(),
  primary key(viewer,topics)
);
alter table nova_private.clue_votes enable row level security;
revoke all on nova_private.clue_votes from public, anon, authenticated;
create index if not exists clue_votes_lookup on nova_private.clue_votes(topics,movie,voted_at);
create index if not exists clue_votes_recency on nova_private.clue_votes(viewer,voted_at);

create or replace function nova_private.clue_topics(tags text)
returns smallint[] language sql immutable strict set search_path = '' as $$
  select case when tags ~ '^([1-9]|[1-5][0-9]|6[0-4])(-([1-9]|[1-5][0-9]|6[0-4])){1,7}$'
    then array(select distinct x::smallint from unnest(string_to_array(tags,'-')) x order by 1) end
$$;

create or replace function public.nova_vote_clues(tags text,title_id bigint)
returns void language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := auth.uid();
  codes smallint[] := nova_private.clue_topics(tags);
begin
  if uid is null or codes is null or cardinality(codes)<2 then return; end if;
  perform pg_advisory_xact_lock(hashtext(uid::text));
  delete from nova_private.clue_votes where viewer=uid and voted_at < now()-interval '90 days';
  if (select count(*) from nova_private.clue_votes where viewer=uid and voted_at > now()-interval '1 day') >= 30 then return; end if;
  insert into nova_private.clue_votes(viewer,topics,movie) values(uid,codes,title_id)
  on conflict(viewer,topics) do update set movie=excluded.movie,voted_at=now(),rating=case when clue_votes.movie=excluded.movie then clue_votes.rating end;
end $$;


alter table nova_private.clue_votes add column if not exists rating smallint check (rating between 1 and 10);
create index if not exists clue_votes_overlap on nova_private.clue_votes using gin(topics);
create or replace function public.nova_clue_rating(title_id bigint, stars integer)
returns void language sql security definer set search_path = '' as $$
  update nova_private.clue_votes set rating=stars
  where viewer=auth.uid() and movie=title_id and (stars is null or stars between 1 and 10)
$$;
create or replace function public.nova_clue_withdraw()
returns void language sql security definer set search_path = '' as $$
  delete from nova_private.clue_votes where viewer=auth.uid()
$$;
revoke all on function public.nova_clue_rating(bigint,integer),public.nova_clue_withdraw() from public,anon;
grant execute on function public.nova_clue_rating(bigint,integer),public.nova_clue_withdraw() to authenticated;

create or replace function public.nova_clue_matches(tags text)
returns table(movie bigint) language sql stable security definer set search_path = '' as $$
  with q as (select nova_private.clue_topics(tags) as codes),
  hits as (
    select v.viewer,v.movie,v.rating,cardinality(v.topics)+cardinality(q.codes) as total,
      (select count(*) from unnest(v.topics) t where t=any(q.codes)) as common
    from nova_private.clue_votes v cross join q
    where auth.uid() is not null and v.topics && q.codes
      and v.voted_at > now()-interval '90 days'
  ), votes as (
    select viewer,movie,max(2.0*common/total) as relevance,max(rating) as rating
    from hits where common>=2 and common*4>=total group by viewer,movie
  )
  select movie from votes group by movie having count(*)>=3
  order by sum(relevance) * (1 + coalesce(sum(rating - 5.5),0) / (30 + count(rating)*25)) desc,
    movie limit 3
$$;
revoke all on function public.nova_vote_clues(text,bigint), public.nova_clue_matches(text) from public,anon;
grant execute on function public.nova_vote_clues(text,bigint), public.nova_clue_matches(text) to authenticated;
commit;

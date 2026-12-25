-- Apply in the NOVA Supabase project. Only server-managed app_metadata.nova_admin grants dashboard access.
begin;
create schema if not exists nova_private;
revoke all on schema nova_private from public, anon, authenticated;
create table if not exists nova_private.presence (
  viewer uuid primary key references auth.users on delete cascade,
  platform text not null check (platform in ('windows','android')),
  movie bigint check (movie between 1 and 9007199254740991),
  title text check (length(title) between 1 and 180),
  seen timestamptz not null default now()
);
alter table nova_private.presence enable row level security;
create index if not exists nova_presence_seen on nova_private.presence(seen);
create table if not exists nova_private.plays (
  viewer uuid references auth.users on delete cascade,
  movie bigint not null,
  day date not null default current_date,
  primary key(viewer,movie,day)
);
alter table nova_private.plays enable row level security;
create index if not exists nova_plays_day on nova_private.plays(day);
create or replace function public.nova_pulse(device text, film bigint, caption text)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then raise exception 'Login required'; end if;
  if device is null or device = 'withdraw' then
    if device = 'withdraw' then delete from nova_private.plays where viewer = auth.uid(); end if;
    delete from nova_private.presence where viewer = auth.uid();
    return;
  end if;
  delete from nova_private.presence where seen < now() - interval '90 seconds';
  insert into nova_private.presence(viewer, platform, movie, title)
    values (auth.uid(), device, film, case when film is not null then left(trim(caption),180) end)
    on conflict (viewer) do update set platform=excluded.platform, movie=excluded.movie,
      title=excluded.title, seen=now();
  if film is not null then
    insert into nova_private.plays(viewer,movie) values (auth.uid(),film) on conflict do nothing;
    delete from nova_private.plays where day < current_date - 6;
  end if;
end $$;
revoke all on function public.nova_pulse(text,bigint,text) from public, anon;
grant execute on function public.nova_pulse(text,bigint,text) to authenticated;

create or replace function public.nova_live()
returns jsonb language sql stable security definer set search_path = '' as $$
  with live as (select * from nova_private.presence where seen > now() - interval '90 seconds'),
  popular as (
    select movie as id, mode() within group (order by title) as title, count(*) as viewers
    from live where movie is not null and title is not null
    group by movie order by viewers desc, movie limit 12
  )
  select jsonb_build_object(
    'trending', coalesce((
      select jsonb_agg(movie order by popularity desc,movie) from (
        select movie, sum(7 - (current_date - day)) as popularity
        from nova_private.plays where day >= current_date - 6
        group by movie having count(distinct viewer) >= 3
        order by popularity desc, movie limit 60
      ) ranked
    ),'[]'::jsonb),
    'admin', case when auth.jwt()->'app_metadata'->>'nova_admin' = 'true'
       then jsonb_build_object(
         'week',(
           select jsonb_agg(jsonb_build_object('day',day,'viewers',viewers,'plays',plays) order by day)
           from (
             select current_date - n as day, count(distinct p.viewer) as viewers, count(p.movie) as plays
             from generate_series(0,6) as days(n)
             left join nova_private.plays p on p.day = current_date - n
             group by n
           ) daily
         ),
         'online',count(*), 'watching',count(movie),
         'titles',coalesce((select jsonb_agg(popular order by viewers desc,id) from popular),'[]'::jsonb),
         'windows',count(*) filter(where platform='windows'),
         'android',count(*) filter(where platform='android'),
         'accounts',(select count(*) from auth.users)) end
  ) from live
$$;
revoke all on function public.nova_live() from public;
grant execute on function public.nova_live() to anon, authenticated;
commit;

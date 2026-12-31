-- A QR contains only a public code. Only its creator holds the redemption secret.
create schema if not exists nova_private;
create table nova_private.device_login (
  code text primary key,
  proof bytea unique not null,
  platform text not null check (platform in ('Windows','Android')),
  expires timestamptz not null default now()+interval '120 seconds',
  approved uuid references auth.users(id) on delete cascade,
  session_id uuid,
  pin text not null
);
alter table nova_private.device_login enable row level security;
revoke all on nova_private.device_login from public,anon,authenticated;
create index device_login_expiry on nova_private.device_login(expires);

create or replace function public.nova_device_open(platform_name text)
returns jsonb language plpgsql security definer set search_path='' as $$
declare k text:=gen_random_uuid()::text||gen_random_uuid()::text;
  r nova_private.device_login;
begin
  delete from nova_private.device_login where expires<=now();
  if (select count(*) from nova_private.device_login)>=400 then raise exception 'busy';end if;
  insert into nova_private.device_login(code,proof,platform,pin)
    values(upper(left(replace(gen_random_uuid()::text,'-',''),12)),sha256(convert_to(k,'UTF8')),platform_name,upper(left(gen_random_uuid()::text,4)))
    returning * into r;
  return jsonb_build_object('secret',k,'code',r.code,'pin',r.pin);
end $$;
create or replace function public.nova_device_check(device_code text, confirm_pin text default null)
returns jsonb language plpgsql security definer set search_path='' as $$
declare r nova_private.device_login; uid uuid:=auth.uid(); sid uuid:=(auth.jwt()->>'session_id')::uuid;
begin
  if uid is null or sid is null or not exists(select 1 from auth.sessions where id=sid and user_id=uid)
     or not exists(select 1 from auth.users where id=uid and email_confirmed_at is not null and email is not null
       and coalesce(raw_app_meta_data->>'nova_admin','false')<>'true' and (banned_until is null or banned_until<now()))
     or exists(select 1 from auth.mfa_factors where user_id=uid and status='verified')
     then raise exception 'not available';end if;
  select * into r from nova_private.device_login where code=device_code and expires>now() and approved is null for update;
  if not found then return null; end if;
  if confirm_pin is not null then
    if r.pin<>confirm_pin then return null;end if;
    update nova_private.device_login set approved=uid,session_id=sid where code=device_code;
  end if;
  return jsonb_build_object('platform',r.platform,'pin',r.pin,'ok',true);
end $$;
create or replace function public.nova_device_status(device_secret text,cancel_login boolean default false)
returns jsonb language plpgsql security definer set search_path='' as $$
declare r nova_private.device_login;
begin
  select * into r from nova_private.device_login where proof=sha256(convert_to(device_secret,'UTF8')) and expires>now();
  if not found then return null; end if;
  if cancel_login then delete from nova_private.device_login where code=r.code; return null; end if;
  if r.approved is null then return jsonb_build_object('pending',true); end if;
  return (select jsonb_build_object('name',left(email,2)||'…@'||split_part(email,'@',2)) from auth.users where id=r.approved);
end $$;
create or replace function public.nova_device_claim(device_secret text)
returns jsonb language sql security definer set search_path='' as $$
  with used as (delete from nova_private.device_login where proof=sha256(convert_to(device_secret,'UTF8'))
    and approved is not null and expires>now() returning approved,session_id)
  select jsonb_build_object('id',u.id,'email',u.email)
  from used d join auth.users u on u.id=d.approved join auth.sessions s on s.id=d.session_id and s.user_id=u.id
  where u.email_confirmed_at is not null and (u.banned_until is null or u.banned_until<now())
    and coalesce(u.raw_app_meta_data->>'nova_admin','false')<>'true'
    and not exists(select 1 from auth.mfa_factors where user_id=u.id and status='verified')
$$;
revoke all on function public.nova_device_claim(text),public.nova_device_open(text),public.nova_device_check(text,text),public.nova_device_status(text,boolean) from public,anon,authenticated;
grant execute on function public.nova_device_claim(text) to service_role;
grant execute on function public.nova_device_open(text),public.nova_device_status(text,boolean) to anon;
grant execute on function public.nova_device_check(text,text) to authenticated;

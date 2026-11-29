begin;

create or replace function public.get_current_member_context()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'profile', jsonb_build_object(
      'id', p.id,
      'display_name', p.display_name,
      'active', p.active
    ),
    'professional', jsonb_build_object(
      'id', r.id,
      'user_id', r.user_id,
      'specialty', r.specialty,
      'color', r.color
    )
  )
  from public.profiles p
  join public.professionals r on r.user_id = p.id
  where p.id = auth.uid() and p.active
  limit 1;
$$;

revoke all on function public.get_current_member_context() from public, anon;
grant execute on function public.get_current_member_context() to authenticated;

commit;

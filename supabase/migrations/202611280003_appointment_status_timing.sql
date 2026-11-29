begin;

create or replace function public.change_appointment_status(p_id uuid,p_status text,p_reason text) returns uuid
language plpgsql security definer set search_path='' as $$
declare
  own_prof uuid;
  current_status text;
  target_prof uuid;
  starts_value timestamptz;
  allowed boolean:=false;
begin
  own_prof:=public.own_professional_id();
  if own_prof is null then raise exception 'Profissional não autorizada'; end if;
  if p_status is null or p_status not in ('scheduled','confirmed','in_service','completed','cancelled','no_show') then
    raise exception 'Status inválido';
  end if;

  select a.professional_id,a.status,a.starts_at into target_prof,current_status,starts_value
  from public.appointments a where a.id=p_id for update;
  if not found then raise exception 'Agendamento não encontrado'; end if;
  if target_prof<>own_prof then raise exception 'Alteração não autorizada'; end if;

  allowed:=
    (current_status='scheduled' and p_status in ('confirmed','in_service','cancelled','no_show')) or
    (current_status='confirmed' and p_status in ('scheduled','in_service','cancelled','no_show')) or
    (current_status='in_service' and p_status in ('completed','cancelled'));
  if not allowed then raise exception 'Transição de status não permitida'; end if;
  if p_status in ('in_service','completed','no_show') and now()<starts_value then
    raise exception 'O atendimento ainda não começou';
  end if;
  if p_status in ('cancelled','no_show') and length(trim(coalesce(p_reason,''))) not between 3 and 300 then
    raise exception 'Informe uma justificativa';
  end if;
  if nullif(trim(p_reason),'') is not null and length(trim(p_reason)) not between 3 and 300 then
    raise exception 'A justificativa deve ter entre 3 e 300 caracteres';
  end if;

  update public.appointments set
    status=p_status,
    cancellation_reason=case when p_status='cancelled' then trim(p_reason) else null end,
    cancelled_at=case when p_status='cancelled' then now() else null end,
    cancelled_by=case when p_status='cancelled' then auth.uid() else null end
  where id=p_id;

  insert into public.appointment_status_history(appointment_id,from_status,to_status,reason)
  values(p_id,current_status,p_status,nullif(trim(p_reason),''));
  return p_id;
end; $$;

revoke all on function public.change_appointment_status(uuid,text,text) from public,anon;
grant execute on function public.change_appointment_status(uuid,text,text) to authenticated;

commit;

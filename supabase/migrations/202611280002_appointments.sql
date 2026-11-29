begin;

create table public.appointments (
  id uuid primary key default gen_random_uuid(),
  professional_id uuid not null references public.professionals(id) on delete restrict,
  client_id uuid not null references public.clients(id) on delete restrict,
  procedure_id uuid not null references public.procedures(id) on delete restrict,
  room_id uuid references public.rooms(id) on delete restrict,
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  procedure_name text not null check (length(trim(procedure_name)) between 1 and 120),
  procedure_category text not null check (length(trim(procedure_category)) between 1 and 80),
  duration_minutes integer not null check (duration_minutes between 5 and 1439),
  expected_amount_cents bigint not null check (expected_amount_cents between 0 and 999999999),
  status text not null default 'scheduled' check (status in ('scheduled','confirmed','in_service','completed','cancelled','no_show')),
  administrative_notes text check (length(administrative_notes) <= 500),
  cancellation_reason text check (length(trim(cancellation_reason)) between 3 and 300),
  cancelled_at timestamptz,
  cancelled_by uuid references public.profiles(id) on delete restrict,
  created_by uuid not null default auth.uid() references public.profiles(id) on delete restrict,
  updated_by uuid not null default auth.uid() references public.profiles(id) on delete restrict,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint appointments_time_order check (ends_at > starts_at),
  constraint appointments_cancellation_audit check (
    (status='cancelled' and cancellation_reason is not null and cancelled_at is not null and cancelled_by is not null)
    or
    (status<>'cancelled' and cancellation_reason is null and cancelled_at is null and cancelled_by is null)
  )
);

create table public.appointment_status_history (
  id uuid primary key default gen_random_uuid(),
  appointment_id uuid not null references public.appointments(id) on delete restrict,
  from_status text check (from_status is null or from_status in ('scheduled','confirmed','in_service','completed','cancelled','no_show')),
  to_status text not null check (to_status in ('scheduled','confirmed','in_service','completed','cancelled','no_show')),
  reason text check (reason is null or length(trim(reason)) between 3 and 300),
  changed_by uuid not null default auth.uid() references public.profiles(id) on delete restrict,
  created_at timestamptz not null default now()
);

create index appointments_professional_start_idx on public.appointments(professional_id,starts_at)
  where status not in ('cancelled','no_show');
create index appointments_room_start_idx on public.appointments(room_id,starts_at)
  where room_id is not null and status not in ('cancelled','no_show');
create index appointments_start_idx on public.appointments(starts_at);
create index appointment_status_history_entry_idx on public.appointment_status_history(appointment_id,created_at);

create function public.set_appointment_audit_fields() returns trigger
language plpgsql security invoker set search_path='' as $$
begin
  if tg_op='INSERT' then new.created_by=auth.uid(); end if;
  new.updated_by=auth.uid();
  new.updated_at=now();
  return new;
end; $$;
revoke all on function public.set_appointment_audit_fields() from public;

create function public.validate_appointment_conflicts() returns trigger
language plpgsql security definer set search_path='' as $$
begin
  if new.status in ('cancelled','no_show') then return new; end if;
  if tg_op='UPDATE'
    and old.status not in ('cancelled','no_show')
    and new.professional_id is not distinct from old.professional_id
    and new.room_id is not distinct from old.room_id
    and new.starts_at is not distinct from old.starts_at
    and new.ends_at is not distinct from old.ends_at
  then return new; end if;

  -- O RPC já serializa as inclusões pelas linhas-pai. Estes locks também
  -- protegem alterações administrativas que passem por este gatilho.
  perform 1 from public.professionals p where p.id=new.professional_id for update;
  if new.room_id is not null then
    perform 1 from public.rooms r where r.id=new.room_id for update;
  end if;

  if exists (
    select 1 from public.appointments a
    where a.professional_id=new.professional_id and a.id<>new.id
      and a.status not in ('cancelled','no_show')
      and a.starts_at<new.ends_at and a.ends_at>new.starts_at
  ) then raise exception 'Conflito na agenda da profissional'; end if;

  if new.room_id is not null and exists (
    select 1 from public.appointments a
    where a.room_id=new.room_id and a.id<>new.id
      and a.status not in ('cancelled','no_show')
      and a.starts_at<new.ends_at and a.ends_at>new.starts_at
  ) then raise exception 'Conflito de utilização da sala'; end if;

  return new;
end; $$;
revoke all on function public.validate_appointment_conflicts() from public;

alter table public.appointments enable row level security;
alter table public.appointment_status_history enable row level security;
revoke all on public.appointments,public.appointment_status_history from anon,authenticated;
grant select on public.appointments,public.appointment_status_history to authenticated;

create policy appointments_read_own on public.appointments for select to authenticated
using ((select public.is_active_member()) and professional_id=(select public.own_professional_id()));
create policy appointment_status_history_read_own on public.appointment_status_history for select to authenticated
using ((select public.is_active_member()) and exists (
  select 1 from public.appointments a where a.id=appointment_id and a.professional_id=(select public.own_professional_id())
));

create trigger appointments_audit_fields before insert or update on public.appointments
for each row execute function public.set_appointment_audit_fields();
create trigger appointments_conflicts before insert or update of professional_id,room_id,starts_at,ends_at,status on public.appointments
for each row execute function public.validate_appointment_conflicts();
create trigger appointments_audit after insert or update or delete on public.appointments
for each row execute function public.audit_change();
create trigger appointment_status_history_audit after insert or update or delete on public.appointment_status_history
for each row execute function public.audit_change();

create function public.create_appointment(
  p_client_id uuid,
  p_procedure_id uuid,
  p_room_id uuid,
  p_date date,
  p_start_time time,
  p_end_time time,
  p_expected_amount_cents bigint,
  p_administrative_notes text
) returns uuid
language plpgsql security definer set search_path='' as $$
declare
  own_prof uuid;
  clinic_timezone text;
  start_value timestamptz;
  end_value timestamptz;
  duration_value integer;
  procedure_row record;
  new_id uuid;
begin
  own_prof:=public.own_professional_id();
  if own_prof is null then raise exception 'Profissional não autorizada'; end if;
  if p_date is null or p_start_time is null or p_end_time is null or p_end_time<=p_start_time then
    raise exception 'O horário final deve ser posterior ao inicial';
  end if;
  if extract(second from p_start_time)<>0 or extract(second from p_end_time)<>0 then
    raise exception 'Os horários devem usar minutos inteiros';
  end if;
  duration_value:=(extract(epoch from (p_end_time-p_start_time))/60)::integer;
  if duration_value not between 5 and 1439 then
    raise exception 'O agendamento deve durar entre 5 minutos e 23 horas e 59 minutos';
  end if;
  if p_expected_amount_cents is not null and p_expected_amount_cents not between 0 and 999999999 then
    raise exception 'Valor previsto inválido';
  end if;
  if p_administrative_notes is not null and length(p_administrative_notes)>500 then
    raise exception 'Observações devem ter até 500 caracteres';
  end if;
  if not exists(select 1 from public.clients c where c.id=p_client_id and c.active) then
    raise exception 'Cliente inválida ou inativa';
  end if;

  select p.name,p.category,p.price_cents into procedure_row
  from public.procedures p
  where p.id=p_procedure_id and p.professional_id=own_prof and p.active;
  if not found then raise exception 'Procedimento inválido para esta profissional'; end if;

  if p_room_id is not null and not exists(select 1 from public.rooms r where r.id=p_room_id and r.active) then
    raise exception 'Sala inválida ou inativa';
  end if;

  select b.timezone into clinic_timezone from public.business_settings b where b.id=1;
  start_value:=(p_date+p_start_time) at time zone clinic_timezone;
  end_value:=(p_date+p_end_time) at time zone clinic_timezone;

  -- O lock acontece em um comando anterior ao INSERT. Se outra transação
  -- estiver criando o mesmo recurso, o INSERT seguinte recebe um snapshot
  -- novo e o gatilho enxerga o horário que acabou de ser confirmado.
  perform 1 from public.professionals p where p.id=own_prof for update;
  if p_room_id is not null then
    perform 1 from public.rooms r where r.id=p_room_id for update;
  end if;

  insert into public.appointments(
    professional_id,client_id,procedure_id,room_id,starts_at,ends_at,
    procedure_name,procedure_category,duration_minutes,expected_amount_cents,administrative_notes
  ) values (
    own_prof,p_client_id,p_procedure_id,p_room_id,start_value,end_value,
    procedure_row.name,procedure_row.category,duration_value,
    coalesce(p_expected_amount_cents,procedure_row.price_cents),nullif(trim(p_administrative_notes),'')
  ) returning id into new_id;

  insert into public.appointment_status_history(appointment_id,from_status,to_status)
  values(new_id,null,'scheduled');
  return new_id;
end; $$;

create function public.change_appointment_status(p_id uuid,p_status text,p_reason text) returns uuid
language plpgsql security definer set search_path='' as $$
declare
  own_prof uuid;
  current_status text;
  target_prof uuid;
  allowed boolean:=false;
begin
  own_prof:=public.own_professional_id();
  if own_prof is null then raise exception 'Profissional não autorizada'; end if;
  if p_status is null or p_status not in ('scheduled','confirmed','in_service','completed','cancelled','no_show') then
    raise exception 'Status inválido';
  end if;

  select a.professional_id,a.status into target_prof,current_status
  from public.appointments a where a.id=p_id for update;
  if not found then raise exception 'Agendamento não encontrado'; end if;
  if target_prof<>own_prof then raise exception 'Alteração não autorizada'; end if;

  allowed:=
    (current_status='scheduled' and p_status in ('confirmed','in_service','cancelled','no_show')) or
    (current_status='confirmed' and p_status in ('scheduled','in_service','cancelled','no_show')) or
    (current_status='in_service' and p_status in ('completed','cancelled'));
  if not allowed then raise exception 'Transição de status não permitida'; end if;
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

create function public.get_appointments_window(p_start date,p_end date,p_scope text default 'all') returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare
  own_prof uuid;
  clinic_timezone text;
  range_start timestamptz;
  range_end timestamptz;
  scope_prof uuid;
begin
  own_prof:=public.own_professional_id();
  if own_prof is null then raise exception 'Profissional não autorizada'; end if;
  if p_start is null or p_end is null or p_end<=p_start or p_end-p_start>93 then
    raise exception 'Período da agenda inválido';
  end if;
  if p_scope not in ('all','mine') then
    begin scope_prof:=p_scope::uuid; exception when invalid_text_representation then raise exception 'Filtro de agenda inválido'; end;
    if not exists(select 1 from public.professionals p where p.id=scope_prof) then raise exception 'Profissional inválida'; end if;
  end if;

  select b.timezone into clinic_timezone from public.business_settings b where b.id=1;
  range_start:=p_start::timestamp at time zone clinic_timezone;
  range_end:=p_end::timestamp at time zone clinic_timezone;

  return coalesce((
    select jsonb_agg(jsonb_build_object(
      'id',case when a.professional_id=own_prof then a.id end,
      'startsAt',a.starts_at,
      'endsAt',a.ends_at,
      'status',a.status,
      'isOwn',a.professional_id=own_prof,
      'professionalId',a.professional_id,
      'professionalName',pr.display_name,
      'professionalColor',p.color,
      'roomId',a.room_id,
      'roomName',r.name,
      'clientId',case when a.professional_id=own_prof then a.client_id end,
      'clientName',case when a.professional_id=own_prof then c.full_name end,
      'procedureId',case when a.professional_id=own_prof then a.procedure_id end,
      'procedureName',case when a.professional_id=own_prof then a.procedure_name end,
      'procedureCategory',case when a.professional_id=own_prof then a.procedure_category end,
      'expectedAmountCents',case when a.professional_id=own_prof then a.expected_amount_cents end,
      'administrativeNotes',case when a.professional_id=own_prof then a.administrative_notes end
    ) order by a.starts_at,a.professional_id)
    from public.appointments a
    join public.professionals p on p.id=a.professional_id
    join public.profiles pr on pr.id=p.user_id
    join public.clients c on c.id=a.client_id
    left join public.rooms r on r.id=a.room_id
    where a.starts_at<range_end and a.ends_at>range_start
      and (p_scope='all' or (p_scope='mine' and a.professional_id=own_prof) or a.professional_id=scope_prof)
  ),'[]'::jsonb);
end; $$;

revoke all on function public.create_appointment(uuid,uuid,uuid,date,time,time,bigint,text) from public,anon;
revoke all on function public.change_appointment_status(uuid,text,text) from public,anon;
revoke all on function public.get_appointments_window(date,date,text) from public,anon;
grant execute on function public.create_appointment(uuid,uuid,uuid,date,time,time,bigint,text) to authenticated;
grant execute on function public.change_appointment_status(uuid,text,text) to authenticated;
grant execute on function public.get_appointments_window(date,date,text) to authenticated;

commit;

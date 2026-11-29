begin;

-- Pagamentos corrigidos continuam no histórico, mas deixam de compor o caixa
-- e o saldo ativo do recebível. O vínculo explícito também permite novos
-- recebimentos e o cancelamento posterior do lançamento sem apagar auditoria.
alter table public.payments
  add column reversal_id uuid references public.financial_reversals(id) on delete restrict;

update public.payments p
set reversal_id = r.id
from public.financial_reversals r
where r.target_type = 'receivable'
  and r.target_id = p.receivable_id
  and p.reversal_id is null;

create index payments_active_receivable_idx
  on public.payments(receivable_id, created_at)
  where reversal_id is null;

alter table public.financial_reversals
  drop constraint if exists financial_reversals_target_type_target_id_key;

create unique index financial_reversals_active_refund_idx
  on public.financial_reversals(target_type, target_id)
  where reversal_type = 'refund' and reopened_at is null;

create or replace function public.validate_payment() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  total_due bigint;
  current_paid bigint;
  owner_id uuid;
  current_status text;
begin
  select r.amount_cents, r.professional_id, r.status
    into total_due, owner_id, current_status
  from public.receivables r
  where r.id = new.receivable_id
  for update;

  if not found then raise exception 'Recebível não encontrado'; end if;
  if owner_id <> public.own_professional_id() then raise exception 'Pagamento não autorizado'; end if;
  if current_status = 'cancelled' then raise exception 'Recebível cancelado'; end if;

  select coalesce(sum(p.amount_cents), 0) into current_paid
  from public.payments p
  where p.receivable_id = new.receivable_id
    and p.reversal_id is null;

  if current_paid + new.amount_cents > total_due then
    raise exception 'Pagamento excede o saldo devido';
  end if;

  new.created_by = auth.uid();
  return new;
end;
$$;

create or replace function public.refresh_receivable_status() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  paid bigint;
  total bigint;
begin
  select r.amount_cents into total
  from public.receivables r
  where r.id = new.receivable_id;

  select coalesce(sum(p.amount_cents), 0) into paid
  from public.payments p
  where p.receivable_id = new.receivable_id
    and p.reversal_id is null;

  update public.receivables
  set status = case
        when paid = 0 then 'pending'
        when paid < total then 'partially_paid'
        else 'paid'
      end,
      updated_by = auth.uid(),
      updated_at = now()
  where id = new.receivable_id
    and status <> 'cancelled';

  return new;
end;
$$;

create or replace function public.reverse_receivable(
  p_id uuid,
  p_type text,
  p_date date,
  p_reason text
) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  owner_id uuid;
  current_status text;
  paid bigint;
  new_id uuid;
begin
  if not public.is_active_member() then raise exception 'Usuária inativa'; end if;
  if p_type not in ('correction', 'refund')
    or p_date is null
    or p_reason is null
    or length(trim(p_reason)) not between 3 and 300
  then
    raise exception 'Dados inválidos';
  end if;

  select r.professional_id, r.status into owner_id, current_status
  from public.receivables r
  where r.id = p_id
  for update;

  if not found or owner_id <> public.own_professional_id() then
    raise exception 'Estorno não autorizado';
  end if;

  select coalesce(sum(p.amount_cents), 0) into paid
  from public.payments p
  where p.receivable_id = p_id
    and p.reversal_id is null;

  if paid < 1 or current_status not in ('paid', 'partially_paid') then
    raise exception 'Recebível sem valor para estornar';
  end if;

  insert into public.financial_reversals(
    target_type, target_id, reversal_type, amount_cents, effective_date, reason
  ) values (
    'receivable', p_id, p_type, paid, p_date, trim(p_reason)
  ) returning id into new_id;

  update public.payments
  set reversal_id = new_id
  where receivable_id = p_id
    and reversal_id is null;

  if p_type = 'correction' then
    update public.receivables
    set status = 'pending',
        cancellation_reason = null,
        cancelled_at = null,
        cancelled_by = null,
        updated_by = auth.uid(),
        updated_at = now()
    where id = p_id;
  else
    update public.receivables
    set status = 'cancelled',
        cancellation_reason = trim(p_reason),
        cancelled_at = now(),
        cancelled_by = auth.uid(),
        updated_by = auth.uid(),
        updated_at = now()
    where id = p_id;
  end if;

  return new_id;
end;
$$;

create or replace function public.cancel_receivable(
  p_receivable_id uuid,
  p_reason text
) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  own_prof uuid;
  owner_id uuid;
  current_status text;
begin
  own_prof := public.own_professional_id();
  if own_prof is null then raise exception 'Profissional não autorizada'; end if;
  if p_reason is null or length(trim(p_reason)) not between 3 and 300 then
    raise exception 'Justificativa inválida';
  end if;

  select r.professional_id, r.status into owner_id, current_status
  from public.receivables r
  where r.id = p_receivable_id
  for update;

  if not found then raise exception 'Receita não encontrada'; end if;
  if owner_id <> own_prof then raise exception 'Cancelamento não autorizado'; end if;
  if current_status <> 'pending'
    or exists (
      select 1 from public.payments p
      where p.receivable_id = p_receivable_id
        and p.reversal_id is null
    )
  then
    raise exception 'Receita com recebimento ou movimentação de caixa não pode ser cancelada';
  end if;

  update public.receivables
  set status = 'cancelled',
      cancellation_reason = trim(p_reason),
      cancelled_at = now(),
      cancelled_by = auth.uid(),
      updated_by = auth.uid(),
      updated_at = now()
  where id = p_receivable_id;

  return p_receivable_id;
end;
$$;

create or replace function public.get_financial_dashboard(p_start date, p_end date) returns jsonb
language sql stable security invoker set search_path = '' as $$
  with base as (
    select public.get_financial_dashboard_base(p_start, p_end) as data
  ),
  active_cash_payments as (
    select p.id, p.receivable_id, p.amount_cents, p.paid_at
    from public.payments p
    where p.paid_at between p_start and p_end
      and p.reversal_id is null
  ),
  active_period_payments as (
    select p.receivable_id, p.amount_cents
    from public.payments p
    join public.receivables e on e.id = p.receivable_id
    where e.service_date between p_start and p_end
      and e.status <> 'cancelled'
      and p.reversal_id is null
  ),
  effective_paid_expenses as (
    select e.id, e.description, e.amount_cents, e.competence_date, e.paid_at,
      e.responsibility, e.professional_id, e.status
    from public.expenses e
    where e.status = 'paid' and e.paid_at between p_start and p_end
    union all
    select e.id, e.description, r.amount_cents, e.competence_date, r.original_paid_at,
      e.responsibility, e.professional_id, 'reversed'
    from public.financial_reversals r
    join public.expenses e on e.id = r.target_id
    where r.target_type = 'expense'
      and r.reversal_type = 'refund'
      and r.original_paid_at between p_start and p_end
  ),
  cash_reversals as (
    select r.id, r.target_type, r.target_id, r.amount_cents, r.effective_date, r.reversal_type,
      case when r.target_type = 'receivable' then e.description else x.description end as description,
      e.professional_id, x.responsibility, x.professional_id as expense_professional_id
    from public.financial_reversals r
    left join public.receivables e on r.target_type = 'receivable' and e.id = r.target_id
    left join public.expenses x on r.target_type = 'expense' and x.id = r.target_id
    where r.reversal_type = 'refund'
      and r.effective_date between p_start and p_end
  ),
  corrected_open_receivables as (
    select e.id, e.professional_id, e.description, c.full_name as client_name, e.amount_cents,
      coalesce(sum(p.amount_cents), 0)::bigint as paid_cents,
      (e.amount_cents - coalesce(sum(p.amount_cents), 0))::bigint as balance_cents,
      e.due_date, e.status
    from public.receivables e
    left join public.payments p on p.receivable_id = e.id and p.reversal_id is null
    left join public.clients c on c.id = e.client_id
    where e.professional_id = public.own_professional_id()
      and e.status in ('pending', 'partially_paid')
    group by e.id, c.full_name
    having e.amount_cents - coalesce(sum(p.amount_cents), 0) > 0
    order by e.due_date, e.created_at
  ),
  reversible_entries as (
    select e.id, 'receivable'::text as entry_type, e.description,
      coalesce(sum(p.amount_cents), 0)::bigint as amount_cents
    from public.receivables e
    join public.payments p on p.receivable_id = e.id and p.reversal_id is null
    where e.professional_id = public.own_professional_id()
      and e.status in ('paid', 'partially_paid')
    group by e.id
    union all
    select e.id, 'expense', e.description, e.amount_cents
    from public.expenses e
    where e.created_by = auth.uid()
      and e.status = 'paid'
      and not exists (
        select 1 from public.financial_reversals r
        where r.target_type = 'expense' and r.target_id = e.id
      )
  ),
  reopenable_entries as (
    select r.target_id as id, r.target_type as entry_type,
      case when r.target_type = 'receivable' then e.description else x.description end as description
    from public.financial_reversals r
    left join public.receivables e on r.target_type = 'receivable' and e.id = r.target_id
    left join public.expenses x on r.target_type = 'expense' and x.id = r.target_id
    where r.reversal_type = 'refund'
      and r.reopened_at is null
      and (
        (r.target_type = 'receivable' and e.professional_id = public.own_professional_id())
        or (r.target_type = 'expense' and x.created_by = auth.uid())
      )
  )
  select (select data from base) || jsonb_build_object(
    'cashPayments', coalesce((select jsonb_agg(to_jsonb(x)) from active_cash_payments x), '[]'::jsonb),
    'periodPayments', coalesce((select jsonb_agg(to_jsonb(x)) from active_period_payments x), '[]'::jsonb),
    'paidExpenses', coalesce((select jsonb_agg(to_jsonb(x)) from effective_paid_expenses x), '[]'::jsonb),
    'cashReversals', coalesce((select jsonb_agg(to_jsonb(x)) from cash_reversals x), '[]'::jsonb),
    'openReceivables', coalesce((select jsonb_agg(to_jsonb(x)) from corrected_open_receivables x), '[]'::jsonb),
    'reversibleEntries', coalesce((select jsonb_agg(to_jsonb(x)) from reversible_entries x), '[]'::jsonb),
    'reopenableEntries', coalesce((select jsonb_agg(to_jsonb(x)) from reopenable_entries x), '[]'::jsonb)
  );
$$;

revoke all on function public.validate_payment() from public;
revoke all on function public.refresh_receivable_status() from public;
revoke all on function public.reverse_receivable(uuid, text, date, text) from public, anon;
revoke all on function public.cancel_receivable(uuid, text) from public, anon;
revoke all on function public.get_financial_dashboard(date, date) from public, anon;
grant execute on function public.reverse_receivable(uuid, text, date, text) to authenticated;
grant execute on function public.cancel_receivable(uuid, text) to authenticated;
grant execute on function public.get_financial_dashboard(date, date) to authenticated;

commit;

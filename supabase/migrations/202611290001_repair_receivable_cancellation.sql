begin;

-- O cancelamento precisa preencher explicitamente os campos de auditoria.
-- Em produção, depender apenas do trigger deixava updated_by nulo em alguns
-- contextos SECURITY DEFINER e a restrição NOT NULL rejeitava a operação.
create or replace function public.cancel_receivable(
  p_receivable_id uuid,
  p_reason text
) returns uuid
language plpgsql
security definer
set search_path = ''
as $$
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
    or exists (select 1 from public.payments p where p.receivable_id = p_receivable_id)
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

revoke all on function public.cancel_receivable(uuid, text) from public, anon;
grant execute on function public.cancel_receivable(uuid, text) to authenticated;

commit;

begin;

-- Uma devolução real deve manter a entrada original no histórico de caixa e
-- registrar a saída oposta. Somente correções contábeis removem a entrada.
alter function public.get_financial_dashboard(date, date)
  rename to get_financial_dashboard_before_refund_cash_fix;

create function public.get_financial_dashboard(p_start date, p_end date) returns jsonb
language sql
security invoker
set search_path = ''
as $$
  select public.get_financial_dashboard_before_refund_cash_fix(p_start, p_end)
    || jsonb_build_object(
      'cashPayments', coalesce((
        select jsonb_agg(to_jsonb(active_payment))
        from (
          select p.id, p.receivable_id, p.amount_cents, p.paid_at
          from public.payments p
          left join public.financial_reversals r on r.id = p.reversal_id
          where p.paid_at between p_start and p_end
            and (
              p.reversal_id is null
              or (
                r.target_type = 'receivable'
                and r.reversal_type = 'refund'
              )
            )
        ) active_payment
      ), '[]'::jsonb)
    );
$$;

revoke all on function public.get_financial_dashboard_before_refund_cash_fix(date, date) from public, anon;
revoke all on function public.get_financial_dashboard(date, date) from public, anon;
grant execute on function public.get_financial_dashboard_before_refund_cash_fix(date, date) to authenticated;
grant execute on function public.get_financial_dashboard(date, date) to authenticated;

commit;

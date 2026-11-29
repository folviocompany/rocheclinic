begin;

-- A correção do ciclo de recebíveis substituiu a função final do dashboard.
-- Preserva essa leitura reparada como base e restaura as extensões adicionadas
-- posteriormente: categorias e recorrências de gastos.
alter function public.get_financial_dashboard(date, date)
  rename to get_financial_dashboard_receivable_lifecycle;

create function public.get_financial_dashboard(p_start date, p_end date) returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  result jsonb;
begin
  perform public.materialize_expense_recurrences(p_end);
  result := public.get_financial_dashboard_receivable_lifecycle(p_start, p_end);

  return result || jsonb_build_object(
    'expenseCategories', coalesce((
      select jsonb_agg(
        jsonb_build_object(
          'id', c.id,
          'name', c.name,
          'active', c.active
        ) order by c.name
      )
      from public.expense_categories c
    ), '[]'::jsonb),
    'expenseRecurrences', coalesce((
      select jsonb_agg(
        jsonb_build_object(
          'id', er.id,
          'description', er.description,
          'categoryId', er.category_id,
          'amountCents', er.amount_cents,
          'responsibility', er.responsibility,
          'active', er.active,
          'nextOccurrenceDate', er.next_occurrence_date
        ) order by er.description
      )
      from public.expense_recurrences er
      where er.created_by = auth.uid()
    ), '[]'::jsonb)
  );
end;
$$;

revoke all on function public.get_financial_dashboard_receivable_lifecycle(date, date) from public, anon;
revoke all on function public.get_financial_dashboard(date, date) from public, anon;
grant execute on function public.get_financial_dashboard_receivable_lifecycle(date, date) to authenticated;
grant execute on function public.get_financial_dashboard(date, date) to authenticated;

commit;

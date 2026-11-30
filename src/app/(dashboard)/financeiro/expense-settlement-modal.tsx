'use client';

import { useState, useTransition } from 'react';
import { zodResolver } from '@hookform/resolvers/zod';
import { useForm } from 'react-hook-form';
import { LoaderCircle } from 'lucide-react';
import { Button } from '@/components/ui/button';
import type { OpenExpenseRow } from '@/features/finances/dashboard';
import { formatMoney } from '@/features/finances/format';
import { expenseSettlementFormSchema, type ExpenseSettlementFormValues } from '@/features/finances/schema';
import { settleExpense } from './actions';
import { FinancialField, FinancialModal, FinancialPaymentMethodOptions, financialToday } from './financial-account-ui';

export function ExpenseSettlementModal({
  item,
  onClose,
  onSuccess,
}: {
  item: OpenExpenseRow;
  onClose: () => void;
  onSuccess: (message: string) => void;
}) {
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const form = useForm<ExpenseSettlementFormValues>({
    resolver: zodResolver(expenseSettlementFormSchema),
    defaultValues: { expenseId: item.id, paidAt: financialToday, paymentMethod: 'pix' },
  });

  function submit(values: ExpenseSettlementFormValues) {
    setError(null);
    startTransition(async () => {
      const result = await settleExpense(values);
      if (!result.ok) {
        if (result.fieldErrors) {
          Object.entries(result.fieldErrors).forEach(([field, message]) =>
            form.setError(field as keyof ExpenseSettlementFormValues, { message }),
          );
        }
        setError(result.message);
        return;
      }
      onSuccess(result.message);
    });
  }

  return (
    <FinancialModal
      labelledBy="settlement-title"
      overline="SAÍDA FINANCEIRA"
      title="Quitar conta a pagar"
      description={<>{item.description} · {formatMoney(item.amount_cents)}</>}
      pending={pending}
      onClose={onClose}
    >
      <form className="procedure-form" onSubmit={form.handleSubmit(submit)} noValidate>
        <input type="hidden" {...form.register('expenseId')} />
        <div className="form-row two">
          <FinancialField label="Data do pagamento" error={form.formState.errors.paidAt?.message}>
            <input type="date" {...form.register('paidAt')} />
          </FinancialField>
          <FinancialField label="Forma de pagamento" error={form.formState.errors.paymentMethod?.message}>
            <select {...form.register('paymentMethod')}><FinancialPaymentMethodOptions /></select>
          </FinancialField>
        </div>
        <p className="payment-balance">
          A quitação registrará uma saída de caixa integral de {formatMoney(item.amount_cents)}.
        </p>
        {error && <p className="alert error">{error}</p>}
        <div className="modal-actions">
          <Button type="button" variant="outline" onClick={onClose} disabled={pending}>Cancelar</Button>
          <Button type="submit" disabled={pending}>
            {pending ? <><LoaderCircle className="spin" size={17}/> Salvando…</> : 'Confirmar pagamento'}
          </Button>
        </div>
      </form>
    </FinancialModal>
  );
}

'use client';

import { useState, useTransition } from 'react';
import { zodResolver } from '@hookform/resolvers/zod';
import { useForm } from 'react-hook-form';
import { LoaderCircle } from 'lucide-react';
import { Button } from '@/components/ui/button';
import type { OpenReceivableRow } from '@/features/finances/dashboard';
import { formatMoney } from '@/features/finances/format';
import { paymentFormSchema, type PaymentFormValues } from '@/features/finances/schema';
import { registerPayment } from './actions';
import { FinancialField, FinancialModal, FinancialPaymentMethodOptions, financialToday } from './financial-account-ui';

const centsToInput = (cents: number) => (cents / 100).toFixed(2).replace('.', ',');

export function ReceivablePaymentModal({
  item,
  onClose,
  onSuccess,
}: {
  item: OpenReceivableRow;
  onClose: () => void;
  onSuccess: (message: string) => void;
}) {
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const form = useForm<PaymentFormValues>({
    resolver: zodResolver(paymentFormSchema),
    defaultValues: {
      receivableId: item.id,
      amount: centsToInput(item.balance_cents),
      paidAt: financialToday,
      paymentMethod: 'pix',
      notes: '',
    },
  });

  function submit(values: PaymentFormValues) {
    setError(null);
    startTransition(async () => {
      const result = await registerPayment(values);
      if (!result.ok) {
        if (result.fieldErrors) {
          Object.entries(result.fieldErrors).forEach(([field, message]) =>
            form.setError(field as keyof PaymentFormValues, { message }),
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
      labelledBy="payment-title"
      overline="ENTRADA FINANCEIRA"
      title="Registrar recebimento"
      description={<>{item.description} · saldo de {formatMoney(item.balance_cents)}</>}
      pending={pending}
      onClose={onClose}
    >
      <form className="procedure-form" onSubmit={form.handleSubmit(submit)} noValidate>
        <input type="hidden" {...form.register('receivableId')} />
        <div className="form-row three">
          <FinancialField label="Valor recebido (R$)" error={form.formState.errors.amount?.message}>
            <input {...form.register('amount')} inputMode="decimal" aria-describedby="payment-balance" />
          </FinancialField>
          <FinancialField label="Data do recebimento" error={form.formState.errors.paidAt?.message}>
            <input type="date" {...form.register('paidAt')} />
          </FinancialField>
          <FinancialField label="Forma de pagamento" error={form.formState.errors.paymentMethod?.message}>
            <select {...form.register('paymentMethod')}><FinancialPaymentMethodOptions /></select>
          </FinancialField>
        </div>
        <p className="payment-balance" id="payment-balance">
          O valor não pode ultrapassar {formatMoney(item.balance_cents)}.
        </p>
        <FinancialField label="Observações" hint="Opcional" error={form.formState.errors.notes?.message}>
          <textarea {...form.register('notes')} rows={3} />
        </FinancialField>
        {error && <p className="alert error">{error}</p>}
        <div className="modal-actions">
          <Button type="button" variant="outline" onClick={onClose} disabled={pending}>Cancelar</Button>
          <Button type="submit" disabled={pending}>
            {pending ? <><LoaderCircle className="spin" size={17}/> Salvando…</> : 'Confirmar recebimento'}
          </Button>
        </div>
      </form>
    </FinancialModal>
  );
}

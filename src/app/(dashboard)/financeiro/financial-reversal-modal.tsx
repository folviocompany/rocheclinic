'use client';

import { useTransition } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { LoaderCircle } from 'lucide-react';
import { Button } from '@/components/ui/button';
import type { ReversibleEntry } from '@/features/finances/dashboard';
import { formatMoney } from '@/features/finances/format';
import {
  financialReopenSchema,
  financialReversalSchema,
  type FinancialReopenValues,
  type FinancialReversalValues,
} from '@/features/finances/schema';
import { reopenFinancialEntry, reverseFinancialEntry } from './actions';
import { FinancialField, FinancialModal, financialToday } from './financial-account-ui';

export type ReopenableEntry = {
  id: string;
  entry_type: 'receivable' | 'expense';
  description: string;
};

export function FinancialReversalModal({
  mode,
  entries,
  reopenable,
  onClose,
  onSuccess,
}: {
  mode: 'reverse' | 'reopen';
  entries: ReversibleEntry[];
  reopenable: ReopenableEntry[];
  onClose: () => void;
  onSuccess: (message: string) => void;
}) {
  return mode === 'reverse'
    ? <ReversalForm entries={entries} onClose={onClose} onSuccess={onSuccess} />
    : <ReopenForm entries={reopenable} onClose={onClose} onSuccess={onSuccess} />;
}

function ReversalForm({
  entries,
  onClose,
  onSuccess,
}: {
  entries: ReversibleEntry[];
  onClose: () => void;
  onSuccess: (message: string) => void;
}) {
  const [pending, startTransition] = useTransition();
  const form = useForm<FinancialReversalValues>({
    resolver: zodResolver(financialReversalSchema),
    defaultValues: {
      entryId: '',
      entryType: 'receivable',
      reversalType: 'correction',
      effectiveDate: financialToday,
      reason: '',
    },
  });

  function submit(values: FinancialReversalValues) {
    startTransition(async () => {
      const result = await reverseFinancialEntry(values);
      if (!result.ok) {
        form.setError('reason', { message: result.message });
        return;
      }
      onSuccess(result.message);
    });
  }

  function selectEntry(id: string) {
    const entry = entries.find((item) => item.id === id);
    if (entry) form.setValue('entryType', entry.entry_type);
  }

  return <FinancialModal
    labelledBy="reversal-title"
    overline="ESTORNO AUDITÁVEL"
    title="Registrar estorno"
    description="Selecione o que aconteceu para manter caixa e saldo consistentes."
    pending={pending}
    onClose={onClose}
  >
    <form className="procedure-form" onSubmit={form.handleSubmit(submit)} noValidate>
      <input type="hidden" {...form.register('entryType')} />
      <div className="form-row two">
        <FinancialField label="Lançamento" error={form.formState.errors.entryId?.message}>
          <select
            {...form.register('entryId')}
            onChange={(event) => {
              form.register('entryId').onChange(event);
              selectEntry(event.target.value);
            }}
          >
            <option value="">Selecione</option>
            {entries.map((entry) => <option key={`${entry.entry_type}-${entry.id}`} value={entry.id}>
              {entry.entry_type === 'receivable' ? 'Recebimento' : 'Pagamento'} · {entry.description} · {formatMoney(entry.amount_cents)}
            </option>)}
          </select>
        </FinancialField>
        <FinancialField label="O que aconteceu?" error={form.formState.errors.reversalType?.message}>
          <select {...form.register('reversalType')}>
            <option value="correction">Registro feito por engano</option>
            <option value="refund">Dinheiro devolvido de verdade</option>
          </select>
        </FinancialField>
      </div>
      <FinancialField label="Data efetiva" error={form.formState.errors.effectiveDate?.message}>
        <input type="date" {...form.register('effectiveDate')} />
      </FinancialField>
      <FinancialField label="Justificativa" error={form.formState.errors.reason?.message}>
        <textarea rows={4} {...form.register('reason')} />
      </FinancialField>
      <div className="modal-actions">
        <Button type="button" variant="outline" onClick={onClose} disabled={pending}>Cancelar</Button>
        <Button type="submit" disabled={pending}>
          {pending ? <><LoaderCircle className="spin" size={17}/> Salvando…</> : 'Confirmar estorno'}
        </Button>
      </div>
    </form>
  </FinancialModal>;
}

function ReopenForm({
  entries,
  onClose,
  onSuccess,
}: {
  entries: ReopenableEntry[];
  onClose: () => void;
  onSuccess: (message: string) => void;
}) {
  const [pending, startTransition] = useTransition();
  const form = useForm<FinancialReopenValues>({
    resolver: zodResolver(financialReopenSchema),
    defaultValues: { entryId: '', entryType: 'receivable', reason: '' },
  });

  function submit(values: FinancialReopenValues) {
    startTransition(async () => {
      const result = await reopenFinancialEntry(values);
      if (!result.ok) {
        form.setError('reason', { message: result.message });
        return;
      }
      onSuccess(result.message);
    });
  }

  return <FinancialModal
    labelledBy="reopen-title"
    overline="REABERTURA AUDITÁVEL"
    title="Reabrir conta"
    description="A conta voltará a ficar pendente sem apagar a devolução anterior."
    pending={pending}
    onClose={onClose}
  >
    <form className="procedure-form" onSubmit={form.handleSubmit(submit)} noValidate>
      <input type="hidden" {...form.register('entryType')} />
      <FinancialField label="Conta" error={form.formState.errors.entryId?.message}>
        <select
          {...form.register('entryId')}
          onChange={(event) => {
            form.setValue('entryId', event.target.value);
            const entry = entries.find((item) => item.id === event.target.value);
            if (entry) form.setValue('entryType', entry.entry_type);
          }}
        >
          <option value="">Selecione</option>
          {entries.map((entry) => <option key={`${entry.entry_type}-${entry.id}`} value={entry.id}>{entry.description}</option>)}
        </select>
      </FinancialField>
      <FinancialField label="Justificativa" error={form.formState.errors.reason?.message}>
        <textarea rows={4} {...form.register('reason')} />
      </FinancialField>
      <div className="modal-actions">
        <Button type="button" variant="outline" onClick={onClose} disabled={pending}>Cancelar</Button>
        <Button type="submit" disabled={pending}>
          {pending ? <><LoaderCircle className="spin" size={17}/> Salvando…</> : 'Confirmar reabertura'}
        </Button>
      </div>
    </form>
  </FinancialModal>;
}

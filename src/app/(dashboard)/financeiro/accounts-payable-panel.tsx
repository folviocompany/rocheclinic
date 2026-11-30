'use client';

import { useState } from 'react';
import dynamic from 'next/dynamic';
import { ReceiptText } from 'lucide-react';
import type { OpenExpenseRow } from '@/features/finances/dashboard';
import { formatMoney } from '@/features/finances/format';
import { FinancialAccountPanel, FinancialAccountRow, FinancialModalLoading, financialToday, formatFinancialDate } from './financial-account-ui';
import type { FinancialCancellationTarget } from './financial-cancellation-modal';

const ExpenseSettlementModal = dynamic(() =>
  import('./expense-settlement-modal').then((module) => module.ExpenseSettlementModal),
  { loading: () => <FinancialModalLoading /> },
);
const FinancialCancellationModal = dynamic(() =>
  import('./financial-cancellation-modal').then((module) => module.FinancialCancellationModal),
  { loading: () => <FinancialModalLoading /> },
);

export function AccountsPayablePanel({ items }: { items: OpenExpenseRow[] }) {
  const [selected, setSelected] = useState<OpenExpenseRow | null>(null);
  const [cancellation, setCancellation] = useState<FinancialCancellationTarget | null>(null);
  const [notice, setNotice] = useState<{ kind: 'success' | 'error'; text: string } | null>(null);

  function openSettlement(item: OpenExpenseRow) {
    setNotice(null);
    setSelected(item);
  }

  return <>
    <FinancialAccountPanel overline="CONTAS A PAGAR" title="Gastos pendentes sob sua responsabilidade" count={items.length} emptyText="Você não possui contas a pagar em aberto." notice={notice} className="payables-card">
      {items.map((item) => <FinancialAccountRow
        key={item.id}
        icon={<ReceiptText size={18} />}
        iconClassName="expense"
        overdue={item.due_date < financialToday}
        title={item.description}
        detail={<>{item.category} · Vence em {formatFinancialDate(item.due_date)} · {item.responsibility === 'shared' ? 'Clínica' : 'Individual'}</>}
        values={<><strong>{formatMoney(item.amount_cents)}</strong><span>{item.status === 'planned' ? 'prevista' : 'pendente'}</span></>}
        actionLabel="Registrar pagamento"
        onAction={() => openSettlement(item)}
        secondaryActionLabel="Lançamento errado"
        onSecondaryAction={() => setCancellation({ id: item.id, type: 'expense', description: item.description })}
      />)}
    </FinancialAccountPanel>

    {selected && <ExpenseSettlementModal
      item={selected}
      onClose={() => setSelected(null)}
      onSuccess={(message) => { setSelected(null); setNotice({ kind: 'success', text: message }); }}
    />}
    {cancellation && <FinancialCancellationModal target={cancellation} onClose={() => setCancellation(null)} onSuccess={(message) => { setCancellation(null); setNotice({ kind: 'success', text: message }); }} />}
  </>;
}

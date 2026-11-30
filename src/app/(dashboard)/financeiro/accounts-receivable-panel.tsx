'use client';

import { useState } from 'react';
import dynamic from 'next/dynamic';
import { Clock3 } from 'lucide-react';
import type { OpenReceivableRow } from '@/features/finances/dashboard';
import { formatMoney } from '@/features/finances/format';
import { FinancialAccountPanel, FinancialAccountRow, FinancialModalLoading, financialToday, formatFinancialDate } from './financial-account-ui';
import type { FinancialCancellationTarget } from './financial-cancellation-modal';

const ReceivablePaymentModal = dynamic(() =>
  import('./receivable-payment-modal').then((module) => module.ReceivablePaymentModal),
  { loading: () => <FinancialModalLoading /> },
);
const FinancialCancellationModal = dynamic(() =>
  import('./financial-cancellation-modal').then((module) => module.FinancialCancellationModal),
  { loading: () => <FinancialModalLoading /> },
);

export function AccountsReceivablePanel({ items }: { items: OpenReceivableRow[] }) {
  const [selected, setSelected] = useState<OpenReceivableRow | null>(null);
  const [cancellation, setCancellation] = useState<FinancialCancellationTarget | null>(null);
  const [notice, setNotice] = useState<{ kind: 'success' | 'error'; text: string } | null>(null);

  function openPayment(item: OpenReceivableRow) {
    setNotice(null);
    setSelected(item);
  }

  return <>
    <FinancialAccountPanel overline="CONTAS A RECEBER" title="Recebimentos pendentes da sua carteira" count={items.length} emptyText="Você não possui contas a receber em aberto." notice={notice}>
      {items.map((item) => <FinancialAccountRow
        key={item.id}
        icon={<Clock3 size={18} />}
        overdue={item.due_date < financialToday}
        title={item.description}
        detail={<>{item.client_name || 'Sem cliente vinculada'} · Vence em {formatFinancialDate(item.due_date)}</>}
        values={<><small>Total {formatMoney(item.amount_cents)}</small><strong>{formatMoney(item.balance_cents)}</strong><span>saldo aberto</span></>}
        actionLabel="Registrar recebimento"
        onAction={() => openPayment(item)}
        secondaryActionLabel="Cancelar"
        onSecondaryAction={() => setCancellation({ id: item.id, type: 'receivable', description: item.description })}
      />)}
    </FinancialAccountPanel>

    {selected && <ReceivablePaymentModal
      item={selected}
      onClose={() => setSelected(null)}
      onSuccess={(message) => { setSelected(null); setNotice({ kind: 'success', text: message }); }}
    />}
    {cancellation && <FinancialCancellationModal target={cancellation} onClose={() => setCancellation(null)} onSuccess={(message) => { setCancellation(null); setNotice({ kind: 'success', text: message }); }} />}
  </>;
}

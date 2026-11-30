'use client';

import { useState } from 'react';
import dynamic from 'next/dynamic';
import { RotateCcw } from 'lucide-react';
import { Button } from '@/components/ui/button';
import type { ReversibleEntry } from '@/features/finances/dashboard';
import { FinancialModalLoading } from './financial-account-ui';
import type { ReopenableEntry } from './financial-reversal-modal';

const FinancialReversalModal = dynamic(() =>
  import('./financial-reversal-modal').then((module) => module.FinancialReversalModal),
  { loading: () => <FinancialModalLoading /> },
);

export function FinancialReversalPanel({
  entries,
  reopenable,
}: {
  entries: ReversibleEntry[];
  reopenable: ReopenableEntry[];
}) {
  const [mode, setMode] = useState<'reverse' | 'reopen' | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  return <>
    <section className="reversal-card">
      <div>
        <span className="overline">CORREÇÕES DE CAIXA</span>
        <h2>Estornos financeiros</h2>
        <p>Somente valores já recebidos ou pagos aparecem aqui. Gastos pendentes lançados por engano devem ser cancelados em Contas a pagar.</p>
        {notice && <p className="alert success">{notice}</p>}
      </div>
      <div className="financial-account-actions">
        <Button variant="outline" disabled={!reopenable.length} onClick={() => setMode('reopen')}>
          Reabrir conta
        </Button>
        <Button variant="outline" disabled={!entries.length} onClick={() => setMode('reverse')}>
          <RotateCcw size={17}/> Novo estorno
        </Button>
      </div>
    </section>
    {mode && <FinancialReversalModal
      mode={mode}
      entries={entries}
      reopenable={reopenable}
      onClose={() => setMode(null)}
      onSuccess={(message) => { setMode(null); setNotice(message); }}
    />}
  </>;
}

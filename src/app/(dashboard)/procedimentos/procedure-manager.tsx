'use client';

import dynamic from 'next/dynamic';
import { useState, useTransition } from 'react';
import { Clock3, Edit3, Plus, RotateCcw, Sparkles, ToggleLeft, ToggleRight } from 'lucide-react';
import { Button } from '@/components/ui/button';
import type { ProcedureListItem } from '@/features/procedures/model';
import { setProcedureActive } from './actions';

const ProcedureFormModal = dynamic(
  () => import('./procedure-form-modal').then((module) => module.ProcedureFormModal),
  { ssr: false, loading: () => <div className="modal-backdrop"><div className="procedure-modal skeleton skeleton-card" /></div> },
);

const money = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });

export function ProcedureManager({ procedures }: { procedures: ProcedureListItem[] }) {
  const [editing, setEditing] = useState<ProcedureListItem | null | 'new'>(null);
  const [notice, setNotice] = useState<{ kind: 'success' | 'error'; text: string } | null>(null);
  const [pending, startTransition] = useTransition();
  const activeCount = procedures.filter((item) => item.active).length;

  function changeStatus(procedure: ProcedureListItem) {
    setNotice(null);
    startTransition(async () => {
      const result = await setProcedureActive(procedure.id, !procedure.active);
      setNotice({ kind: result.ok ? 'success' : 'error', text: result.message });
    });
  }

  return <>
    <div className="procedure-toolbar">
      <div><strong>{activeCount}</strong><span>{activeCount === 1 ? 'procedimento ativo' : 'procedimentos ativos'}</span></div>
      <Button type="button" onClick={() => { setNotice(null); setEditing('new'); }}><Plus size={17} /> Novo procedimento</Button>
    </div>

    {notice && <p className={`alert ${notice.kind === 'error' ? 'error' : 'success'}`} role="status">{notice.text}</p>}

    {procedures.length === 0 ? <section className="procedure-empty">
      <span><Sparkles size={27} /></span><h2>Comece pelo seu primeiro procedimento</h2>
      <p>Cadastre seus serviços com valor, duração e previsão de retorno. Este catálogo pertence somente à sua conta.</p>
      <Button type="button" onClick={() => setEditing('new')}><Plus size={17} /> Cadastrar procedimento</Button>
    </section> : <div className="procedure-grid">
      {procedures.map((procedure) => <article className={`procedure-card ${procedure.active ? '' : 'inactive'}`} key={procedure.id}>
        <div className="procedure-card-top"><span className="category-badge">{procedure.category}</span><span className={`state-badge ${procedure.active ? 'active' : ''}`}>{procedure.active ? 'Ativo' : 'Inativo'}</span></div>
        <h2>{procedure.name}</h2>
        <p className="procedure-description">{procedure.description || 'Sem descrição.'}</p>
        <div className="procedure-meta"><strong>{money.format(procedure.price_cents / 100)}</strong><span><Clock3 size={15} /> {procedure.duration_minutes} min</span>{procedure.return_interval_days && <span><RotateCcw size={15} /> {procedure.return_interval_days} dias</span>}</div>
        {procedure.return_interval_days && procedure.requires_return_confirmation && <p className="confirmation-note">Retorno sujeito à confirmação profissional</p>}
        <div className="procedure-actions"><button type="button" onClick={() => { setNotice(null); setEditing(procedure); }} disabled={pending}><Edit3 size={16} /> Editar</button><button type="button" onClick={() => changeStatus(procedure)} disabled={pending}>{procedure.active ? <ToggleRight size={18} /> : <ToggleLeft size={18} />}{procedure.active ? 'Desativar' : 'Ativar'}</button></div>
      </article>)}
    </div>}

    {editing && <ProcedureFormModal procedure={editing === 'new' ? null : editing} onClose={() => setEditing(null)} onSuccess={(message) => { setEditing(null); setNotice({ kind: 'success', text: message }); }} />}
  </>;
}

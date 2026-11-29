'use client';

import { useEffect, useState, useTransition, type ReactNode } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { LoaderCircle, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { centsToPriceInput, procedureFormSchema, type ProcedureFormValues } from '@/features/procedures/schema';
import type { ProcedureListItem } from '@/features/procedures/model';
import { saveProcedure } from './actions';

const emptyForm: ProcedureFormValues = {
  name: '', category: '', description: '', price: '', durationMinutes: '60', returnIntervalDays: '',
  requiresReturnConfirmation: true, active: true,
};

function toFormValues(procedure: ProcedureListItem): ProcedureFormValues {
  return {
    id: procedure.id,
    name: procedure.name,
    category: procedure.category,
    description: procedure.description ?? '',
    price: centsToPriceInput(procedure.price_cents),
    durationMinutes: String(procedure.duration_minutes),
    returnIntervalDays: procedure.return_interval_days ? String(procedure.return_interval_days) : '',
    requiresReturnConfirmation: procedure.requires_return_confirmation,
    active: procedure.active,
  };
}

export function ProcedureFormModal({ procedure, onClose, onSuccess }: { procedure: ProcedureListItem | null; onClose: () => void; onSuccess: (message: string) => void }) {
  const [pending, startTransition] = useTransition();
  const [errorNotice, setErrorNotice] = useState<string | null>(null);
  const form = useForm<ProcedureFormValues>({ resolver: zodResolver(procedureFormSchema), defaultValues: procedure ? toFormValues(procedure) : emptyForm });

  useEffect(() => form.reset(procedure ? toFormValues(procedure) : emptyForm), [form, procedure]);

  function submit(values: ProcedureFormValues) {
    setErrorNotice(null);
    startTransition(async () => {
      const result = await saveProcedure(values);
      if (!result.ok) {
        if (result.fieldErrors) Object.entries(result.fieldErrors).forEach(([field, message]) => form.setError(field as keyof ProcedureFormValues, { message }));
        setErrorNotice(result.message);
        return;
      }
      onSuccess(result.message);
    });
  }

  return <div className="modal-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget && !pending) onClose(); }}>
    <section className="procedure-modal" role="dialog" aria-modal="true" aria-labelledby="procedure-form-title">
      <div className="modal-heading"><div><span className="overline">MEU CATÁLOGO</span><h2 id="procedure-form-title">{procedure ? 'Editar procedimento' : 'Novo procedimento'}</h2><p>As informações ficam vinculadas somente à sua conta.</p></div><button type="button" className="modal-close" onClick={onClose} disabled={pending} aria-label="Fechar"><X size={20} /></button></div>
      <form className="procedure-form" onSubmit={form.handleSubmit(submit)} noValidate>
        <div className="form-row two"><FormField label="Nome do procedimento" error={form.formState.errors.name?.message}><input {...form.register('name')} maxLength={120} placeholder="Ex.: Volume brasileiro" autoFocus /></FormField><FormField label="Categoria" error={form.formState.errors.category?.message}><input {...form.register('category')} maxLength={80} placeholder="Ex.: Cílios" /></FormField></div>
        <FormField label="Descrição curta (opcional)" error={form.formState.errors.description?.message}><textarea {...form.register('description')} maxLength={500} rows={3} placeholder="Uma breve descrição para identificar o serviço" /></FormField>
        <div className="form-row three"><FormField label="Valor padrão (R$)" error={form.formState.errors.price?.message}><input {...form.register('price')} inputMode="decimal" placeholder="150,00" /></FormField><FormField label="Duração (minutos)" error={form.formState.errors.durationMinutes?.message}><input {...form.register('durationMinutes')} inputMode="numeric" /></FormField><FormField label="Retorno sugerido (dias)" hint="Opcional" error={form.formState.errors.returnIntervalDays?.message}><input {...form.register('returnIntervalDays')} inputMode="numeric" placeholder="Ex.: 21" /></FormField></div>
        <label className="check-field"><input type="checkbox" {...form.register('requiresReturnConfirmation')} /><span><strong>Confirmar o retorno com a profissional</strong><small>Recomendado para procedimentos que não possuem intervalo universal.</small></span></label>
        <label className="check-field compact"><input type="checkbox" {...form.register('active')} /><span><strong>Procedimento ativo</strong><small>Disponível para futuros agendamentos.</small></span></label>
        {errorNotice && <p className="alert error" role="alert">{errorNotice}</p>}
        <div className="modal-actions"><Button type="button" variant="outline" onClick={onClose} disabled={pending}>Cancelar</Button><Button type="submit" disabled={pending}>{pending ? <><LoaderCircle className="spin" size={17} /> Salvando…</> : procedure ? 'Salvar alterações' : 'Cadastrar procedimento'}</Button></div>
      </form>
    </section>
  </div>;
}

function FormField({ label, hint, error, children }: { label: string; hint?: string; error?: string; children: ReactNode }) {
  return <label className="form-field"><span>{label}{hint && <small>{hint}</small>}</span>{children}{error && <em role="alert">{error}</em>}</label>;
}

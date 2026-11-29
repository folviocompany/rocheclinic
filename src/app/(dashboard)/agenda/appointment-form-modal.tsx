'use client';

import { useRef, useState, useTransition, type ReactNode } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { CalendarCheck, LoaderCircle, ShieldCheck, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { useModalFocus } from '@/components/ui/use-modal-focus';
import type { AgendaClientOption, AgendaProcedureOption, AgendaRoomOption } from '@/features/appointments/data-access';
import {
  appointmentFormSchema,
  centsToAppointmentMoney,
  suggestAppointmentEnd,
  type AppointmentFormValues,
} from '@/features/appointments/schema';
import { createAppointment } from './actions';

export function AppointmentFormModal({ date, professionalName, clients, procedures, rooms, onClose, onResult }: {
  date: string;
  professionalName: string;
  clients: AgendaClientOption[];
  procedures: AgendaProcedureOption[];
  rooms: AgendaRoomOption[];
  onClose: () => void;
  onResult: (result: { kind: 'success' | 'error'; text: string; date: string }) => void;
}) {
  const dialog = useRef<HTMLElement>(null);
  const [pending, startTransition] = useTransition();
  const [errorNotice, setErrorNotice] = useState<string | null>(null);
  const form = useForm<AppointmentFormValues>({
    resolver: zodResolver(appointmentFormSchema),
    defaultValues: { clientId: '', procedureId: '', roomId: '', date, startTime: '09:00', endTime: '10:00', expectedAmount: '', administrativeNotes: '' },
  });

  useModalFocus(dialog, onClose, pending);

  const procedureField = form.register('procedureId');
  const startField = form.register('startTime');

  function applyProcedure(procedureId: string, startTime = form.getValues('startTime')) {
    const procedure = procedures.find((item) => item.id === procedureId);
    if (!procedure) return;
    form.setValue('expectedAmount', centsToAppointmentMoney(procedure.priceCents), { shouldValidate: true });
    const suggestedEnd = suggestAppointmentEnd(startTime, procedure.durationMinutes);
    if (suggestedEnd) form.setValue('endTime', suggestedEnd, { shouldValidate: true });
  }

  function submit(values: AppointmentFormValues) {
    setErrorNotice(null);
    startTransition(async () => {
      const result = await createAppointment(values);
      if (!result.ok) {
        if (result.fieldErrors) Object.entries(result.fieldErrors).forEach(([field, message]) => form.setError(field as keyof AppointmentFormValues, { message }));
        setErrorNotice(result.message);
        return;
      }
      onResult({ kind: 'success', text: result.message, date: values.date });
    });
  }

  function fieldA11y(name: keyof AppointmentFormValues) {
    const invalid = Boolean(form.formState.errors[name]);
    return { 'aria-invalid': invalid, 'aria-describedby': invalid ? `${name}-error` : undefined };
  }

  return <div className="modal-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget && !pending) onClose(); }}><section ref={dialog} tabIndex={-1} className="procedure-modal appointment-modal" role="dialog" aria-modal="true" aria-labelledby="appointment-form-title"><div className="modal-heading"><div><span className="overline">NOVO HORÁRIO</span><h2 id="appointment-form-title">Novo agendamento</h2><p>O horário será criado na agenda de {professionalName}.</p></div><button type="button" className="modal-close" onClick={onClose} disabled={pending} aria-label="Fechar"><X size={20} /></button></div><form className="procedure-form" onSubmit={form.handleSubmit(submit)} noValidate>
    <div className="appointment-owner-note"><ShieldCheck size={17} /><span><strong>Profissional responsável</strong>{professionalName}</span><span className="appointment-initial-status"><CalendarCheck size={15} /> Status inicial: Agendado</span></div>
    <div className="form-row two"><FormField label="Cliente" error={form.formState.errors.clientId?.message} errorId="clientId-error"><select {...form.register('clientId')} {...fieldA11y('clientId')} data-autofocus><option value="">Selecione a cliente</option>{clients.map((client) => <option value={client.id} key={client.id}>{client.name}</option>)}</select></FormField><FormField label="Procedimento" error={form.formState.errors.procedureId?.message} errorId="procedureId-error"><select {...procedureField} {...fieldA11y('procedureId')} onChange={(event) => { void procedureField.onChange(event); applyProcedure(event.target.value); }}><option value="">Selecione o procedimento</option>{procedures.map((procedure) => <option value={procedure.id} key={procedure.id}>{procedure.name} · {procedure.durationMinutes} min</option>)}</select></FormField></div>
    <div className="form-row three"><FormField label="Data" error={form.formState.errors.date?.message} errorId="date-error"><input type="date" {...form.register('date')} {...fieldA11y('date')} /></FormField><FormField label="Horário inicial" error={form.formState.errors.startTime?.message} errorId="startTime-error"><input type="time" step={60} {...startField} {...fieldA11y('startTime')} onChange={(event) => { void startField.onChange(event); applyProcedure(form.getValues('procedureId'), event.target.value); }} /></FormField><FormField label="Horário final" error={form.formState.errors.endTime?.message} errorId="endTime-error"><input type="time" step={60} {...form.register('endTime')} {...fieldA11y('endTime')} /></FormField></div>
    <div className="form-row two"><FormField label="Valor previsto (R$)" hint="Editável" error={form.formState.errors.expectedAmount?.message} errorId="expectedAmount-error"><input inputMode="decimal" placeholder="150,00" {...form.register('expectedAmount')} {...fieldA11y('expectedAmount')} /></FormField><FormField label="Sala" hint="Opcional" error={form.formState.errors.roomId?.message} errorId="roomId-error"><select {...form.register('roomId')} {...fieldA11y('roomId')}><option value="">Sem sala definida</option>{rooms.map((room) => <option value={room.id} key={room.id}>{room.name}</option>)}</select></FormField></div>
    <FormField label="Observações administrativas" hint="Privadas" error={form.formState.errors.administrativeNotes?.message} errorId="administrativeNotes-error"><textarea rows={3} maxLength={500} placeholder="Preferências de contato ou informações para organizar o atendimento" {...form.register('administrativeNotes')} {...fieldA11y('administrativeNotes')} /></FormField>
    {errorNotice && <p className="alert error" role="alert">{errorNotice}</p>}
    <div className="modal-actions"><Button type="button" variant="outline" onClick={onClose} disabled={pending}>Cancelar</Button><Button type="submit" disabled={pending}>{pending ? <><LoaderCircle className="spin" size={17} /> Agendando…</> : 'Criar agendamento'}</Button></div>
  </form></section></div>;
}

function FormField({ label, hint, error, errorId, children }: { label: string; hint?: string; error?: string; errorId: string; children: ReactNode }) {
  return <label className="form-field"><span>{label}{hint && <small>{hint}</small>}</span>{children}{error && <em id={errorId} role="alert">{error}</em>}</label>;
}

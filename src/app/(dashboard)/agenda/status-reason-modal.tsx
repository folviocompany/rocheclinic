'use client';

import { useRef, useState, useTransition, type FormEvent } from 'react';
import { CircleOff, LoaderCircle, UserRound, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { useModalFocus } from '@/components/ui/use-modal-focus';
import { changeAppointmentStatus } from './actions';

export function StatusReasonModal({ appointmentId, clientName, status, onClose, onResult }: {
  appointmentId: string;
  clientName: string;
  status: 'cancelled' | 'no_show';
  onClose: () => void;
  onResult: (result: { kind: 'success' | 'error'; text: string }) => void;
}) {
  const dialog = useRef<HTMLElement>(null);
  const [reason, setReason] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const cancelled = status === 'cancelled';

  useModalFocus(dialog, onClose, pending);

  function submit(event: FormEvent) {
    event.preventDefault();
    setError(null);
    startTransition(async () => {
      const result = await changeAppointmentStatus({ id: appointmentId, status, reason });
      if (!result.ok) { setError(result.message); return; }
      onResult({ kind: 'success', text: result.message });
    });
  }

  return <div className="modal-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget && !pending) onClose(); }}><section ref={dialog} tabIndex={-1} className="procedure-modal status-reason-modal" role="dialog" aria-modal="true" aria-labelledby="status-reason-title"><div className="modal-heading"><div><span className="overline">HISTÓRICO PRESERVADO</span><h2 id="status-reason-title">{cancelled ? 'Cancelar agendamento' : 'Registrar ausência'}</h2><p>{clientName} · informe o motivo para manter a auditoria.</p></div><button type="button" className="modal-close" onClick={onClose} disabled={pending} aria-label="Fechar"><X size={20} /></button></div><form className="procedure-form" onSubmit={submit}><div className="status-reason-icon">{cancelled ? <CircleOff size={21} /> : <UserRound size={21} />}<p>{cancelled ? 'O horário será liberado para um novo agendamento.' : 'O horário ficará registrado como não comparecimento.'}</p></div><label className="form-field"><span>Justificativa</span><textarea data-autofocus value={reason} onChange={(event) => setReason(event.target.value)} minLength={3} maxLength={300} rows={4} required aria-invalid={Boolean(error)} aria-describedby={error ? 'status-reason-error' : undefined} placeholder={cancelled ? 'Ex.: Cliente solicitou o cancelamento' : 'Ex.: Cliente não compareceu e não respondeu ao contato'} /></label>{error && <p id="status-reason-error" className="alert error" role="alert">{error}</p>}<div className="modal-actions"><Button type="button" variant="outline" onClick={onClose} disabled={pending}>Voltar</Button><Button type="submit" disabled={pending || reason.trim().length < 3}>{pending ? <><LoaderCircle className="spin" size={17} /> Salvando…</> : cancelled ? 'Confirmar cancelamento' : 'Registrar ausência'}</Button></div></form></section></div>;
}

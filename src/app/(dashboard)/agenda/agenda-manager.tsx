'use client';

import dynamic from 'next/dynamic';
import { useState, useTransition, type CSSProperties } from 'react';
import { useRouter } from 'next/navigation';
import {
  CalendarDays,
  Check,
  ChevronLeft,
  ChevronRight,
  CircleOff,
  Clock3,
  LoaderCircle,
  MapPin,
  Play,
  Plus,
  ShieldCheck,
  UserRound,
  WalletCards,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import type { DailyAgendaData, AgendaProfessionalOption } from '@/features/appointments/data-access';
import { appointmentStatusLabels, type AppointmentEvent } from '@/features/appointments/model';
import { machineAppointmentDate, shiftAppointmentDate } from '@/features/appointments/query';
import type { AppointmentStatus } from '@/types/database';
import { changeAppointmentStatus } from './actions';
import { StatusReasonModal } from './status-reason-modal';

const AppointmentFormModal = dynamic(
  () => import('./appointment-form-modal').then((module) => module.AppointmentFormModal),
  {
    ssr: false,
    loading: () => <div className="modal-backdrop" role="status"><section className="procedure-modal"><p className="procedure-form">Carregando formulário…</p></section></div>,
  },
);

type Notice = { kind: 'success' | 'error'; text: string };
type ReasonTarget = { event: AppointmentEvent; status: 'cancelled' | 'no_show' };

const money = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });

export function AgendaManager({
  events,
  date,
  scope,
  timeZone,
  databaseReady,
  currentProfessional,
  professionals,
  clients,
  procedures,
  rooms,
}: DailyAgendaData) {
  const router = useRouter();
  const [formOpen, setFormOpen] = useState(false);
  const [reasonTarget, setReasonTarget] = useState<ReasonTarget | null>(null);
  const [notice, setNotice] = useState<Notice | null>(null);
  const [navigating, startNavigation] = useTransition();
  const [actionPending, startAction] = useTransition();

  const dayAppointments = events.filter((event) => event.status !== 'cancelled' && event.status !== 'no_show');
  const canCreate = databaseReady && clients.length > 0 && procedures.length > 0;

  function navigate(nextDate: string, nextScope = scope) {
    const params = new URLSearchParams({ date: nextDate, scope: nextScope });
    startNavigation(() => router.push(`/agenda?${params.toString()}`, { scroll: false }));
  }

  function runStatus(event: AppointmentEvent, status: AppointmentStatus) {
    if (!event.id) return;
    const id = event.id;
    setNotice(null);
    startAction(async () => {
      const result = await changeAppointmentStatus({ id, status, reason: '' });
      setNotice({ kind: result.ok ? 'success' : 'error', text: result.message });
    });
  }

  if (!databaseReady) {
    return <section className="agenda-setup-card"><span><ShieldCheck size={24} /></span><div><h2>Agenda aguardando atualização do banco</h2><p>A interface está pronta. Aplique a migration de agendamentos no Supabase para liberar os horários.</p></div></section>;
  }

  return <>
    {navigating && <p className="agenda-updating" role="status"><LoaderCircle className="spin" size={16} /> Atualizando agenda…</p>}
    {actionPending && <p className="agenda-updating" role="status"><LoaderCircle className="spin" size={16} /> Atualizando agendamento…</p>}
    <section className="agenda-controls" aria-busy={navigating}>
      <div className="agenda-date-navigation" role="group" aria-label="Navegar pelos dias">
        <button type="button" disabled={navigating} onClick={() => navigate(shiftAppointmentDate(date, -1))} aria-label="Dia anterior"><ChevronLeft size={18} /></button>
        <button type="button" disabled={navigating} className="agenda-today" onClick={() => navigate(machineAppointmentDate())}>Hoje</button>
        <button type="button" disabled={navigating} onClick={() => navigate(shiftAppointmentDate(date, 1))} aria-label="Próximo dia"><ChevronRight size={18} /></button>
      </div>
      <label className="agenda-control-field"><span>Data</span><span className="agenda-input-shell"><CalendarDays size={17} /><input type="date" value={date} disabled={navigating} onChange={(event) => navigate(event.target.value)} aria-label="Data da agenda" /></span></label>
      <label className="agenda-control-field agenda-scope-field"><span>Visualizar</span><select value={scope} disabled={navigating} onChange={(event) => navigate(date, event.target.value)} aria-label="Filtrar agenda por profissional"><option value="mine">Minha agenda</option><option value="all">Todas as agendas</option>{professionals.map((professional) => <option value={professional.id} key={professional.id}>Agenda de {professional.name}</option>)}</select></label>
      <Button type="button" onClick={() => { setNotice(null); setFormOpen(true); }} disabled={!canCreate || navigating}><Plus size={17} /> Novo agendamento</Button>
    </section>

    {!canCreate && <p className="alert" role="status">Cadastre pelo menos uma cliente ativa e um procedimento ativo antes de criar um horário.</p>}
    {notice && <p className={`alert ${notice.kind === 'error' ? 'error' : 'success'}`} role={notice.kind === 'error' ? 'alert' : 'status'}>{notice.text}</p>}

    <div className="agenda-summary">
      <div><strong>{dayAppointments.length}</strong><span>{dayAppointments.length === 1 ? 'atendimento no dia' : 'atendimentos no dia'}</span></div>
      <div className="agenda-legend" aria-label="Identificação das profissionais">{professionals.map((professional) => <span key={professional.id}><i style={{ backgroundColor: professional.color }} />{professional.name}</span>)}</div>
    </div>

    <section className="agenda-day" aria-label={`Agenda de ${formatDate(date)}`}>
      <header className="agenda-day-heading"><div><span className="overline">VISÃO DIÁRIA</span><h2>{formatDate(date)}</h2></div><span>{scopeLabel(scope, professionals, currentProfessional.name)}</span></header>
      {events.length === 0 ? <div className="agenda-empty"><span><CalendarDays size={28} /></span><h2>Nenhum horário neste dia</h2><p>{scope === 'mine' ? 'Sua agenda está livre nesta data.' : 'Não há compromissos para o filtro selecionado.'}</p>{canCreate && <Button type="button" onClick={() => setFormOpen(true)}><Plus size={17} /> Novo agendamento</Button>}</div> : <ol className={`agenda-timeline ${navigating ? 'is-loading' : ''}`}>{events.map((event) => <li className={`agenda-entry status-${event.status}`} key={event.visualKey}>
        <div className="agenda-time"><strong>{formatTime(event.startsAt, timeZone)}</strong><span>até {formatTime(event.endsAt, timeZone)}</span></div>
        <span className="agenda-marker" style={{ '--appointment-color': event.professionalColor } as CSSProperties} aria-hidden="true" />
        <article className={`agenda-card ${event.isOwn ? 'is-own' : 'is-private'}`} style={{ '--appointment-color': event.professionalColor } as CSSProperties}>
          <div className="agenda-card-heading"><div><span className="agenda-professional"><i style={{ backgroundColor: event.professionalColor }} />{event.professionalName}</span><h3>{event.isOwn ? event.clientName : 'Horário ocupado'}</h3></div><span className={`appointment-status status-${event.status}`}>{appointmentStatusLabels[event.status]}</span></div>
          {event.isOwn ? <><p className="agenda-procedure">{event.procedureName}<small>{event.procedureCategory}</small></p><div className="agenda-meta">{event.roomName && <span><MapPin size={15} /> {event.roomName}</span>}{event.expectedAmountCents !== null && <span><WalletCards size={15} /> {money.format(event.expectedAmountCents / 100)}</span>}<span><Clock3 size={15} /> {durationLabel(event.startsAt, event.endsAt)}</span></div>{event.administrativeNotes && <p className="agenda-notes">{event.administrativeNotes}</p>}<AppointmentActions event={event} pending={actionPending} onStatus={runStatus} onReason={(status) => setReasonTarget({ event, status })} /></> : <p className="agenda-private-note"><ShieldCheck size={15} /> Cliente, procedimento, valor e observações permanecem privados.</p>}
        </article>
      </li>)}</ol>}
    </section>

    {formOpen && <AppointmentFormModal date={date} professionalName={currentProfessional.name} clients={clients} procedures={procedures} rooms={rooms} onClose={() => setFormOpen(false)} onResult={(result) => {
      setNotice({ kind: result.kind, text: result.text });
      if (result.kind !== 'success') return;
      setFormOpen(false);
      const visibleScope = scope === 'all' || scope === 'mine' ? scope : 'mine';
      if (result.date !== date || visibleScope !== scope) navigate(result.date, visibleScope);
    }} />}
    {reasonTarget && reasonTarget.event.id && <StatusReasonModal appointmentId={reasonTarget.event.id} clientName={reasonTarget.event.clientName ?? 'Cliente'} status={reasonTarget.status} onClose={() => setReasonTarget(null)} onResult={(result) => { setNotice(result); if (result.kind === 'success') setReasonTarget(null); }} />}
  </>;
}

function AppointmentActions({ event, pending, onStatus, onReason }: { event: AppointmentEvent; pending: boolean; onStatus: (event: AppointmentEvent, status: AppointmentStatus) => void; onReason: (status: 'cancelled' | 'no_show') => void }) {
  if (!event.id || ['completed', 'cancelled', 'no_show'].includes(event.status)) return null;
  const started = Date.now() >= Date.parse(event.startsAt);
  const primary = event.status === 'scheduled'
    ? { status: 'confirmed' as const, label: 'Confirmar', icon: Check }
    : event.status === 'confirmed'
      ? { status: 'in_service' as const, label: 'Iniciar atendimento', icon: Play }
      : { status: 'completed' as const, label: 'Concluir', icon: Check };
  const PrimaryIcon = primary.icon;
  const primaryRequiresStart = primary.status === 'in_service' || primary.status === 'completed';
  return <div className="agenda-card-actions"><Button type="button" onClick={() => onStatus(event, primary.status)} disabled={pending || (primaryRequiresStart && !started)} title={primaryRequiresStart && !started ? 'Disponível a partir do horário inicial' : undefined}><PrimaryIcon size={16} /> {primary.label}</Button>{event.status !== 'in_service' && <Button type="button" variant="outline" onClick={() => onReason('no_show')} disabled={pending || !started} title={!started ? 'Disponível a partir do horário inicial' : undefined}><UserRound size={16} /> Não compareceu</Button>}<button type="button" className="agenda-cancel-action" onClick={() => onReason('cancelled')} disabled={pending}><CircleOff size={16} /> Cancelar</button></div>;
}

function formatDate(value: string) {
  const label = new Intl.DateTimeFormat('pt-BR', { weekday: 'long', day: '2-digit', month: 'long', year: 'numeric', timeZone: 'UTC' }).format(new Date(`${value}T12:00:00Z`));
  return label.charAt(0).toUpperCase() + label.slice(1);
}

function formatTime(value: string, timeZone: string) {
  return new Intl.DateTimeFormat('pt-BR', { hour: '2-digit', minute: '2-digit', hour12: false, timeZone }).format(new Date(value));
}

function durationLabel(start: string, end: string) {
  const minutes = Math.round((Date.parse(end) - Date.parse(start)) / 60000);
  if (minutes < 60) return `${minutes} min`;
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  return rest ? `${hours}h ${rest}min` : `${hours}h`;
}

function scopeLabel(scope: string, professionals: AgendaProfessionalOption[], ownName: string) {
  if (scope === 'all') return 'Todas as profissionais';
  if (scope === 'mine') return `Agenda de ${ownName}`;
  return `Agenda de ${professionals.find((item) => item.id === scope)?.name ?? ownName}`;
}

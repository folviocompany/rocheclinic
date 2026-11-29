import { z } from 'zod';
import type { AppointmentStatus } from '@/types/database';

const timestamp = z.string().refine((value) => (
  /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/.test(value)
  && Number.isFinite(Date.parse(value))
), 'Timestamp de agendamento inválido.');

const amount = z.union([
  z.number().int().nonnegative(),
  z.string().regex(/^\d+$/).transform(Number).pipe(z.number().int().nonnegative()),
]);

const rawAppointmentSchema = z.object({
  id: z.uuid().nullable(),
  startsAt: timestamp,
  endsAt: timestamp,
  status: z.enum(['scheduled', 'confirmed', 'in_service', 'completed', 'cancelled', 'no_show']),
  isOwn: z.boolean(),
  professionalId: z.uuid(),
  professionalName: z.string().trim().min(1).max(100),
  professionalColor: z.string().regex(/^#[0-9a-f]{6}$/i),
  roomId: z.uuid().nullable(),
  roomName: z.string().nullable(),
  clientId: z.uuid().nullable(),
  clientName: z.string().nullable(),
  procedureId: z.uuid().nullable(),
  procedureName: z.string().nullable(),
  procedureCategory: z.string().nullable(),
  expectedAmountCents: amount.nullable(),
  administrativeNotes: z.string().nullable(),
}).superRefine((value, context) => {
  if (Date.parse(value.endsAt) <= Date.parse(value.startsAt)) {
    context.addIssue({ code: 'custom', path: ['endsAt'], message: 'Intervalo de agendamento inválido.' });
  }
});

export type AppointmentEvent = {
  id: string | null;
  visualKey: string;
  startsAt: string;
  endsAt: string;
  status: AppointmentStatus;
  isOwn: boolean;
  professionalId: string;
  professionalName: string;
  professionalColor: string;
  roomId: string | null;
  roomName: string | null;
  clientId: string | null;
  clientName: string | null;
  procedureId: string | null;
  procedureName: string | null;
  procedureCategory: string | null;
  expectedAmountCents: number | null;
  administrativeNotes: string | null;
};

export const appointmentStatusLabels: Record<AppointmentStatus, string> = {
  scheduled: 'Agendado',
  confirmed: 'Confirmado',
  in_service: 'Em atendimento',
  completed: 'Concluído',
  cancelled: 'Cancelado',
  no_show: 'Não compareceu',
};

export function parseAppointmentEvents(payload: unknown, ownProfessionalId: string): AppointmentEvent[] {
  const rows = z.array(rawAppointmentSchema).parse(payload);
  return rows.map((row): AppointmentEvent => {
    const own = row.professionalId === ownProfessionalId;
    if (own && (!row.id || !row.clientId || !row.clientName || !row.procedureId || !row.procedureName)) {
      throw new Error('Agendamento próprio incompleto.');
    }
    return {
      id: own ? row.id : null,
      visualKey: own ? `appointment:${row.id}` : `busy:${row.professionalId}:${row.startsAt}:${row.endsAt}`,
      startsAt: row.startsAt,
      endsAt: row.endsAt,
      status: row.status,
      isOwn: own,
      professionalId: row.professionalId,
      professionalName: row.professionalName,
      professionalColor: row.professionalColor,
      roomId: own ? row.roomId : null,
      roomName: row.roomName,
      clientId: own ? row.clientId : null,
      clientName: own ? row.clientName : null,
      procedureId: own ? row.procedureId : null,
      procedureName: own ? row.procedureName : null,
      procedureCategory: own ? row.procedureCategory : null,
      expectedAmountCents: own ? row.expectedAmountCents : null,
      administrativeNotes: own ? row.administrativeNotes : null,
    };
  }).sort((left, right) => left.startsAt.localeCompare(right.startsAt) || left.professionalName.localeCompare(right.professionalName, 'pt-BR'));
}

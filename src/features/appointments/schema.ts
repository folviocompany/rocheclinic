import { z } from 'zod';
import { isAppointmentDate } from './query.ts';

const TIME_PATTERN = /^(?:[01]\d|2[0-3]):[0-5]\d$/;
const MONEY_PATTERN = /^\d{1,7}(?:[.,]\d{1,2})?$/;

function timeToMinutes(value: string) {
  const [hours, minutes] = value.split(':').map(Number);
  return hours * 60 + minutes;
}

export const appointmentFormSchema = z.object({
  clientId: z.uuid('Selecione uma cliente válida.'),
  procedureId: z.uuid('Selecione um procedimento válido.'),
  roomId: z.union([z.literal(''), z.uuid('Selecione uma sala válida.')]),
  date: z.string().refine(isAppointmentDate, 'Informe uma data válida.'),
  startTime: z.string().regex(TIME_PATTERN, 'Informe o horário inicial.'),
  endTime: z.string().regex(TIME_PATTERN, 'Informe o horário final.'),
  expectedAmount: z.string().trim().refine(
    (value) => value === '' || MONEY_PATTERN.test(value),
    'Informe um valor válido, como 150,00.',
  ),
  administrativeNotes: z.string().trim().max(500, 'As observações devem ter até 500 caracteres.'),
}).superRefine((values, context) => {
  if (!TIME_PATTERN.test(values.startTime) || !TIME_PATTERN.test(values.endTime)) return;
  const duration = timeToMinutes(values.endTime) - timeToMinutes(values.startTime);
  if (duration <= 0) {
    context.addIssue({ code: 'custom', path: ['endTime'], message: 'O horário final deve ser posterior ao inicial.' });
  } else if (duration < 5) {
    context.addIssue({ code: 'custom', path: ['endTime'], message: 'O agendamento deve durar pelo menos 5 minutos.' });
  }
});

export type AppointmentFormValues = z.infer<typeof appointmentFormSchema>;

export const appointmentStatusChangeSchema = z.object({
  id: z.uuid('Agendamento inválido.'),
  status: z.enum(['scheduled', 'confirmed', 'in_service', 'completed', 'cancelled', 'no_show']),
  reason: z.string().trim().max(300, 'A justificativa deve ter até 300 caracteres.'),
}).superRefine((values, context) => {
  const terminal = values.status === 'cancelled' || values.status === 'no_show';
  if (terminal && values.reason.length < 3) {
    context.addIssue({ code: 'custom', path: ['reason'], message: 'Informe uma justificativa com pelo menos 3 caracteres.' });
  } else if (values.reason.length > 0 && values.reason.length < 3) {
    context.addIssue({ code: 'custom', path: ['reason'], message: 'A justificativa deve ter pelo menos 3 caracteres.' });
  }
});

export type AppointmentStatusChangeValues = z.infer<typeof appointmentStatusChangeSchema>;

export function appointmentMoneyToCents(value: string) {
  const [whole, decimals = ''] = value.trim().replace(',', '.').split('.');
  return Number(whole) * 100 + Number(`${decimals}00`.slice(0, 2));
}

export function centsToAppointmentMoney(cents: number) {
  return `${Math.floor(cents / 100)},${String(cents % 100).padStart(2, '0')}`;
}

export function suggestAppointmentEnd(startTime: string, durationMinutes: number) {
  if (!TIME_PATTERN.test(startTime) || !Number.isInteger(durationMinutes) || durationMinutes < 5) return null;
  const end = timeToMinutes(startTime) + durationMinutes;
  if (end >= 24 * 60) return null;
  return `${String(Math.floor(end / 60)).padStart(2, '0')}:${String(end % 60).padStart(2, '0')}`;
}

'use server';

import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { requireMember } from '@/features/auth/data-access';
import {
  appointmentFormSchema,
  appointmentMoneyToCents,
  appointmentStatusChangeSchema,
  type AppointmentFormValues,
  type AppointmentStatusChangeValues,
} from '@/features/appointments/schema';

type AppointmentActionResult<T> = {
  ok: boolean;
  message: string;
  fieldErrors?: Partial<Record<keyof T, string>>;
};

function validationFailure<T>(error: z.ZodError): AppointmentActionResult<T> {
  const fieldErrors: Record<string, string> = {};
  for (const issue of error.issues) {
    const field = issue.path[0];
    if (typeof field === 'string' && !fieldErrors[field]) fieldErrors[field] = issue.message;
  }
  return {
    ok: false,
    message: 'Revise os campos destacados.',
    fieldErrors: fieldErrors as Partial<Record<keyof T, string>>,
  };
}

function databaseMessage(message: string, operation: 'create' | 'status') {
  if (message.includes('Conflito na agenda da profissional')) return 'Este horário conflita com outro compromisso da sua agenda.';
  if (message.includes('Conflito de utilização da sala')) return 'A sala selecionada já está ocupada neste horário.';
  if (message.includes('Cliente inválida ou inativa')) return 'Selecione uma cliente ativa.';
  if (message.includes('Procedimento inválido para esta profissional')) return 'Selecione um procedimento ativo do seu catálogo.';
  if (message.includes('Sala inválida ou inativa')) return 'A sala selecionada não está disponível.';
  if (message.includes('Transição de status não permitida')) return 'Esta mudança de status não é permitida.';
  if (message.includes('O atendimento ainda não começou')) return 'Esta ação ficará disponível a partir do horário inicial.';
  if (message.includes('Alteração não autorizada')) return 'Você não pode alterar este agendamento.';
  if (message.includes('Agendamento não encontrado')) return 'Este agendamento não está mais disponível.';
  if (message.includes('Informe uma justificativa')) return 'Informe uma justificativa para encerrar o horário.';
  if (message.includes('does not exist') || message.includes('schema cache')) return 'A atualização do banco da agenda ainda precisa ser aplicada.';
  return operation === 'create'
    ? 'Não foi possível criar o agendamento. Confira os dados e tente novamente.'
    : 'Não foi possível alterar o status do agendamento.';
}

export async function createAppointment(
  input: AppointmentFormValues,
): Promise<AppointmentActionResult<AppointmentFormValues>> {
  const parsed = appointmentFormSchema.safeParse(input);
  if (!parsed.success) return validationFailure(parsed.error);

  const { supabase } = await requireMember();
  const values = parsed.data;
  const { error } = await supabase.rpc('create_appointment', {
    p_client_id: values.clientId,
    p_procedure_id: values.procedureId,
    p_room_id: values.roomId || null,
    p_date: values.date,
    p_start_time: values.startTime,
    p_end_time: values.endTime,
    p_expected_amount_cents: values.expectedAmount === '' ? null : appointmentMoneyToCents(values.expectedAmount),
    p_administrative_notes: values.administrativeNotes || null,
  });
  if (error) return { ok: false, message: databaseMessage(error.message, 'create') };

  revalidatePath('/agenda');
  return { ok: true, message: 'Agendamento criado com segurança.' };
}

const statusMessages: Record<AppointmentStatusChangeValues['status'], string> = {
  scheduled: 'Agendamento voltou para agendado.',
  confirmed: 'Agendamento confirmado.',
  in_service: 'Atendimento iniciado.',
  completed: 'Atendimento concluído.',
  cancelled: 'Agendamento cancelado com o histórico preservado.',
  no_show: 'Ausência registrada com o histórico preservado.',
};

export async function changeAppointmentStatus(
  input: AppointmentStatusChangeValues,
): Promise<AppointmentActionResult<AppointmentStatusChangeValues>> {
  const parsed = appointmentStatusChangeSchema.safeParse(input);
  if (!parsed.success) return validationFailure(parsed.error);

  const { supabase } = await requireMember();
  const values = parsed.data;
  const { error } = await supabase.rpc('change_appointment_status', {
    p_id: values.id,
    p_status: values.status,
    p_reason: values.reason || null,
  });
  if (error) return { ok: false, message: databaseMessage(error.message, 'status') };

  revalidatePath('/agenda');
  return { ok: true, message: statusMessages[values.status] };
}

import 'server-only';

import { requireMember } from '@/features/auth/data-access';
import { parseAppointmentEvents, type AppointmentEvent } from './model';
import { appointmentDateInTimeZone, appointmentDayQuery } from './query';

type SearchValue = string | string[] | undefined;

export type AgendaProfessionalOption = {
  id: string;
  name: string;
  specialty: string;
  color: string;
};
export type AgendaClientOption = { id: string; name: string };
export type AgendaProcedureOption = {
  id: string;
  name: string;
  category: string;
  priceCents: number;
  durationMinutes: number;
};
export type AgendaRoomOption = { id: string; name: string };

export type DailyAgendaData = {
  events: AppointmentEvent[];
  date: string;
  end: string;
  today: string;
  scope: string;
  timeZone: string;
  databaseReady: boolean;
  currentProfessional: AgendaProfessionalOption;
  professionals: AgendaProfessionalOption[];
  clients: AgendaClientOption[];
  procedures: AgendaProcedureOption[];
  rooms: AgendaRoomOption[];
};

export async function getDailyAgendaData(input: {
  date?: SearchValue;
  scope?: SearchValue;
}): Promise<DailyAgendaData> {
  const { supabase, professional, profile } = await requireMember();
  const [settingsResult, professionalsResult, profilesResult, clientsResult, proceduresResult, roomsResult] = await Promise.all([
    supabase.from('business_settings').select('timezone').eq('id', 1).maybeSingle(),
    supabase.from('professionals').select('id,user_id,specialty,color'),
    supabase.from('profiles').select('id,display_name').eq('active', true),
    supabase.from('clients').select('id,full_name').eq('active', true).order('full_name'),
    supabase
      .from('procedures')
      .select('id,name,category,price_cents,duration_minutes')
      .eq('professional_id', professional.id)
      .eq('active', true)
      .order('name'),
    supabase.from('rooms').select('id,name').eq('active', true).order('name'),
  ]);

  if (
    settingsResult.error
    || professionalsResult.error
    || profilesResult.error
    || clientsResult.error
    || proceduresResult.error
    || roomsResult.error
  ) throw new Error('Não foi possível carregar os dados necessários para a agenda.');

  const timeZone = settingsResult.data?.timezone || 'America/Manaus';
  const today = appointmentDateInTimeZone(timeZone);
  const requested = appointmentDayQuery(input, today);
  const names = new Map((profilesResult.data ?? []).map((item) => [item.id, item.display_name]));
  const professionals = (professionalsResult.data ?? [])
    .filter((item) => names.has(item.user_id))
    .map((item) => ({
      id: item.id,
      name: names.get(item.user_id) ?? 'Profissional',
      specialty: item.specialty,
      color: item.color,
    }))
    .sort((left, right) => left.name.localeCompare(right.name, 'pt-BR'));
  const currentProfessional = professionals.find((item) => item.id === professional.id) ?? {
    id: professional.id,
    name: profile.display_name,
    specialty: professional.specialty,
    color: professional.color,
  };
  const scope = requested.scope === 'all'
    || requested.scope === 'mine'
    || professionals.some((item) => item.id === requested.scope)
    ? requested.scope
    : 'mine';

  const clients = (clientsResult.data ?? []).map((item) => ({ id: item.id, name: item.full_name }));
  const procedures = (proceduresResult.data ?? []).map((item) => ({
    id: item.id,
    name: item.name,
    category: item.category,
    priceCents: Number(item.price_cents),
    durationMinutes: item.duration_minutes,
  }));
  const rooms = (roomsResult.data ?? []).map((item) => ({ id: item.id, name: item.name }));
  const agendaResult = await supabase.rpc('get_appointments_window', {
    p_start: requested.date,
    p_end: requested.end,
    p_scope: scope,
  });

  const base = {
    date: requested.date,
    end: requested.end,
    today,
    scope,
    timeZone,
    currentProfessional,
    professionals,
    clients,
    procedures,
    rooms,
  };

  if (agendaResult.error) {
    if (['PGRST202', '42883', '42P01'].includes(agendaResult.error.code ?? '')) {
      return { ...base, events: [], databaseReady: false };
    }
    throw new Error('Não foi possível carregar os horários da agenda.');
  }

  try {
    return { ...base, events: parseAppointmentEvents(agendaResult.data, professional.id), databaseReady: true };
  } catch {
    throw new Error('O banco retornou um formato de agenda inesperado.');
  }
}

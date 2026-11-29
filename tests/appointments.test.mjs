import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  appointmentDayQuery,
  machineAppointmentDate,
  shiftAppointmentDate,
} from '../src/features/appointments/query.ts';
import {
  appointmentFormSchema,
  appointmentMoneyToCents,
  appointmentStatusChangeSchema,
  centsToAppointmentMoney,
  suggestAppointmentEnd,
} from '../src/features/appointments/schema.ts';
import { parseAppointmentEvents } from '../src/features/appointments/model.ts';

const professionalId = '20000000-0000-4000-8000-000000000001';
const clientId = '40000000-0000-4000-8000-000000000001';
const procedureId = '50000000-0000-4000-8000-000000000001';

test('consulta diária valida data civil, escopo e limite exclusivo', () => {
  assert.deepEqual(
    appointmentDayQuery({ date: '2028-02-29', scope: professionalId }, '2026-11-28'),
    { date: '2028-02-29', end: '2028-03-01', scope: professionalId },
  );
  assert.deepEqual(
    appointmentDayQuery({ date: '2026-02-30', scope: 'invasor' }, '2026-11-28'),
    { date: '2026-11-28', end: '2026-11-29', scope: 'mine' },
  );
  assert.deepEqual(
    appointmentDayQuery({ date: ['2027-01-01'], scope: ['all'] }, '2026-11-28'),
    { date: '2026-11-28', end: '2026-11-29', scope: 'mine' },
  );
});

test('navegação diária atravessa mês e ano sem depender do fuso', () => {
  assert.equal(shiftAppointmentDate('2028-02-29', 1), '2028-03-01');
  assert.equal(shiftAppointmentDate('2026-12-31', 1), '2027-01-01');
  assert.equal(shiftAppointmentDate('2027-01-01', -1), '2026-12-31');
  assert.equal(machineAppointmentDate(new Date(2026, 10, 28, 23, 55)), '2026-11-28');
});

const validAppointment = {
  clientId,
  procedureId,
  roomId: '',
  date: '2026-11-30',
  startTime: '09:00',
  endTime: '10:00',
  expectedAmount: '150,00',
  administrativeNotes: '',
};

test('formulário aceita horário e valor previstos editáveis', () => {
  assert.equal(appointmentFormSchema.safeParse(validAppointment).success, true);
  assert.equal(appointmentFormSchema.safeParse({ ...validAppointment, expectedAmount: '' }).success, true);
  assert.equal(appointmentFormSchema.safeParse({ ...validAppointment, expectedAmount: '0,00' }).success, true);
  assert.equal(appointmentMoneyToCents('150,00'), 15000);
  assert.equal(appointmentMoneyToCents('9999999,99'), 999999999);
  assert.equal(centsToAppointmentMoney(15000), '150,00');
});

test('formulário rejeita datas, intervalos, valores e observações inválidos', () => {
  for (const input of [
    { ...validAppointment, date: '2026-02-30' },
    { ...validAppointment, startTime: '10:00', endTime: '10:00' },
    { ...validAppointment, startTime: '10:00', endTime: '10:04' },
    { ...validAppointment, expectedAmount: '10000000,00' },
    { ...validAppointment, administrativeNotes: 'x'.repeat(501) },
    { ...validAppointment, clientId: 'cliente-invalida' },
  ]) assert.equal(appointmentFormSchema.safeParse(input).success, false);
});

test('sugestão de término respeita a duração e não atravessa a meia-noite', () => {
  assert.equal(suggestAppointmentEnd('09:15', 45), '10:00');
  assert.equal(suggestAppointmentEnd('23:30', 60), null);
  assert.equal(suggestAppointmentEnd('09:00', 1440), null);
});

test('mudança terminal exige justificativa auditável', () => {
  assert.equal(appointmentStatusChangeSchema.safeParse({ id: clientId, status: 'confirmed', reason: '' }).success, true);
  assert.equal(appointmentStatusChangeSchema.safeParse({ id: clientId, status: 'cancelled', reason: 'Cliente desmarcou' }).success, true);
  assert.equal(appointmentStatusChangeSchema.safeParse({ id: clientId, status: 'cancelled', reason: '' }).success, false);
  assert.equal(appointmentStatusChangeSchema.safeParse({ id: clientId, status: 'no_show', reason: 'x' }).success, false);
});

const ownPayload = {
  id: '60000000-0000-4000-8000-000000000001',
  startsAt: '2026-11-30T13:00:00+00:00',
  endsAt: '2026-11-30T14:00:00+00:00',
  status: 'scheduled',
  isOwn: true,
  professionalId,
  professionalName: 'Ester',
  professionalColor: '#B66F8B',
  roomId: null,
  roomName: null,
  clientId,
  clientName: 'Cliente Própria',
  procedureId,
  procedureName: 'Volume brasileiro',
  procedureCategory: 'Cílios',
  expectedAmountCents: '15000',
  administrativeNotes: 'Chegar cinco minutos antes',
};

test('parser ordena os horários e preserva detalhes somente do próprio evento', () => {
  const other = {
    ...ownPayload,
    id: '60000000-0000-4000-8000-000000000002',
    isOwn: true,
    professionalId: '20000000-0000-4000-8000-000000000002',
    professionalName: 'Izabela',
    startsAt: '2026-11-30T12:30:00+00:00',
    endsAt: '2026-11-30T13:30:00+00:00',
    clientName: 'Não pode vazar',
    expectedAmountCents: 99999,
  };
  const parsed = parseAppointmentEvents([ownPayload, other], professionalId);
  assert.equal(parsed[0].professionalName, 'Izabela');
  assert.equal(parsed[0].id, null);
  assert.equal(parsed[0].clientId, null);
  assert.equal(parsed[0].clientName, null);
  assert.equal(parsed[0].procedureName, null);
  assert.equal(parsed[0].expectedAmountCents, null);
  assert.match(parsed[0].visualKey, /^busy:/);
  assert.equal(parsed[1].id, ownPayload.id);
  assert.equal(parsed[1].clientName, 'Cliente Própria');
  assert.equal(parsed[1].expectedAmountCents, 15000);
  assert.equal(parsed[1].visualKey, `appointment:${ownPayload.id}`);
});

test('parser rejeita status e timestamps desconhecidos', () => {
  assert.throws(() => parseAppointmentEvents([{ ...ownPayload, status: 'invented' }], professionalId));
  assert.throws(() => parseAppointmentEvents([{ ...ownPayload, startsAt: 'amanhã' }], professionalId));
  assert.throws(() => parseAppointmentEvents([{
    ...ownPayload,
    id: null,
    isOwn: false,
    clientId: null,
    clientName: null,
    procedureId: null,
    procedureName: null,
  }], professionalId));
});

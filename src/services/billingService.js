import { resolveFeeCents } from '../domain/charges';
import { createChargeForAppointment } from './chargeService';
import { getPatientById } from './patientService';

// Gera a cobrança de um atendimento realizado. Devolve o valor em centavos, ou
// zero quando o paciente não tem valor definido ou é isento.
export const billCompletedAppointment = async (
  psychologistId,
  appointment,
  profile,
  knownPatient = null
) => {
  const patient =
    knownPatient || await getPatientById(appointment.patientId, psychologistId);
  const amountCents = resolveFeeCents(patient, profile);
  if (amountCents) {
    await createChargeForAppointment(psychologistId, appointment, amountCents);
  }
  return amountCents;
};

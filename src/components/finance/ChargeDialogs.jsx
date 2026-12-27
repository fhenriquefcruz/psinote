import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Copy } from 'lucide-react';
import { toast } from 'react-toastify';
import Dialog, { DialogForm, FormField, dialogStyles } from '../common/Dialog/Dialog';
import {
  PAYMENT_METHODS,
  receiptDocumentName,
  resolveFeeCents,
  validateChargeForm
} from '../../domain/charges';
import { centsToInput, formatCents } from '../../domain/money';
import { contactFor } from '../../domain/people';
import {
  cancelCharge,
  createCharge,
  registerPayment,
  registerReceipt,
  setReceiptNotApplicable,
  updateOpenCharge
} from '../../services/chargeService';
import { formatDatePtBr, todayKey } from '../../utils/date';
import styles from './Finance.module.css';

const useSubmit = (onDone) => {
  const [saving, setSaving] = useState(false);

  const run = async (operation, message) => {
    setSaving(true);
    try {
      await operation();
      toast.success(message);
      await onDone();
    } catch (error) {
      toast.error(error.code ? 'Não foi possível salvar.' : error.message);
    } finally {
      setSaving(false);
    }
  };

  return { saving, run };
};

export function ChargeFormDialog({ user, profile, patients, charge = null, onClose, onDone }) {
  const { saving, run } = useSubmit(onDone);
  const [errors, setErrors] = useState(/** @type {Record<string, string>} */ ({}));
  const [form, setForm] = useState(() => {
    const only = patients.length === 1 ? patients[0] : null;
    return {
      patientId: charge?.patientId || only?.id || '',
      amount: centsToInput(charge?.amountCents ?? (only ? resolveFeeCents(only, profile) : 0)),
      serviceDate: charge?.serviceDate || todayKey(),
      dueDate: charge?.dueDate || todayKey(),
      description: charge?.description || 'Atendimento'
    };
  });

  const change = (field, value) => setForm((current) => ({ ...current, [field]: value }));

  const choosePatient = (patientId) => {
    const patient = patients.find((item) => item.id === patientId);
    setForm((current) => ({
      ...current,
      patientId,
      amount: centsToInput(resolveFeeCents(patient, profile)) || current.amount
    }));
  };

  const submit = (event) => {
    event.preventDefault();
    const result = validateChargeForm(form);
    setErrors(result.errors);
    if (!result.valid) return;

    if (charge) {
      run(
        () => updateOpenCharge(charge.id, user.uid, {
          amountCents: result.amountCents,
          dueDate: form.dueDate,
          description: form.description
        }),
        'Cobrança atualizada.'
      );
      return;
    }

    const patient = patients.find((item) => item.id === form.patientId);
    run(
      () => createCharge(user.uid, {
        ...form,
        patientName: patient?.name,
        amountCents: result.amountCents
      }),
      'Cobrança criada.'
    );
  };

  return (
    <Dialog title={charge ? 'Editar cobrança' : 'Nova cobrança'} onClose={onClose}>
      <DialogForm
        onSubmit={submit}
        onClose={onClose}
        saving={saving}
        submitLabel={charge ? 'Salvar' : 'Criar cobrança'}
      >
        {charge ? (
          <p>{charge.patientName}, atendimento de {formatDatePtBr(charge.serviceDate)}</p>
        ) : (
          <FormField label="Paciente" error={errors.patientId}>
            {(field) => (
              <select
                {...field}
                className="select"
                value={form.patientId}
                onChange={(event) => choosePatient(event.target.value)}
              >
                <option value="">Selecione</option>
                {patients.map((patient) => (
                  <option key={patient.id} value={patient.id}>{patient.name}</option>
                ))}
              </select>
            )}
          </FormField>
        )}

        <div className={dialogStyles.two}>
          <FormField label="Valor (R$)" error={errors.amount}>
            {(field) => (
              <input
                {...field}
                className="input"
                inputMode="decimal"
                placeholder="150,00"
                value={form.amount}
                onChange={(event) => change('amount', event.target.value)}
              />
            )}
          </FormField>
          <FormField label="Vencimento" error={errors.dueDate}>
            {(field) => (
              <input
                {...field}
                type="date"
                className="input"
                value={form.dueDate}
                onChange={(event) => change('dueDate', event.target.value)}
              />
            )}
          </FormField>
        </div>

        {!charge && (
          <FormField label="Data do atendimento" error={errors.serviceDate}>
            {(field) => (
              <input
                {...field}
                type="date"
                className="input"
                value={form.serviceDate}
                onChange={(event) => change('serviceDate', event.target.value)}
              />
            )}
          </FormField>
        )}

        <FormField label="Descrição" help="Não escreva informações clínicas aqui.">
          {(field) => (
            <input
              {...field}
              className="input"
              maxLength={200}
              value={form.description}
              onChange={(event) => change('description', event.target.value)}
            />
          )}
        </FormField>
      </DialogForm>
    </Dialog>
  );
}

export function PaymentDialog({ user, charge, onClose, onDone }) {
  const { saving, run } = useSubmit(onDone);
  const [paidOn, setPaidOn] = useState(todayKey);
  const [paymentMethod, setPaymentMethod] = useState('pix');

  const submit = (event) => {
    event.preventDefault();
    run(
      () => registerPayment(charge.id, user.uid, { paidOn, paymentMethod }),
      'Pagamento registrado.'
    );
  };

  return (
    <Dialog title="Registrar pagamento" onClose={onClose}>
      <DialogForm onSubmit={submit} onClose={onClose} saving={saving} submitLabel="Confirmar pagamento">
        <p>
          {charge.patientName}: <strong>{formatCents(charge.amountCents)}</strong>
        </p>
        <div className={dialogStyles.two}>
          <FormField label="Pago em">
            {(field) => (
              <input
                {...field}
                type="date"
                className="input"
                max={todayKey()}
                value={paidOn}
                onChange={(event) => setPaidOn(event.target.value)}
              />
            )}
          </FormField>
          <FormField label="Forma de pagamento">
            {(field) => (
              <select
                {...field}
                className="select"
                value={paymentMethod}
                onChange={(event) => setPaymentMethod(event.target.value)}
              >
                {Object.entries(PAYMENT_METHODS).map(([value, label]) => (
                  <option key={value} value={value}>{label}</option>
                ))}
              </select>
            )}
          </FormField>
        </div>
      </DialogForm>
    </Dialog>
  );
}

export function CancelChargeDialog({ user, charge, onClose, onDone }) {
  const { saving, run } = useSubmit(onDone);
  const [reason, setReason] = useState('');

  const submit = (event) => {
    event.preventDefault();
    run(() => cancelCharge(charge.id, user.uid, reason), 'Cobrança cancelada.');
  };

  return (
    <Dialog title="Cancelar cobrança" onClose={onClose}>
      <DialogForm onSubmit={submit} onClose={onClose} saving={saving} submitLabel="Cancelar cobrança" danger>
        <p>{charge.patientName}: {formatCents(charge.amountCents)}. O registro continua no histórico.</p>
        <FormField label="Motivo">
          {(field) => (
            <input
              {...field}
              className="input"
              maxLength={300}
              value={reason}
              onChange={(event) => setReason(event.target.value)}
            />
          )}
        </FormField>
      </DialogForm>
    </Dialog>
  );
}

const copy = async (value) => {
  try {
    await navigator.clipboard.writeText(value);
    toast.success('Copiado.');
  } catch {
    toast.error('Não foi possível copiar.');
  }
};

export function ReceiptDialog({ user, profile, patient, charge, onClose, onDone }) {
  const { saving, run } = useSubmit(onDone);
  const [issuedOn, setIssuedOn] = useState(todayKey);
  const [number, setNumber] = useState('');
  const payer = contactFor(patient);
  const documentName = receiptDocumentName(profile?.taxRegime || 'pf');

  const details = [
    ['Pagador', payer.name || charge.patientName],
    ['CPF do pagador', payer.cpf],
    ['Pessoa atendida', charge.patientName],
    ['CPF da pessoa atendida', patient?.cpf],
    ['Valor', formatCents(charge.amountCents)],
    ['Data do pagamento', formatDatePtBr(charge.paidOn)]
  ];
  const missingCpf = !payer.cpf || !patient?.cpf;

  const submit = (event) => {
    event.preventDefault();
    run(
      () => registerReceipt(charge.id, user.uid, { issuedOn, number }),
      documentName + ' registrado.'
    );
  };

  return (
    <Dialog title={'Registrar ' + documentName} onClose={onClose}>
      <DialogForm onSubmit={submit} onClose={onClose} saving={saving} submitLabel="Marcar como emitido">
        <p>
          O PsiNote não emite o documento fiscal. Emita{' '}
          {documentName === 'Receita Saúde'
            ? 'no aplicativo da Receita Federal ou no Carnê-Leão Web'
            : 'no emissor de notas que você usa'}{' '}
          com os dados abaixo e registre aqui.
        </p>

        <dl className={styles.receiptData}>
          {details.map(([label, value]) => (
            <div key={label}>
              <dt>{label}</dt>
              <dd>
                <span>{value || 'Não informado'}</span>
                {value && (
                  <button
                    type="button"
                    className={styles.copyButton}
                    onClick={() => copy(value)}
                    aria-label={'Copiar ' + label}
                  >
                    <Copy size={15} aria-hidden="true" />
                  </button>
                )}
              </dd>
            </div>
          ))}
        </dl>

        {missingCpf && patient && (
          <p>
            Falta CPF no cadastro. <Link to={'/patients/edit/' + patient.id}>Completar cadastro</Link>
          </p>
        )}

        <div className={dialogStyles.two}>
          <FormField label="Emitido em">
            {(field) => (
              <input
                {...field}
                type="date"
                className="input"
                max={todayKey()}
                value={issuedOn}
                onChange={(event) => setIssuedOn(event.target.value)}
              />
            )}
          </FormField>
          <FormField label="Número (opcional)">
            {(field) => (
              <input
                {...field}
                className="input"
                maxLength={80}
                value={number}
                onChange={(event) => setNumber(event.target.value)}
              />
            )}
          </FormField>
        </div>

        <button
          type="button"
          className={'button button-ghost ' + styles.dismissReceipt}
          disabled={saving}
          onClick={() =>
            run(() => setReceiptNotApplicable(charge.id, user.uid), 'Recibo marcado como não aplicável.')
          }
        >
          Não se aplica a este pagamento
        </button>
      </DialogForm>
    </Dialog>
  );
}

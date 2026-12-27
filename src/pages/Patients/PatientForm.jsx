import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { toast } from 'react-toastify';
import { FormField } from '../../components/common/Dialog/Dialog';
import { formatCpf, isValidCpf } from '../../domain/cpf';
import { centsToInput, formatCents, parseMoneyToCents } from '../../domain/money';
import { isMinor } from '../../domain/people';
import { normalizeBrazilPhone } from '../../domain/whatsapp';
import { useAuth } from '../../hooks/useAuth';
import { createPatient, getPatientById, updatePatient } from '../../services/patientService';
import { todayKey } from '../../utils/date';
import styles from './PatientForm.module.css';

const TEXT_FIELDS = [
  'name',
  'whatsapp',
  'email',
  'cpf',
  'birthDate',
  'gender',
  'maritalStatus',
  'profession',
  'address',
  'emergencyContact',
  'observations'
];

const EMPTY_ANAMNESIS = {
  chiefComplaint: '',
  familyHistory: '',
  medicalHistory: '',
  medications: '',
  therapeuticGoals: '',
  initialObservations: ''
};

const EMPTY_GUARDIAN = { name: '', relationship: '', cpf: '', phone: '' };

/** @returns {Record<string, any>} */
const toForm = (/** @type {Record<string, any>} */ data = {}) => ({
  ...Object.fromEntries(TEXT_FIELDS.map((field) => [field, data[field] || ''])),
  fee: data.feeCents === 0 ? '0' : centsToInput(data.feeCents),
  guardian: { ...EMPTY_GUARDIAN, ...(data.guardian || {}) },
  anamnesis: { ...EMPTY_ANAMNESIS, ...(data.anamnesis || {}) }
});

const validate = (form, needsGuardian) => {
  /** @type {Record<string, string>} */
  const errors = {};

  if (!form.name.trim()) errors.name = 'Informe o nome.';
  if (!form.birthDate) errors.birthDate = 'Informe a data de nascimento.';
  else if (form.birthDate > todayKey()) errors.birthDate = 'A data está no futuro.';
  if (!needsGuardian && !normalizeBrazilPhone(form.whatsapp)) {
    errors.whatsapp = 'Informe um telefone com DDD.';
  }
  if (form.cpf && !isValidCpf(form.cpf)) errors.cpf = 'CPF inválido.';
  if (form.fee.trim() && parseMoneyToCents(form.fee) === null) {
    errors.fee = 'Use, por exemplo, 150,00.';
  }

  if (needsGuardian) {
    if (!form.guardian.name.trim()) errors.guardianName = 'Informe o responsável legal.';
    if (!normalizeBrazilPhone(form.guardian.phone)) {
      errors.guardianPhone = 'Informe um telefone com DDD.';
    }
    if (form.guardian.cpf && !isValidCpf(form.guardian.cpf)) {
      errors.guardianCpf = 'CPF inválido.';
    }
  }

  return errors;
};

export default function PatientForm() {
  const { id } = useParams();
  const { user, userProfile } = useAuth();
  const navigate = useNavigate();
  const [form, setForm] = useState(() => toForm());
  const [errors, setErrors] = useState(/** @type {Record<string, string>} */ ({}));
  const [guardianOpen, setGuardianOpen] = useState(false);
  const [loading, setLoading] = useState(Boolean(id));
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!id || !user) return;

    getPatientById(id, user.uid)
      .then((data) => {
        if (!data) {
          toast.error('Paciente não encontrado.');
          navigate('/patients', { replace: true });
          return;
        }
        setForm(toForm(data));
        setGuardianOpen(Boolean(data.guardian?.name));
        setLoading(false);
      })
      .catch(() => {
        toast.error('Não foi possível carregar o cadastro.');
        navigate('/patients', { replace: true });
      });
  }, [id, navigate, user]);

  const minor = isMinor(form.birthDate);
  const needsGuardian = minor || guardianOpen;

  const change = (field, value) => setForm((current) => ({ ...current, [field]: value }));
  const changeIn = (group, field, value) =>
    setForm((current) => ({ ...current, [group]: { ...current[group], [field]: value } }));

  const submit = async (event) => {
    event.preventDefault();
    const found = validate(form, needsGuardian);
    setErrors(found);
    if (Object.keys(found).length) {
      toast.error('Revise os campos destacados.');
      return;
    }

    const { fee, guardian, ...data } = form;
    const payload = {
      ...data,
      name: data.name.trim(),
      feeCents: fee.trim() ? parseMoneyToCents(fee) : null,
      guardian: needsGuardian
        ? Object.fromEntries(
            Object.entries(guardian).map(([key, value]) => [key, String(value).trim()])
          )
        : null
    };

    setSaving(true);
    try {
      if (id) {
        await updatePatient(id, user.uid, payload);
        toast.success('Cadastro atualizado.');
        navigate('/patients/' + id);
      } else {
        const created = await createPatient(user.uid, payload);
        toast.success('Paciente cadastrado.');
        navigate('/patients/' + created.id);
      }
    } catch {
      toast.error('Não foi possível salvar o cadastro.');
      setSaving(false);
    }
  };

  const input = (label, field, /** @type {Record<string, any>} */ { help = '', ...props } = {}) => (
    <FormField label={label} error={errors[field]} help={help}>
      {(attributes) => (
        <input
          {...attributes}
          {...props}
          className="input"
          value={form[field]}
          onChange={(event) => change(field, event.target.value)}
        />
      )}
    </FormField>
  );

  const guardianInput = (label, field, error, props = {}, format = (value) => value) => (
    <FormField label={label} error={error}>
      {(attributes) => (
        <input
          {...attributes}
          {...props}
          className="input"
          value={form.guardian[field]}
          onChange={(event) => changeIn('guardian', field, format(event.target.value))}
        />
      )}
    </FormField>
  );

  const anamnesisArea = (label, field, help = '') => (
    <FormField label={label} help={help}>
      {(attributes) => (
        <textarea
          {...attributes}
          className="textarea"
          rows={3}
          value={form.anamnesis[field]}
          onChange={(event) => changeIn('anamnesis', field, event.target.value)}
        />
      )}
    </FormField>
  );

  if (loading) return <div className="page-shell">Carregando cadastro...</div>;

  return (
    <main className={'page-shell ' + styles.page}>
      <header className="page-header">
        <h1 className="page-title">{id ? 'Editar paciente' : 'Novo paciente'}</h1>
      </header>

      <form className={styles.form} onSubmit={submit} noValidate>
        <section className={'surface ' + styles.section}>
          <h2 className="section-title">Dados essenciais</h2>
          {input('Nome completo', 'name', { autoComplete: 'off' })}
          <div className={styles.grid}>
            {input('Data de nascimento', 'birthDate', { type: 'date', max: todayKey() })}
            {input(needsGuardian ? 'WhatsApp do paciente (opcional)' : 'WhatsApp', 'whatsapp', {
              inputMode: 'tel',
              placeholder: '(00) 00000-0000'
            })}
            <FormField label="CPF" error={errors.cpf} help="Necessário para o recibo.">
              {(attributes) => (
                <input
                  {...attributes}
                  className="input"
                  inputMode="numeric"
                  placeholder="000.000.000-00"
                  value={form.cpf}
                  onChange={(event) => change('cpf', formatCpf(event.target.value))}
                />
              )}
            </FormField>
            {input('Valor da sessão (R$)', 'fee', {
              inputMode: 'decimal',
              placeholder: '150,00',
              help: userProfile?.defaultFeeCents
                ? 'Vazio usa o padrão, ' + formatCents(userProfile.defaultFeeCents) + '. Zero não gera cobrança.'
                : 'Zero ou vazio não gera cobrança.'
            })}
          </div>
        </section>

        <section className={'surface ' + styles.section}>
          <h2 className="section-title">Responsável legal</h2>
          {minor ? (
            <p className={styles.note}>
              Paciente menor de idade: mensagens, cobranças e termos vão para o responsável.
            </p>
          ) : (
            <label className={styles.check}>
              <input
                type="checkbox"
                checked={guardianOpen}
                onChange={(event) => setGuardianOpen(event.target.checked)}
              />
              <span>Este paciente tem responsável legal</span>
            </label>
          )}
          {needsGuardian && (
            <div className={styles.grid}>
              {guardianInput('Nome do responsável', 'name', errors.guardianName)}
              {guardianInput('Vínculo', 'relationship', '', { placeholder: 'Mãe, pai, tutor(a)' })}
              {guardianInput('WhatsApp do responsável', 'phone', errors.guardianPhone, {
                inputMode: 'tel',
                placeholder: '(00) 00000-0000'
              })}
              {guardianInput('CPF do responsável', 'cpf', errors.guardianCpf, {
                inputMode: 'numeric',
                placeholder: '000.000.000-00'
              }, formatCpf)}
            </div>
          )}
        </section>

        <section className={'surface ' + styles.section}>
          <h2 className="section-title">Outras informações</h2>
          <div className={styles.grid}>
            {input('E-mail', 'email', { type: 'email' })}
            <FormField label="Gênero">
              {(attributes) => (
                <select
                  {...attributes}
                  className="select"
                  value={form.gender}
                  onChange={(event) => change('gender', event.target.value)}
                >
                  <option value="">Selecione</option>
                  <option value="masculino">Masculino</option>
                  <option value="feminino">Feminino</option>
                  <option value="outro">Outro</option>
                </select>
              )}
            </FormField>
            {input('Estado civil', 'maritalStatus')}
            {input('Profissão', 'profession')}
            {input('Contato de emergência', 'emergencyContact')}
            {input('Endereço', 'address')}
          </div>
          <FormField label="Observações administrativas">
            {(attributes) => (
              <textarea
                {...attributes}
                className="textarea"
                rows={3}
                value={form.observations}
                onChange={(event) => change('observations', event.target.value)}
              />
            )}
          </FormField>
        </section>

        <section className={'surface ' + styles.section}>
          <h2 className="section-title">Anamnese</h2>
          {anamnesisArea('Demanda principal', 'chiefComplaint', 'O que trouxe a pessoa ao atendimento.')}
          {anamnesisArea('Contexto familiar', 'familyHistory')}
          {anamnesisArea('Histórico de saúde relatado', 'medicalHistory')}
          {anamnesisArea('Medicações relatadas', 'medications')}
          {anamnesisArea('Objetivos de acompanhamento', 'therapeuticGoals')}
          {anamnesisArea('Observações iniciais', 'initialObservations')}
        </section>

        <div className={styles.actions}>
          <Link className="button button-secondary" to={id ? '/patients/' + id : '/patients'}>
            Voltar
          </Link>
          <button type="submit" className="button button-primary" disabled={saving}>
            {saving ? 'Salvando...' : id ? 'Salvar alterações' : 'Cadastrar paciente'}
          </button>
        </div>
      </form>
    </main>
  );
}

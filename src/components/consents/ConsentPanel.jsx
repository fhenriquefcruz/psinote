import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Plus } from 'lucide-react';
import { toast } from 'react-toastify';
import Dialog, { DialogForm, FormField, dialogStyles } from '../common/Dialog/Dialog';
import {
  ACCEPTANCE_METHODS,
  CONSENT_STATUS,
  CONSENT_TEMPLATES,
  MAX_CONSENT_BODY,
  getConsentTemplate,
  pendingPlaceholders,
  requiredSigner,
  validateConsentBody
} from '../../domain/consents';
import { resolveFeeCents } from '../../domain/charges';
import {
  acceptConsent,
  closeConsent,
  createConsent,
  getConsentsByPatient
} from '../../services/consentService';
import { downloadConsentPdf } from '../../services/documentGeneratorService';
import { formatDatePtBr, todayKey } from '../../utils/date';
import styles from './ConsentPanel.module.css';

const errorText = (error) => (error.code ? 'Não foi possível salvar.' : error.message);

export default function ConsentPanel({ user, profile, patient }) {
  const [consents, setConsents] = useState([]);
  const [loading, setLoading] = useState(true);
  const [dialog, setDialog] = useState(/** @type {{ type: string, consent?: ConsentRecord } | null} */ (null));

  const load = useCallback(async () => {
    try {
      setConsents(await getConsentsByPatient(user.uid, patient.id));
    } catch {
      toast.error('Não foi possível carregar os termos.');
    } finally {
      setLoading(false);
    }
  }, [patient.id, user.uid]);

  useEffect(() => {
    load();
  }, [load]);

  const close = () => setDialog(null);
  const done = async () => {
    close();
    await load();
  };

  const print = async (consent) => {
    try {
      await downloadConsentPdf(consent, profile);
    } catch (error) {
      toast.error('Não foi possível gerar o PDF. ' + error.message);
    }
  };

  return (
    <section className="surface">
      <div className="surface-header">
        <div>
          <div className="section-kicker">Contrato e consentimento</div>
          <h2 className="section-title">Termos</h2>
        </div>
        {patient.status === 'active' && (
          <button
            type="button"
            className="button button-primary"
            onClick={() => setDialog({ type: 'create' })}
          >
            <Plus size={17} aria-hidden="true" />
            Novo termo
          </button>
        )}
      </div>

      {loading ? (
        <div className="empty-state">Carregando termos...</div>
      ) : consents.length === 0 ? (
        <div className="empty-state">Nenhum termo registrado para este paciente.</div>
      ) : (
        <ul className={styles.list}>
          {consents.map((consent) => {
            const status = CONSENT_STATUS[consent.status] || CONSENT_STATUS.pending;
            return (
              <li key={consent.id} className={styles.row}>
                <div className={styles.rowMain}>
                  <strong>{consent.title}</strong>
                  <span>
                    {['accepted', 'revoked'].includes(consent.status)
                      ? 'Aceito por ' + consent.acceptedByName
                        + (consent.acceptedByRole === 'guardian' ? ' (responsável legal)' : '')
                        + ' em ' + formatDatePtBr(consent.acceptedOn)
                      : 'Criado em ' + formatDatePtBr(consent.createdAt)}
                    {consent.closeReason && '. Motivo do encerramento: ' + consent.closeReason}
                  </span>
                </div>
                <span className={'badge ' + status.badge}>{status.label}</span>
                <div className={styles.rowActions}>
                  {consent.status === 'pending' && (
                    <button
                      type="button"
                      className="button button-secondary"
                      onClick={() => setDialog({ type: 'accept', consent })}
                    >
                      Registrar aceite
                    </button>
                  )}
                  <button type="button" className="button button-ghost" onClick={() => print(consent)}>
                    Baixar PDF
                  </button>
                  {['pending', 'accepted'].includes(consent.status) && (
                    <button
                      type="button"
                      className="button button-ghost"
                      onClick={() => setDialog({ type: 'close', consent })}
                    >
                      {consent.status === 'accepted' ? 'Revogar' : 'Cancelar'}
                    </button>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      )}

      {dialog?.type === 'create' && (
        <CreateDialog user={user} profile={profile} patient={patient} onClose={close} onDone={done} />
      )}
      {dialog?.type === 'accept' && (
        <AcceptDialog user={user} patient={patient} consent={dialog.consent} onClose={close} onDone={done} />
      )}
      {dialog?.type === 'close' && (
        <CloseDialog user={user} consent={dialog.consent} onClose={close} onDone={done} />
      )}
    </section>
  );
}

function CreateDialog({ user, profile, patient, onClose, onDone }) {
  const buildBody = (id) =>
    getConsentTemplate(id).build({
      patient,
      profile,
      feeCents: resolveFeeCents(patient, profile)
    });
  const [templateId, setTemplateId] = useState(CONSENT_TEMPLATES[0].id);
  const [body, setBody] = useState(() => buildBody(CONSENT_TEMPLATES[0].id));
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const missing = pendingPlaceholders(body);

  const submit = async (event) => {
    event.preventDefault();
    const problem = validateConsentBody(body);
    setError(problem || '');
    if (problem) return;

    setSaving(true);
    try {
      await createConsent(user.uid, { patient, templateId, body });
      toast.success('Termo criado.');
      await onDone();
    } catch (failure) {
      toast.error(errorText(failure));
      setSaving(false);
    }
  };

  return (
    <Dialog title="Novo termo" onClose={onClose} wide>
      <DialogForm onSubmit={submit} onClose={onClose} saving={saving} submitLabel="Criar termo">
        <p>
          O modelo é um ponto de partida. Revise e adapte antes de usar; depois de criado, o texto não muda mais.
        </p>
        <FormField label="Modelo">
          {(field) => (
            <select
              {...field}
              className="select"
              value={templateId}
              onChange={(event) => {
                setTemplateId(event.target.value);
                setBody(buildBody(event.target.value));
                setError('');
              }}
            >
              {CONSENT_TEMPLATES.map((template) => (
                <option key={template.id} value={template.id}>{template.title}</option>
              ))}
            </select>
          )}
        </FormField>
        <FormField
          label="Texto do termo"
          error={error}
          help={missing.length ? 'Falta preencher ' + missing.length + ' trecho(s) entre colchetes.' : ''}
        >
          {(field) => (
            <textarea
              {...field}
              className="textarea"
              rows={14}
              maxLength={MAX_CONSENT_BODY}
              value={body}
              onChange={(event) => setBody(event.target.value)}
            />
          )}
        </FormField>
      </DialogForm>
    </Dialog>
  );
}

function AcceptDialog({ user, patient, consent, onClose, onDone }) {
  const signer = requiredSigner(patient);
  const [method, setMethod] = useState('on_screen');
  const [name, setName] = useState('');
  const [acceptedOn, setAcceptedOn] = useState(todayKey);
  const [agreed, setAgreed] = useState(false);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  if (!signer) {
    return (
      <Dialog title="Registrar aceite" onClose={onClose}>
        <p>
          O paciente é menor de idade. Cadastre o responsável legal antes de registrar o aceite.
        </p>
        <Link className="button button-primary" to={'/patients/edit/' + patient.id}>
          Cadastrar responsável
        </Link>
      </Dialog>
    );
  }

  const onScreen = method === 'on_screen';

  const submit = async (event) => {
    event.preventDefault();
    if (!name.trim()) {
      setError('Informe o nome completo de quem aceitou.');
      return;
    }
    if (!agreed) {
      setError('Marque a confirmação para continuar.');
      return;
    }

    setSaving(true);
    try {
      await acceptConsent(consent.id, user.uid, {
        name,
        role: signer.role,
        method,
        acceptedOn: onScreen ? todayKey() : acceptedOn
      });
      toast.success('Aceite registrado.');
      await onDone();
    } catch (failure) {
      toast.error(errorText(failure));
      setSaving(false);
    }
  };

  return (
    <Dialog title={consent.title} onClose={onClose} wide>
      <DialogForm onSubmit={submit} onClose={onClose} saving={saving} submitLabel="Registrar aceite">
        <div className={styles.body} tabIndex={0} role="document" aria-label="Texto do termo">
          {consent.body}
        </div>
        <div className={dialogStyles.two}>
          <FormField label="Forma do aceite">
            {(field) => (
              <select
                {...field}
                className="select"
                value={method}
                onChange={(event) => setMethod(event.target.value)}
              >
                {Object.entries(ACCEPTANCE_METHODS).map(([value, label]) => (
                  <option key={value} value={value}>{label}</option>
                ))}
              </select>
            )}
          </FormField>
          {!onScreen && (
            <FormField label="Assinado em">
              {(field) => (
                <input
                  {...field}
                  type="date"
                  className="input"
                  max={todayKey()}
                  value={acceptedOn}
                  onChange={(event) => setAcceptedOn(event.target.value)}
                />
              )}
            </FormField>
          )}
        </div>
        <FormField
          label={signer.role === 'guardian' ? 'Nome completo do responsável legal' : 'Nome completo do paciente'}
          help={'No cadastro: ' + signer.name}
          error={error}
        >
          {(field) => (
            <input
              {...field}
              className="input"
              autoComplete="off"
              maxLength={160}
              value={name}
              onChange={(event) => setName(event.target.value)}
            />
          )}
        </FormField>
        <label className={styles.agree}>
          <input
            type="checkbox"
            checked={agreed}
            onChange={(event) => setAgreed(event.target.checked)}
          />
          <span>
            {onScreen
              ? 'Li o termo acima e concordo com ele.'
              : 'Confirmo que tenho o termo assinado, com este mesmo texto.'}
          </span>
        </label>
      </DialogForm>
    </Dialog>
  );
}

function CloseDialog({ user, consent, onClose, onDone }) {
  const [reason, setReason] = useState('');
  const [saving, setSaving] = useState(false);
  const accepted = consent.status === 'accepted';

  const submit = async (event) => {
    event.preventDefault();
    setSaving(true);
    try {
      await closeConsent(consent, user.uid, reason);
      toast.success(accepted ? 'Termo revogado.' : 'Termo cancelado.');
      await onDone();
    } catch (failure) {
      toast.error(errorText(failure));
      setSaving(false);
    }
  };

  return (
    <Dialog title={accepted ? 'Revogar termo' : 'Cancelar termo'} onClose={onClose}>
      <DialogForm
        onSubmit={submit}
        onClose={onClose}
        saving={saving}
        submitLabel={accepted ? 'Revogar termo' : 'Cancelar termo'}
        danger
      >
        <p>O texto e o histórico continuam guardados.</p>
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

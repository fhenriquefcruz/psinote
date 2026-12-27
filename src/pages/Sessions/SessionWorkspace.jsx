import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { ChevronLeft, CheckCircle, Clock, Save } from 'lucide-react';
import { toast } from 'react-toastify';
import { useAuth } from '../../hooks/useAuth';
import { getPatientById, getPatients } from '../../services/patientService';
import {
  autoSaveSession,
  createSession,
  finalizeSession,
  getSessionById,
  getSessionVersions,
  getSessionsByPatient,
  reopenSession,
  updateSession
} from '../../services/sessionService';
import {
  getAppointmentById,
  markAppointmentRecordCompleted,
  updateAppointmentStatus
} from '../../services/appointmentService';
import { billCompletedAppointment } from '../../services/billingService';
import { formatCents } from '../../domain/money';
import { parseDateValue, toDateInputValue, todayKey } from '../../utils/date';
import styles from './SessionWorkspace.module.css';

const EMPTY_FORM = {
  patientId: '',
  date: '',
  mainTheme: '',
  observations: '',
  evolution: '',
  interventions: '',
  referrals: '',
  agreements: '',
  nextSteps: '',
  tagsText: ''
};

const buildPayload = (form) => ({
  patientId: form.patientId,
  date: new Date(form.date + 'T12:00:00'),
  mainTheme: form.mainTheme.trim(),
  observations: form.observations.trim(),
  evolution: form.evolution.trim(),
  interventions: form.interventions.trim(),
  referrals: form.referrals.trim(),
  agreements: form.agreements.trim(),
  nextSteps: form.nextSteps.trim(),
  tags: form.tagsText.split(',').map((tag) => tag.trim()).filter(Boolean).slice(0, 20)
});

const normalizeSessionForForm = (session) => ({
  patientId: session.patientId || '',
  date: toDateInputValue(session.date),
  mainTheme: session.mainTheme || '',
  observations: session.observations || '',
  evolution: session.evolution || '',
  interventions: session.interventions || '',
  referrals: session.referrals || '',
  agreements: session.agreements || '',
  nextSteps: session.nextSteps || '',
  tagsText: Array.isArray(session.tags) ? session.tags.join(', ') : ''
});

const signature = (value) => JSON.stringify(value);

export default function SessionWorkspace() {
  const { id } = useParams();
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const { user, userProfile } = useAuth();
  const isNew = !id;
  const patientParam = searchParams.get('patientId') || '';
  const appointmentId = searchParams.get('appointmentId') || '';

  const [form, setForm] = useState(() => ({
    ...EMPTY_FORM,
    date: todayKey(),
    patientId: patientParam
  }));
  const [session, setSession] = useState(null);
  const [patient, setPatient] = useState(null);
  const [patients, setPatients] = useState([]);
  const [history, setHistory] = useState([]);
  const [versions, setVersions] = useState([]);
  const [loading, setLoading] = useState(!isNew);
  const [creating, setCreating] = useState(false);
  const [saveStatus, setSaveStatus] = useState('saved');

  const hydrated = useRef(false);
  const lastSaved = useRef('');
  const autoSaveTimer = useRef(0);

  useEffect(() => {
    if (!user) return;

    if (isNew) {
      getPatients(user.uid, 'active')
        .then((list) => {
          setPatients(list);
          setPatient(list.find((item) => item.id === patientParam) || null);
        })
        .catch(() => toast.error('Não foi possível carregar os pacientes.'));
      return;
    }

    const load = async () => {
      setLoading(true);
      try {
        const existing = await getSessionById(id, user.uid);
        if (!existing) {
          navigate('/sessions', { replace: true });
          return;
        }

        const nextForm = normalizeSessionForForm(existing);
        setSession(existing);
        setForm(nextForm);
        lastSaved.current = signature(nextForm);

        const [patientData, sessionHistory, versionHistory] = await Promise.all([
          getPatientById(existing.patientId, user.uid),
          getSessionsByPatient(existing.patientId, user.uid),
          getSessionVersions(existing.id, user.uid)
        ]);

        setPatient(patientData);
        setHistory(sessionHistory.filter((item) => item.id !== existing.id).slice(0, 4));
        setVersions(versionHistory);
        hydrated.current = true;
      } catch {
        toast.error('Não foi possível abrir a sessão.');
      } finally {
        setLoading(false);
      }
    };

    load();
  }, [id, isNew, navigate, patientParam, user]);

  useEffect(() => {
    if (isNew || !session?.id || session.status === 'finalized' || !hydrated.current) return;

    const currentSignature = signature(form);
    if (currentSignature === lastSaved.current) return;

    setSaveStatus('dirty');
    const snapshot = { ...form };

    // Um salvamento automático pendente não pode disputar com a finalização.
    const timer = window.setTimeout(async () => {
      setSaveStatus('saving');
      try {
        await autoSaveSession(session.id, user.uid, buildPayload(snapshot));
        lastSaved.current = signature(snapshot);
        setSaveStatus('saved');
      } catch {
        setSaveStatus('error');
      }
    }, 1200);
    autoSaveTimer.current = timer;

    return () => window.clearTimeout(timer);
  }, [form, isNew, session?.id, session?.status, user]);

  useEffect(() => {
    const beforeUnload = (event) => {
      if (!['dirty', 'saving', 'error'].includes(saveStatus)) return;
      event.preventDefault();
      event.returnValue = '';
    };
    window.addEventListener('beforeunload', beforeUnload);
    return () => window.removeEventListener('beforeunload', beforeUnload);
  }, [saveStatus]);

  const previousSession = useMemo(
    () => history.find((item) => item.status === 'finalized') || history[0],
    [history]
  );

  const change = (field, value) => {
    setForm((current) => ({ ...current, [field]: value }));
  };

  const createDraft = async () => {
    if (!form.patientId || !form.date) {
      toast.warning('Selecione um paciente e informe a data.');
      return;
    }

    setCreating(true);
    try {
      const selected = patient || patients.find((item) => item.id === form.patientId);
      const existing = await getSessionsByPatient(form.patientId, user.uid);
      const created = await createSession(user.uid, {
        patientId: form.patientId,
        patientName: selected?.name || 'Paciente',
        appointmentId: appointmentId || null,
        sessionNumber: existing.length + 1,
        ...buildPayload(form)
      });
      navigate('/sessions/' + created.id, { replace: true });
    } catch (error) {
      toast.error('Não foi possível iniciar o registro: ' + error.message);
    } finally {
      setCreating(false);
    }
  };

  const refreshVersions = async () => {
    if (!session?.id || !user) return;
    const versionHistory = await getSessionVersions(session.id, user.uid);
    setVersions(versionHistory);
  };

  const manualSave = async () => {
    window.clearTimeout(autoSaveTimer.current);
    setSaveStatus('saving');
    try {
      const updated = await updateSession(session.id, user.uid, buildPayload(form), true);
      setSession((current) => ({ ...current, version: updated.version, revision: updated.revision }));
      await refreshVersions();
      lastSaved.current = signature(form);
      setSaveStatus('saved');
      toast.success('Registro salvo e versionado.');
    } catch {
      setSaveStatus('error');
      toast.error('Não foi possível salvar.');
    }
  };

  const finish = async () => {
    if (!(form.mainTheme.trim() || form.observations.trim() || form.evolution.trim())) {
      toast.warning('Registre ao menos uma informação antes de finalizar.');
      return;
    }

    if (!window.confirm('Finalizar este registro? Novas edições exigirão reabertura explícita.')) return;
    window.clearTimeout(autoSaveTimer.current);

    setSaveStatus('saving');
    try {
      const updated = await finalizeSession(session.id, user.uid, buildPayload(form));
      setSession((current) => ({
        ...current,
        status: 'finalized',
        version: updated.version,
        revision: updated.revision
      }));
      await refreshVersions();
      lastSaved.current = signature(form);
      setSaveStatus('saved');
      toast.success('Registro finalizado.');
    } catch {
      setSaveStatus('error');
      toast.error('Não foi possível finalizar.');
      return;
    }

    if (session.appointmentId) await completeAppointment(session.appointmentId);
  };

  // Finalizar o registro conclui o atendimento que ainda estava aberto na agenda
  // e gera a cobrança. O registro já está salvo: falhas aqui só avisam.
  const completeAppointment = async (linkedId) => {
    try {
      const appointment = await getAppointmentById(linkedId, user.uid);
      if (!appointment || appointment.sessionId === session.id) return;

      const wasOpen = ['scheduled', 'confirmed'].includes(appointment.status);
      if (wasOpen) await updateAppointmentStatus(linkedId, user.uid, 'done');
      if (!appointment.sessionId) {
        await markAppointmentRecordCompleted(linkedId, user.uid, session.id);
      }
      if (!wasOpen) return;

      const amountCents = await billCompletedAppointment(
        user.uid,
        appointment,
        userProfile,
        patient
      );
      if (amountCents) toast.success('Cobrança de ' + formatCents(amountCents) + ' criada.');
    } catch {
      toast.warning('Registro finalizado, mas a agenda ou a cobrança não foi atualizada. Confira em Agenda e Financeiro.');
    }
  };

  const reopen = async () => {
    if (!window.confirm('Reabrir este registro para edição?')) return;
    try {
      const updated = await reopenSession(session.id, user.uid);
      setSession((current) => ({
        ...current,
        status: 'draft',
        version: updated.version,
        revision: updated.revision
      }));
      await refreshVersions();
      toast.info('Registro reaberto.');
    } catch {
      toast.error('Não foi possível reabrir.');
    }
  };

  if (loading) return <div className="page-shell">Carregando sessão...</div>;

  if (isNew) {
    return (
      <main className="page-shell">
        <header className="page-header">
          <div>
            <div className="section-kicker">Atendimento</div>
            <h1 className="page-title">Nova sessão</h1>
            <p className="page-subtitle">Crie um rascunho vinculado ao paciente e continue no workspace.</p>
          </div>
          <Link to="/sessions" className="button button-secondary">
            <ChevronLeft size={18} aria-hidden="true" />
            Voltar
          </Link>
        </header>

        <section className={'surface ' + styles.createCard}>
          <div className="field">
            <label className="field-label" htmlFor="session-patient">Paciente</label>
            <select
              id="session-patient"
              className="select"
              value={form.patientId}
              onChange={(event) => {
                change('patientId', event.target.value);
                setPatient(patients.find((item) => item.id === event.target.value) || null);
              }}
            >
              <option value="">Selecione</option>
              {patients.map((item) => (
                <option key={item.id} value={item.id}>{item.name}</option>
              ))}
            </select>
          </div>

          <div className="field">
            <label className="field-label" htmlFor="session-date">Data</label>
            <input
              id="session-date"
              className="input"
              type="date"
              value={form.date}
              onChange={(event) => change('date', event.target.value)}
            />
          </div>

          <button
            type="button"
            className="button button-primary"
            onClick={createDraft}
            disabled={creating}
          >
            {creating ? 'Criando rascunho...' : 'Iniciar registro'}
          </button>
        </section>
      </main>
    );
  }

  const finalized = session?.status === 'finalized';

  return (
    <main className="page-shell">
      <header className={styles.workspaceHeader}>
        <div className={styles.identity}>
          <Link to="/sessions" className={styles.backButton} aria-label="Voltar para sessões">
            <ChevronLeft size={19} aria-hidden="true" />
          </Link>
          <div>
            <div className="section-kicker">Sessão {session?.sessionNumber || ''}</div>
            <h1 className={styles.patientName}>{patient?.name || session?.patientName || 'Paciente'}</h1>
            <div className={styles.meta}>
              <span>{parseDateValue(form.date)?.toLocaleDateString('pt-BR') || form.date}</span>
              <span className={'badge ' + (finalized ? 'badge-success' : 'badge-warning')}>
                {finalized ? 'Finalizada' : 'Rascunho'}
              </span>
            </div>
          </div>
        </div>

        <div className={styles.actions}>
          <SaveState status={saveStatus} />
          {finalized ? (
            <button type="button" className="button button-secondary" onClick={reopen}>
              Reabrir
            </button>
          ) : (
            <>
              <button type="button" className="button button-secondary" onClick={manualSave}>
                <Save size={17} aria-hidden="true" />
                Salvar versão
              </button>
              <button type="button" className="button button-primary" onClick={finish}>
                <CheckCircle size={17} aria-hidden="true" />
                Finalizar
              </button>
            </>
          )}
        </div>
      </header>

      <div className={styles.grid}>
        <aside className={styles.context}>
          <section className="surface">
            <div className="surface-header">
              <div>
                <div className="section-kicker">Contexto</div>
                <h2 className="section-title">Objetivos atuais</h2>
              </div>
            </div>
            <div className="surface-body">
              <p className={styles.contextText}>
                {patient?.anamnesis?.therapeuticGoals || 'Nenhum objetivo registrado.'}
              </p>
              {patient?.id && (
                <Link className={styles.inlineLink} to={'/patients/' + patient.id}>
                  Abrir visão do paciente
                </Link>
              )}
            </div>
          </section>

          <section className="surface">
            <div className="surface-header">
              <div>
                <div className="section-kicker">Continuidade</div>
                <h2 className="section-title">Sessão anterior</h2>
              </div>
            </div>
            <div className="surface-body">
              {previousSession ? (
                <div className={styles.previous}>
                  <strong>{parseDateValue(previousSession.date)?.toLocaleDateString('pt-BR') || 'Anterior'}</strong>
                  <p>{previousSession.mainTheme || 'Sem tema registrado.'}</p>
                  {previousSession.agreements && (
                    <div className={styles.callout}>
                      <span>Acordos</span>
                      <p>{previousSession.agreements}</p>
                    </div>
                  )}
                  {previousSession.nextSteps && (
                    <div className={styles.callout}>
                      <span>Próximos passos</span>
                      <p>{previousSession.nextSteps}</p>
                    </div>
                  )}
                </div>
              ) : (
                <p className={styles.contextText}>Sem sessão anterior registrada.</p>
              )}
            </div>
          </section>

          <VersionHistory
            currentVersion={session?.version || 1}
            currentRevision={session?.revision || session?.version || 1}
            versions={versions}
          />
        </aside>

        <section className={'surface ' + styles.editor}>
          <div className={styles.editorIntro}>
            <div className="section-kicker">Registro profissional</div>
            <h2>Registro narrativo com estrutura leve</h2>
            <p>Use apenas os campos que ajudarem a continuidade do trabalho.</p>
          </div>

          <div className={styles.form}>
            <Field
              label="Tema principal"
              value={form.mainTheme}
              onChange={(value) => change('mainTheme', value)}
              disabled={finalized}
              rows={2}
              placeholder="Síntese breve do foco desta sessão"
            />
            <Field
              label="Observações"
              value={form.observations}
              onChange={(value) => change('observations', value)}
              disabled={finalized}
              rows={5}
            />
            <Field
              label="Evolução"
              value={form.evolution}
              onChange={(value) => change('evolution', value)}
              disabled={finalized}
              rows={5}
            />

            <div className={styles.twoColumns}>
              <Field
                label="Intervenções / recursos"
                value={form.interventions}
                onChange={(value) => change('interventions', value)}
                disabled={finalized}
                rows={4}
              />
              <Field
                label="Encaminhamentos"
                value={form.referrals}
                onChange={(value) => change('referrals', value)}
                disabled={finalized}
                rows={4}
              />
            </div>

            <div className={styles.twoColumns}>
              <Field
                label="Acordos"
                value={form.agreements}
                onChange={(value) => change('agreements', value)}
                disabled={finalized}
                rows={4}
              />
              <Field
                label="Próximos passos"
                value={form.nextSteps}
                onChange={(value) => change('nextSteps', value)}
                disabled={finalized}
                rows={4}
              />
            </div>

            <div className="field">
              <label className="field-label" htmlFor="session-tags">Tags de organização</label>
              <input
                id="session-tags"
                className="input"
                value={form.tagsText}
                onChange={(event) => change('tagsText', event.target.value)}
                disabled={finalized}
                placeholder="acompanhamento, retorno, família"
              />
            </div>
          </div>
        </section>
      </div>
    </main>
  );
}

function Field({ label, value, onChange, disabled, rows, placeholder = '' }) {
  const fieldId = useId();

  return (
    <div className="field">
      <label className="field-label" htmlFor={fieldId}>{label}</label>
      <textarea
        id={fieldId}
        className="textarea"
        value={value}
        onChange={(event) => onChange(event.target.value)}
        disabled={disabled}
        rows={rows}
        placeholder={placeholder}
      />
    </div>
  );
}

function SaveState({ status }) {
  const view = {
    saved: ['Salvo', styles.saved],
    dirty: ['Alterações pendentes', styles.pending],
    saving: ['Salvando...', styles.pending],
    error: ['Falha ao salvar', styles.error]
  }[status];

  return (
    <div className={view[1]} role="status" aria-live="polite">
      <Clock size={14} aria-hidden="true" />
      {view[0]}
    </div>
  );
}


const VERSION_REASON_LABEL = {
  'manual-save': 'Salvamento manual',
  finalize: 'Finalização',
  reopen: 'Reabertura',
  archive: 'Arquivamento',
  restore: 'Restauração',
  'legacy-embedded': 'Histórico legado'
};

function VersionHistory({ currentVersion, currentRevision, versions }) {
  return (
    <section className="surface">
      <div className="surface-header">
        <div>
          <div className="section-kicker">Integridade</div>
          <h2 className="section-title">Histórico de versões</h2>
        </div>
        <span className="badge badge-neutral">v{currentVersion}</span>
      </div>

      <div className={styles.versionBody}>
        <div className={styles.currentVersion}>
          <div>
            <strong>Versão atual</strong>
            <span>
              versão {currentVersion} • revisão {currentRevision}
            </span>
          </div>
          <span className="badge badge-success">Atual</span>
        </div>

        {versions.length === 0 ? (
          <p className={styles.versionEmpty}>
            Nenhuma versão anterior consolidada ainda.
          </p>
        ) : (
          <div className={styles.versionList}>
            {versions.slice(0, 8).map((item) => (
              <details key={item.id} className={styles.versionItem}>
                <summary>
                  <div>
                    <strong>Versão {item.version}</strong>
                    <span>
                      {VERSION_REASON_LABEL[item.reason] || 'Versão preservada'}
                      {item.createdAt
                        ? ' • ' + (parseDateValue(item.createdAt)?.toLocaleString('pt-BR') || '')
                        : ''}
                    </span>
                  </div>
                </summary>
                <div className={styles.versionSnapshot}>
                  <VersionField label="Tema principal" value={item.snapshot?.mainTheme} />
                  <VersionField label="Evolução" value={item.snapshot?.evolution} />
                  <VersionField label="Acordos" value={item.snapshot?.agreements} />
                  <VersionField label="Próximos passos" value={item.snapshot?.nextSteps} />
                </div>
              </details>
            ))}
          </div>
        )}
      </div>
    </section>
  );
}

function VersionField({ label, value }) {
  if (!value) return null;

  return (
    <div>
      <span>{label}</span>
      <p>{value}</p>
    </div>
  );
}

import { useEffect, useState } from 'react';
import { Download } from 'lucide-react';
import { toast } from 'react-toastify';
import { FormField } from '../../components/common/Dialog/Dialog';
import { safeDocumentFileName } from '../../domain/documents';
import { useAuth } from '../../hooks/useAuth';
import {
  downloadPatientSummary,
  downloadPracticeStatistics
} from '../../services/documentGeneratorService';
import { getPatients } from '../../services/patientService';
import { getSessionsByPatient } from '../../services/sessionService';
import { todayKey } from '../../utils/date.js';

export default function Reports() {
  const { user, userProfile } = useAuth();
  const [type, setType] = useState('patient');
  const [patients, setPatients] = useState([]);
  const [patientId, setPatientId] = useState('');
  const [working, setWorking] = useState(false);

  useEffect(() => {
    if (!user) return;
    getPatients(user.uid)
      .then(setPatients)
      .catch(() => toast.error('Não foi possível carregar os pacientes.'));
  }, [user]);

  const generateSummary = async () => {
    const patient = patients.find((item) => item.id === patientId);
    const sessions = await getSessionsByPatient(patientId, user.uid);
    await downloadPatientSummary(
      { patient, sessions, professional: userProfile },
      safeDocumentFileName('Resumo', patient.name, todayKey())
    );
  };

  const generateStatistics = async () => {
    const [active, archived, deleted] = await Promise.all(
      ['active', 'archived', 'deleted'].map((status) => getPatients(user.uid, status))
    );
    const sessions = await Promise.all(
      [...active, ...archived].map((patient) => getSessionsByPatient(patient.id, user.uid))
    );
    await downloadPracticeStatistics(
      {
        active: active.length,
        archived: archived.length,
        deleted: deleted.length,
        sessions: sessions.reduce((total, list) => total + list.length, 0),
        professional: userProfile
      },
      safeDocumentFileName('Relatorio-estatistico', 'geral', todayKey())
    );
  };

  const submit = async (event) => {
    event.preventDefault();
    if (type === 'patient' && !patientId) {
      toast.warning('Selecione um paciente.');
      return;
    }

    setWorking(true);
    try {
      await (type === 'patient' ? generateSummary() : generateStatistics());
      toast.success('PDF gerado.');
    } catch (error) {
      toast.error('Não foi possível gerar o PDF. ' + (error.code ? '' : error.message));
    } finally {
      setWorking(false);
    }
  };

  return (
    <main className="page-shell" style={{ maxWidth: 760 }}>
      <header className="page-header">
        <div>
          <div className="section-kicker">Gestão</div>
          <h1 className="page-title">Relatórios</h1>
          <p className="page-subtitle">Resumos para uso interno do profissional.</p>
        </div>
      </header>

      <form className="surface" style={{ padding: 'var(--space-5)' }} onSubmit={submit}>
        <div className="stack">
          <FormField label="Tipo de relatório">
            {(field) => (
              <select {...field} className="select" value={type} onChange={(event) => setType(event.target.value)}>
                <option value="patient">Resumo do paciente</option>
                <option value="statistics">Relatório estatístico</option>
              </select>
            )}
          </FormField>

          {type === 'patient' && (
            <FormField label="Paciente">
              {(field) => (
                <select
                  {...field}
                  className="select"
                  value={patientId}
                  onChange={(event) => setPatientId(event.target.value)}
                >
                  <option value="">Selecione</option>
                  {patients.map((patient) => (
                    <option key={patient.id} value={patient.id}>{patient.name}</option>
                  ))}
                </select>
              )}
            </FormField>
          )}

          <button type="submit" className="button button-primary" disabled={working}>
            <Download size={18} aria-hidden="true" />
            {working ? 'Gerando...' : 'Baixar PDF'}
          </button>
        </div>
      </form>

      <p style={{ color: 'var(--text-muted)', fontSize: '0.85rem', marginTop: 'var(--space-4)' }}>
        Estes resumos não são documentos psicológicos. Para entregar algo a terceiros, use Documentos.
      </p>
    </main>
  );
}

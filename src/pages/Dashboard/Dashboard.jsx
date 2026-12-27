import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ChevronRight,
  Calendar,
  CheckCircle,
  Clock,
  Edit,
  Plus,
  Users
} from 'lucide-react';
import { useAuth } from '../../hooks/useAuth';
import { getAppointments } from '../../services/appointmentService';
import { getPatients } from '../../services/patientService';
import { getSessions } from '../../services/sessionService';
import { getOpenCharges, getPendingReceipts } from '../../services/chargeService';
import { financeSummary, receiptDocumentName } from '../../domain/charges';
import { formatCents } from '../../domain/money';
import { addDays, dateKey } from '../../utils/calendar';
import { getRecentActivities } from '../../services/activityService';
import RecentActivities from '../../components/dashboard/RecentActivities';
import { parseDateValue, startOfLocalDay, endOfLocalDay, todayKey } from '../../utils/date';
import styles from './Dashboard.module.css';

const appointmentMoment = (appointment) => {
  const date = parseDateValue(appointment.date);
  if (!date) return null;

  const result = new Date(date);
  if (appointment.time && /^\d{2}:\d{2}$/.test(appointment.time)) {
    const [hours, minutes] = appointment.time.split(':').map(Number);
    result.setHours(hours, minutes, 0, 0);
  }

  return result;
};

const greeting = () => {
  const hour = new Date().getHours();
  if (hour < 12) return 'Bom dia';
  return hour < 18 ? 'Boa tarde' : 'Boa noite';
};

const statusLabel = {
  scheduled: 'Agendado',
  confirmed: 'Confirmado',
  done: 'Realizado',
  canceled: 'Cancelado',
  rescheduled: 'Remarcado',
  missed: 'Não compareceu'
};

export default function Dashboard() {
  const { user, userProfile } = useAuth();
  const [patients, setPatients] = useState([]);
  const [appointments, setAppointments] = useState([]);
  const [sessions, setSessions] = useState([]);
  const [activities, setActivities] = useState([]);
  const [loading, setLoading] = useState(true);
  const [finance, setFinance] = useState({ open: [], pendingReceipts: [] });

  useEffect(() => {
    if (!user) return;

    const load = async () => {
      setLoading(true);
      try {
        const [patientList, appointmentList, sessionList, activityList] = await Promise.all([
          getPatients(user.uid, 'active'),
          getAppointments(user.uid, dateKey(addDays(new Date(), -31)), todayKey()),
          getSessions(user.uid, 40),
          getRecentActivities(user.uid, 8)
        ]);

        setPatients(patientList);
        setAppointments(appointmentList);
        setSessions(sessionList);
        setActivities(activityList);
      } finally {
        setLoading(false);
      }

      // O financeiro complementa a visão do dia e não pode travá-la.
      try {
        const [open, pendingReceipts] = await Promise.all([
          getOpenCharges(user.uid),
          getPendingReceipts(user.uid)
        ]);
        setFinance({ open, pendingReceipts });
      } catch {
        setFinance({ open: [], pendingReceipts: [] });
      }
    };

    load();
  }, [user]);

  const money = financeSummary({ ...finance, paidInMonth: [] }, todayKey());

  const now = new Date();
  const todayStart = startOfLocalDay(now);
  const todayEnd = endOfLocalDay(now);

  const todayAppointments = useMemo(
    () =>
      appointments
        .filter((appointment) => {
          const date = parseDateValue(appointment.date);
          return date && date >= todayStart && date <= todayEnd;
        })
        .sort((a, b) => (appointmentMoment(a)?.getTime() || 0) - (appointmentMoment(b)?.getTime() || 0)),
    [appointments, todayEnd, todayStart]
  );

  const actionableToday = todayAppointments.filter(
    (appointment) => !['canceled', 'missed', 'rescheduled'].includes(appointment.status)
  );

  const currentAppointment = actionableToday.find((appointment) => {
    const start = appointmentMoment(appointment);
    if (!start) return false;
    const duration = Number(appointment.duration || 50);
    const end = new Date(start.getTime() + duration * 60 * 1000);
    return now >= start && now <= end;
  });

  const nextAppointment =
    currentAppointment ||
    actionableToday.find((appointment) => {
      const moment = appointmentMoment(appointment);
      return moment && moment >= now && ['scheduled', 'confirmed'].includes(appointment.status);
    });

  const thirtyDaysAgo = new Date(now);
  thirtyDaysAgo.setDate(thirtyDaysAgo.getDate() - 30);

  const pendingRecords = appointments
    .filter((appointment) => {
      const date = parseDateValue(appointment.date);
      return (
        appointment.status === 'done' &&
        !appointment.recordCompletedAt &&
        date &&
        date >= thirtyDaysAgo
      );
    })
    .sort((a, b) => (parseDateValue(b.date)?.getTime() || 0) - (parseDateValue(a.date)?.getTime() || 0));

  const draftSessions = sessions.filter((session) => session.status === 'draft');
  const recentFinalized = sessions.filter((session) => session.status === 'finalized').slice(0, 4);

  const patientNames = useMemo(
    () => Object.fromEntries(patients.map((patient) => [patient.id, patient.name])),
    [patients]
  );

  if (loading) {
    return <div className="page-shell">Preparando sua visão do dia...</div>;
  }

  return (
    <main className="page-shell">
      <header className="page-header">
        <div>
          <div className="section-kicker">Hoje</div>
          <h1 className="page-title">
            {userProfile?.name ? greeting() + ', ' + userProfile.name.split(' ')[0] : 'Visão do dia'}
          </h1>
          <p className="page-subtitle">
            Agenda, registros e próximos passos em um só lugar.
          </p>
        </div>

        <div className={styles.quickActions}>
          <Link className="button button-secondary" to="/patients/new">
            <Users size={17} aria-hidden="true" />
            Novo paciente
          </Link>
          <Link className="button button-primary" to="/sessions/new">
            <Plus size={17} aria-hidden="true" />
            Nova sessão
          </Link>
        </div>
      </header>

      <section className={styles.commandGrid}>
        <div className={'surface ' + styles.nextCard}>
          <div className={styles.cardKicker}>
            {currentAppointment ? 'Em atendimento agora' : 'Próximo atendimento'}
          </div>

          {nextAppointment ? (
            <>
              <div className={styles.nextIdentity}>
                <div>
                  <h2>{nextAppointment.patientName || patientNames[nextAppointment.patientId] || 'Paciente'}</h2>
                  <div className={styles.nextMeta}>
                    <Clock size={16} aria-hidden="true" />
                    <span>{nextAppointment.time || 'Horário não informado'}</span>
                    <span>•</span>
                    <span>{nextAppointment.duration || 50} min</span>
                    <span className="badge badge-info">
                      {statusLabel[nextAppointment.status] || nextAppointment.status}
                    </span>
                  </div>
                </div>
              </div>

              <div className={styles.nextActions}>
                <Link
                  className="button button-primary"
                  to={'/sessions/new?patientId=' + nextAppointment.patientId + '&appointmentId=' + nextAppointment.id}
                >
                  Abrir registro
                  <ChevronRight size={17} aria-hidden="true" />
                </Link>
                <Link
                  className="button button-secondary"
                  to={'/patients/' + nextAppointment.patientId}
                >
                  Ver paciente
                </Link>
              </div>
            </>
          ) : (
            <div className={styles.calmState}>
              <CheckCircle size={24} aria-hidden="true" />
              <div>
                <strong>Nenhum atendimento pendente para hoje.</strong>
                <p>Você pode revisar registros ou organizar a agenda.</p>
              </div>
            </div>
          )}
        </div>

        <div className={'surface ' + styles.todayCard}>
          <div className={styles.sectionHead}>
            <div>
              <div className="section-kicker">Agenda</div>
              <h2 className="section-title">Hoje</h2>
            </div>
            <Link to="/agenda">Abrir agenda</Link>
          </div>

          <div className={styles.todayList}>
            {todayAppointments.length === 0 ? (
              <div className={styles.smallEmpty}>Nenhum compromisso hoje.</div>
            ) : (
              todayAppointments.slice(0, 5).map((appointment) => (
                <div className={styles.appointmentRow} key={appointment.id}>
                  <div className={styles.time}>{appointment.time || '--:--'}</div>
                  <div className={styles.appointmentInfo}>
                    <strong>
                      {appointment.patientName || patientNames[appointment.patientId] || 'Paciente'}
                    </strong>
                    <span>{statusLabel[appointment.status] || appointment.status}</span>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      </section>

      <section className={styles.attentionGrid}>
        <div className="surface">
          <div className="surface-header">
            <div>
              <div className="section-kicker">Atenção</div>
              <h2 className="section-title">Registros pendentes</h2>
            </div>
            <span className={pendingRecords.length ? 'badge badge-warning' : 'badge badge-success'}>
              {pendingRecords.length}
            </span>
          </div>

          <div className={styles.actionList}>
            {pendingRecords.length === 0 ? (
              <div className={styles.smallEmpty}>Nenhuma consulta realizada aguardando registro.</div>
            ) : (
              pendingRecords.slice(0, 5).map((appointment) => (
                <div className={styles.actionRow} key={appointment.id}>
                  <div>
                    <strong>
                      {appointment.patientName || patientNames[appointment.patientId] || 'Paciente'}
                    </strong>
                    <span>
                      {parseDateValue(appointment.date)?.toLocaleDateString('pt-BR') || 'Data não informada'}
                    </span>
                  </div>
                  <Link
                    to={'/sessions/new?patientId=' + appointment.patientId + '&appointmentId=' + appointment.id}
                    className="button button-ghost"
                  >
                    Registrar
                    <ChevronRight size={16} aria-hidden="true" />
                  </Link>
                </div>
              ))
            )}
          </div>
        </div>

        <div className="surface">
          <div className="surface-header">
            <div>
              <div className="section-kicker">Continuidade</div>
              <h2 className="section-title">Rascunhos de sessão</h2>
            </div>
            <span className={draftSessions.length ? 'badge badge-warning' : 'badge badge-success'}>
              {draftSessions.length}
            </span>
          </div>

          <div className={styles.actionList}>
            {draftSessions.length === 0 ? (
              <div className={styles.smallEmpty}>Nenhum rascunho aberto.</div>
            ) : (
              draftSessions.slice(0, 5).map((session) => (
                <div className={styles.actionRow} key={session.id}>
                  <div>
                    <strong>{session.patientName || patientNames[session.patientId] || 'Paciente'}</strong>
                    <span>{session.mainTheme || 'Registro em andamento'}</span>
                  </div>
                  <Link to={'/sessions/' + session.id} className="button button-ghost">
                    Continuar
                    <ChevronRight size={16} aria-hidden="true" />
                  </Link>
                </div>
              ))
            )}
          </div>
        </div>
      </section>

      {(money.overdueCount > 0 || money.receiptsCount > 0) && (
        <section className={'surface ' + styles.moneyStrip} aria-label="Pendências financeiras">
          <div>
            {money.overdueCount > 0 && (
              <span>
                <strong>{formatCents(money.overdueCents)}</strong> em atraso
              </span>
            )}
            {money.receiptsCount > 0 && (
              <span>
                <strong>{money.receiptsCount}</strong> {receiptDocumentName(userProfile?.taxRegime || 'pf')}
                {' '}pendente{money.receiptsCount > 1 ? 's' : ''}
              </span>
            )}
          </div>
          <Link className="button button-ghost" to="/finance">
            Resolver no financeiro
            <ChevronRight size={16} aria-hidden="true" />
          </Link>
        </section>
      )}

      <section className={styles.lowerGrid}>
        <div className="surface">
          <div className="surface-header">
            <div>
              <div className="section-kicker">Histórico recente</div>
              <h2 className="section-title">Sessões finalizadas</h2>
            </div>
            <Link to="/sessions">Ver todas</Link>
          </div>

          <div className={styles.recentSessions}>
            {recentFinalized.length === 0 ? (
              <div className={styles.smallEmpty}>Nenhuma sessão finalizada recentemente.</div>
            ) : (
              recentFinalized.map((session) => (
                <Link key={session.id} to={'/sessions/' + session.id} className={styles.recentRow}>
                  <Edit size={17} aria-hidden="true" />
                  <div>
                    <strong>{session.patientName || patientNames[session.patientId] || 'Paciente'}</strong>
                    <span>{session.mainTheme || 'Registro finalizado'}</span>
                  </div>
                  <span className={styles.recentDate}>
                    {parseDateValue(session.date)?.toLocaleDateString('pt-BR') || ''}
                  </span>
                </Link>
              ))
            )}
          </div>
        </div>

        <RecentActivities activities={activities} />
      </section>

      <section className={styles.operationalSummary} aria-label="Resumo operacional">
        <div>
          <Calendar size={17} aria-hidden="true" />
          <strong>{todayAppointments.length}</strong>
          <span>na agenda hoje</span>
        </div>
        <div>
          <Users size={17} aria-hidden="true" />
          <strong>{patients.length}</strong>
          <span>pacientes ativos</span>
        </div>
        <div>
          <Edit size={17} aria-hidden="true" />
          <strong>{draftSessions.length}</strong>
          <span>rascunhos abertos</span>
        </div>
      </section>
    </main>
  );
}

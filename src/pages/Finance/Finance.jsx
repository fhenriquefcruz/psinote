import { useCallback, useEffect, useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight, Download, Plus } from 'lucide-react';
import { toast } from 'react-toastify';
import { useAuth } from '../../hooks/useAuth';
import ChargeList from '../../components/finance/ChargeList';
import { ChargeFormDialog } from '../../components/finance/ChargeDialogs';
import {
  chargesToCsv,
  financeSummary,
  monthRange,
  receiptDocumentName,
  resolveFeeCents,
  shiftMonth,
  unbilledAppointments
} from '../../domain/charges';
import { formatCents } from '../../domain/money';
import { getAppointments } from '../../services/appointmentService';
import {
  createChargeForAppointment,
  getCanceledCharges,
  getChargesByServiceDate,
  getOpenCharges,
  getPaidCharges,
  getPendingReceipts
} from '../../services/chargeService';
import { getPatients } from '../../services/patientService';
import { addDays, dateKey } from '../../utils/calendar';
import { formatDatePtBr, parseDateValue, todayKey } from '../../utils/date';
import styles from '../../components/finance/Finance.module.css';

const UNBILLED_WINDOW_DAYS = 90;

const EMPTY = {
  patients: [],
  open: [],
  paidInMonth: [],
  pendingReceipts: [],
  canceled: [],
  unbilled: []
};

const monthLabel = (monthKey) =>
  parseDateValue(monthKey + '-01')?.toLocaleDateString('pt-BR', {
    month: 'long',
    year: 'numeric'
  });

export default function Finance() {
  const { user, userProfile } = useAuth();
  const [month, setMonth] = useState(() => todayKey().slice(0, 7));
  const [tab, setTab] = useState('open');
  const [data, setData] = useState(EMPTY);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const [creating, setCreating] = useState(false);
  const [billingId, setBillingId] = useState('');

  const load = useCallback(async () => {
    if (!user) return;
    const range = monthRange(month);
    const today = todayKey();
    const since = dateKey(addDays(new Date(), -UNBILLED_WINDOW_DAYS));

    try {
      const [active, archived, open, paidInMonth, pendingReceipts, canceled, recent, appointments] =
        await Promise.all([
          getPatients(user.uid, 'active'),
          getPatients(user.uid, 'archived'),
          getOpenCharges(user.uid),
          getPaidCharges(user.uid, range.start, range.end),
          getPendingReceipts(user.uid),
          getCanceledCharges(user.uid),
          getChargesByServiceDate(user.uid, since, today),
          getAppointments(user.uid, since, today)
        ]);

      const patients = [...active, ...archived];
      const exempt = new Set(
        patients.filter((patient) => patient.feeCents === 0).map((patient) => patient.id)
      );

      setData({
        patients,
        open,
        paidInMonth,
        pendingReceipts,
        canceled,
        unbilled: unbilledAppointments(appointments, recent)
          .filter((appointment) => !exempt.has(appointment.patientId))
      });
      setFailed(false);
    } catch {
      setFailed(true);
      toast.error('Não foi possível carregar o financeiro.');
    } finally {
      setLoading(false);
    }
  }, [month, user]);

  useEffect(() => {
    load();
  }, [load]);

  const summary = useMemo(() => financeSummary(data, todayKey()), [data]);
  const documentName = receiptDocumentName(userProfile?.taxRegime || 'pf');

  const bill = async (appointment) => {
    const patient = data.patients.find((item) => item.id === appointment.patientId);
    const amountCents = resolveFeeCents(patient, userProfile);
    if (!amountCents) {
      toast.warning('Defina o valor da sessão no cadastro do paciente ou em Configurações.');
      return;
    }

    setBillingId(appointment.id);
    try {
      await createChargeForAppointment(user.uid, appointment, amountCents);
      toast.success('Cobrança de ' + formatCents(amountCents) + ' criada.');
      await load();
    } catch {
      toast.error('Não foi possível criar a cobrança.');
    } finally {
      setBillingId('');
    }
  };

  const exportCsv = () => {
    const blob = new Blob([chargesToCsv(data.paidInMonth, documentName)], {
      type: 'text/csv;charset=utf-8'
    });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'recebimentos-' + month + '.csv';
    link.click();
    URL.revokeObjectURL(url);
  };

  if (loading) return <div className="page-shell">Carregando financeiro...</div>;

  if (failed) {
    return (
      <main className="page-shell">
        <h1 className="page-title">Financeiro</h1>
        <div className="surface empty-state">
          <p>Os valores não foram carregados.</p>
          <button type="button" className="button button-secondary" onClick={load}>
            Tentar de novo
          </button>
        </div>
      </main>
    );
  }

  const tabs = [
    ['open', 'A receber', data.open.length],
    ['receipts', documentName + ' pendente', data.pendingReceipts.length],
    ['unbilled', 'Sem cobrança', data.unbilled.length],
    ['paid', 'Recebidos', data.paidInMonth.length],
    ['canceled', 'Canceladas', data.canceled.length]
  ];

  const listProps = {
    user,
    profile: userProfile,
    patients: data.patients,
    onChanged: load
  };

  return (
    <main className="page-shell">
      <header className="page-header">
        <div>
          <div className="section-kicker">Gestão</div>
          <h1 className="page-title">Financeiro</h1>
          <p className="page-subtitle">
            Do atendimento realizado ao recibo emitido, sem perder nenhum valor no caminho.
          </p>
        </div>
        <button type="button" className="button button-primary" onClick={() => setCreating(true)}>
          <Plus size={18} aria-hidden="true" />
          Nova cobrança
        </button>
      </header>

      <section className={styles.metrics} aria-label="Resumo financeiro">
        <Metric label={'Recebido em ' + monthLabel(month)} value={formatCents(summary.receivedCents)} />
        <Metric label="A receber" value={formatCents(summary.openCents)} />
        <Metric
          label={'Em atraso (' + summary.overdueCount + ')'}
          value={formatCents(summary.overdueCents)}
          alert={summary.overdueCount > 0}
        />
        <Metric label={documentName + ' pendente'} value={summary.receiptsCount} />
      </section>

      <section className="surface">
        <div className={styles.toolbar}>
          <div className={styles.tabs} role="group" aria-label="Situação das cobranças">
            {tabs.map(([value, label, count]) => (
              <button
                key={value}
                type="button"
                className={tab === value ? styles.tabActive : styles.tab}
                aria-pressed={tab === value}
                onClick={() => setTab(String(value))}
              >
                {label} ({count})
              </button>
            ))}
          </div>

          {tab === 'paid' && (
            <div className={styles.month}>
              <button
                type="button"
                className={styles.monthButton}
                onClick={() => setMonth(shiftMonth(month, -1))}
                aria-label="Mês anterior"
              >
                <ChevronLeft size={18} aria-hidden="true" />
              </button>
              <strong>{monthLabel(month)}</strong>
              <button
                type="button"
                className={styles.monthButton}
                onClick={() => setMonth(shiftMonth(month, 1))}
                aria-label="Próximo mês"
              >
                <ChevronRight size={18} aria-hidden="true" />
              </button>
              <button
                type="button"
                className="button button-secondary"
                onClick={exportCsv}
                disabled={!data.paidInMonth.length}
              >
                <Download size={16} aria-hidden="true" />
                Exportar CSV
              </button>
            </div>
          )}
        </div>

        {tab === 'open' && (
          <ChargeList {...listProps} charges={data.open} emptyText="Nenhum valor a receber." />
        )}
        {tab === 'receipts' && (
          <ChargeList
            {...listProps}
            charges={data.pendingReceipts}
            emptyText={'Nenhum pagamento aguardando ' + documentName + '.'}
          />
        )}
        {tab === 'paid' && (
          <ChargeList
            {...listProps}
            charges={data.paidInMonth}
            emptyText={'Nenhum recebimento em ' + monthLabel(month) + '.'}
          />
        )}
        {tab === 'canceled' && (
          <ChargeList {...listProps} charges={data.canceled} emptyText="Nenhuma cobrança cancelada." />
        )}
        {tab === 'unbilled' && (
          data.unbilled.length === 0 ? (
            <div className="empty-state">
              Todo atendimento realizado nos últimos {UNBILLED_WINDOW_DAYS} dias tem cobrança.
            </div>
          ) : (
            <ul className={styles.list}>
              {data.unbilled.map((appointment) => (
                <li key={appointment.id} className={styles.row}>
                  <div className={styles.rowMain}>
                    <strong>{appointment.patientName}</strong>
                    <span>Realizado em {formatDatePtBr(appointment.date)}, às {appointment.time}</span>
                  </div>
                  <div />
                  <div className={styles.rowActions}>
                    <button
                      type="button"
                      className="button button-secondary"
                      disabled={billingId === appointment.id}
                      onClick={() => bill(appointment)}
                    >
                      Gerar cobrança
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          )
        )}
      </section>

      {creating && (
        <ChargeFormDialog
          user={user}
          profile={userProfile}
          patients={data.patients}
          onClose={() => setCreating(false)}
          onDone={async () => {
            setCreating(false);
            await load();
          }}
        />
      )}
    </main>
  );
}

function Metric({ label, value, alert = false }) {
  return (
    <div className={'surface ' + styles.metric + (alert ? ' ' + styles.metricAlert : '')}>
      <span>{label}</span>
      <strong>{value}</strong>
    </div>
  );
}

import { useState } from 'react';
import { MessageCircle } from 'lucide-react';
import { toast } from 'react-toastify';
import {
  CHARGE_STATUS,
  PAYMENT_METHODS,
  chargeSituation,
  receiptDocumentName
} from '../../domain/charges';
import { formatCents } from '../../domain/money';
import { contactFor } from '../../domain/people';
import { paymentMessage, whatsAppUrl } from '../../domain/whatsapp';
import {
  reopenCharge,
  undoPayment,
  undoReceipt
} from '../../services/chargeService';
import { formatDatePtBr, todayKey } from '../../utils/date';
import {
  CancelChargeDialog,
  ChargeFormDialog,
  PaymentDialog,
  ReceiptDialog
} from './ChargeDialogs';
import styles from './Finance.module.css';

export default function ChargeList({
  user,
  profile,
  patients,
  charges,
  onChanged,
  emptyText,
  hidePatient = false
}) {
  const [dialog, setDialog] = useState(/** @type {{ type: string, charge: ChargeRecord } | null} */ (null));
  const today = todayKey();
  const documentName = receiptDocumentName(profile?.taxRegime || 'pf');
  const patientOf = (charge) => patients.find((item) => item.id === charge.patientId);

  const close = () => setDialog(null);
  const done = async () => {
    close();
    await onChanged();
  };

  const run = async (operation, message, question = '') => {
    if (question && !window.confirm(question)) return;
    try {
      await operation();
      toast.success(message);
      await onChanged();
    } catch (error) {
      toast.error(error.code ? 'Não foi possível salvar.' : error.message);
    }
  };

  if (!charges.length) {
    return <div className="empty-state">{emptyText}</div>;
  }

  const dialogProps = dialog && {
    user,
    profile,
    charge: dialog.charge,
    onClose: close,
    onDone: done
  };

  return (
    <>
      <ul className={styles.list}>
        {charges.map((charge) => {
          const situation = CHARGE_STATUS[chargeSituation(charge, today)] || CHARGE_STATUS.open;
          const patient = patientOf(charge);
          const messageUrl = charge.status === 'open' && patient
            ? whatsAppUrl(
                contactFor(patient).phone,
                paymentMessage({
                  charge,
                  patient,
                  professionalName: profile?.name,
                  pixKey: profile?.pixKey
                })
              )
            : null;

          return (
            <li key={charge.id} className={styles.row}>
              <div className={styles.rowMain}>
                <strong>{hidePatient ? charge.description : charge.patientName}</strong>
                <span>
                  Atendimento em {formatDatePtBr(charge.serviceDate)}
                  {charge.status === 'open' && charge.dueDate !== charge.serviceDate
                    && ', vence em ' + formatDatePtBr(charge.dueDate)}
                  {charge.status === 'paid'
                    && ', pago em ' + formatDatePtBr(charge.paidOn)
                      + ' (' + (PAYMENT_METHODS[charge.paymentMethod] || 'Outro') + ')'}
                  {charge.status === 'canceled' && ', motivo: ' + charge.cancelReason}
                </span>
              </div>

              <div className={styles.rowValue}>
                <strong>{formatCents(charge.amountCents)}</strong>
                <span className={'badge ' + situation.badge}>{situation.label}</span>
                {charge.status === 'paid' && charge.receiptStatus === 'pending' && (
                  <span className="badge badge-warning">{documentName} pendente</span>
                )}
                {charge.status === 'paid' && charge.receiptStatus === 'issued' && (
                  <span className="badge badge-info">
                    {documentName}{charge.receiptNumber ? ' nº ' + charge.receiptNumber : ' emitido'}
                  </span>
                )}
              </div>

              <div className={styles.rowActions}>
                {charge.status === 'open' && (
                  <>
                    <button
                      type="button"
                      className="button button-secondary"
                      onClick={() => setDialog({ type: 'payment', charge })}
                    >
                      Registrar pagamento
                    </button>
                    {messageUrl && (
                      <a
                        className="button button-ghost"
                        href={messageUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                      >
                        <MessageCircle size={15} aria-hidden="true" />
                        Cobrar
                      </a>
                    )}
                    <button
                      type="button"
                      className="button button-ghost"
                      onClick={() => setDialog({ type: 'edit', charge })}
                    >
                      Editar
                    </button>
                    <button
                      type="button"
                      className="button button-ghost"
                      onClick={() => setDialog({ type: 'cancel', charge })}
                    >
                      Cancelar
                    </button>
                  </>
                )}

                {charge.status === 'paid' && charge.receiptStatus === 'pending' && (
                  <button
                    type="button"
                    className="button button-secondary"
                    onClick={() => setDialog({ type: 'receipt', charge })}
                  >
                    Registrar {documentName}
                  </button>
                )}

                {charge.status === 'paid' && charge.receiptStatus !== 'issued' && (
                  <button
                    type="button"
                    className="button button-ghost"
                    onClick={() =>
                      run(
                        () => undoPayment(charge.id, user.uid),
                        'Pagamento desfeito.',
                        'Desfazer este pagamento? A cobrança volta para "A receber".'
                      )
                    }
                  >
                    Desfazer pagamento
                  </button>
                )}

                {charge.status === 'paid' && charge.receiptStatus !== 'pending' && (
                  <button
                    type="button"
                    className="button button-ghost"
                    onClick={() =>
                      run(
                        () => undoReceipt(charge.id, user.uid),
                        'Registro do recibo desfeito.',
                        charge.receiptStatus === 'issued'
                          ? 'Desfazer só muda o PsiNote. Se o documento já foi emitido, cancele também no sistema fiscal. Continuar?'
                          : ''
                      )
                    }
                  >
                    Desfazer recibo
                  </button>
                )}

                {charge.status === 'canceled' && (
                  <button
                    type="button"
                    className="button button-ghost"
                    onClick={() => run(() => reopenCharge(charge.id, user.uid), 'Cobrança reaberta.')}
                  >
                    Reabrir
                  </button>
                )}
              </div>
            </li>
          );
        })}
      </ul>

      {dialog?.type === 'payment' && <PaymentDialog {...dialogProps} />}
      {dialog?.type === 'cancel' && <CancelChargeDialog {...dialogProps} />}
      {dialog?.type === 'edit' && <ChargeFormDialog {...dialogProps} patients={patients} />}
      {dialog?.type === 'receipt' && (
        <ReceiptDialog {...dialogProps} patient={patientOf(dialog.charge)} />
      )}
    </>
  );
}

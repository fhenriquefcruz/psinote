import { useEffect, useId } from 'react';
import { X } from 'lucide-react';
import styles from './Dialog.module.css';

export default function Dialog({ title, children, onClose, wide = false }) {
  const titleId = useId();

  useEffect(() => {
    const onKeyDown = (event) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  return (
    <div className={styles.backdrop} role="presentation">
      <section
        className={wide ? styles.dialog + ' ' + styles.wide : styles.dialog}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
      >
        <header className={styles.header}>
          <h2 id={titleId}>{title}</h2>
          <button type="button" className={styles.close} onClick={onClose} aria-label="Fechar">
            <X size={19} aria-hidden="true" />
          </button>
        </header>
        {children}
      </section>
    </div>
  );
}

export function DialogForm({ onSubmit, onClose, submitLabel, saving, danger = false, children }) {
  return (
    <form className={styles.form} onSubmit={onSubmit} noValidate>
      {children}
      <div className={styles.actions}>
        <button type="button" className="button button-secondary" onClick={onClose}>
          Voltar
        </button>
        <button
          type="submit"
          className={'button ' + (danger ? 'button-danger' : 'button-primary')}
          disabled={saving}
        >
          {saving ? 'Salvando...' : submitLabel}
        </button>
      </div>
    </form>
  );
}

export function FormField({ label, error = '', help = '', children }) {
  const id = useId();

  return (
    <div className="field">
      <label className="field-label" htmlFor={id}>{label}</label>
      {children({ id, 'aria-invalid': Boolean(error), 'aria-describedby': id + '-note' })}
      <span id={id + '-note'} className={error ? styles.error : styles.help}>
        {error || help}
      </span>
    </div>
  );
}

export const dialogStyles = styles;

import { Clock, User, Calendar, Edit, Trash2, Archive, Upload } from 'lucide-react';

const parseActivityDate = (value) => {
  if (!value) return null;
  if (typeof value?.toDate === 'function') return value.toDate();
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
};

// Mapeia ações em português e para os ícones
const actionMap = {
  'Paciente criado': { icon: User, color: '#4F46E5' },
  'Paciente editado': { icon: Edit, color: '#F59E0B' },
  'Paciente arquivado': { icon: Archive, color: '#6B7280' },
  'Paciente restaurado': { icon: Archive, color: '#10B981' },
  'Paciente excluído (lixeira)': { icon: Trash2, color: '#EF4444' },
  'Paciente excluído': { icon: Trash2, color: '#EF4444' },
  'Sessão criada': { icon: Calendar, color: '#4F46E5' },
  'Sessão editada': { icon: Edit, color: '#F59E0B' },
  'Sessão arquivada': { icon: Archive, color: '#6B7280' },
  'Documento enviado': { icon: Upload, color: '#8B5CF6' },
  'Documento removido': { icon: Trash2, color: '#EF4444' },
  'Consulta agendada': { icon: Calendar, color: '#10B981' },
  'Consulta realizada': { icon: Calendar, color: '#10B981' },
  'Consulta cancelada': { icon: Calendar, color: '#EF4444' },
  'Consulta reagendada': { icon: Calendar, color: '#F59E0B' },
  'Consulta confirmada': { icon: Calendar, color: '#4F46E5' },
  'Consulta faltou': { icon: Calendar, color: '#6B7280' },
};

// Mapeia ações em inglês para português (caso venham do backend)
const translateAction = (action) => {
  const translations = {
    'Patient created': 'Paciente criado',
    'Patient edited': 'Paciente editado',
    'Patient archived': 'Paciente arquivado',
    'Patient restored': 'Paciente restaurado',
    'Patient deleted': 'Paciente excluído',
    'Session created': 'Sessão criada',
    'Session edited': 'Sessão editada',
    'Session archived': 'Sessão arquivada',
    'Document uploaded': 'Documento enviado',
    'Document removed': 'Documento removido',
    'Appointment scheduled': 'Consulta agendada',
    'Appointment done': 'Consulta realizada',
    'Appointment canceled': 'Consulta cancelada',
    'Appointment rescheduled': 'Consulta reagendada',
    'Appointment confirmed': 'Consulta confirmada',
    'Appointment missed': 'Consulta faltou',
    'patient.created': 'Paciente criado',
    'patient.updated': 'Paciente editado',
    'patient.archived': 'Paciente arquivado',
    'patient.restored': 'Paciente restaurado',
    'patient.moved_to_trash': 'Paciente movido para a lixeira',
    'patient.duplicated': 'Paciente duplicado',
    'session.created': 'Sessão criada',
    'session.updated': 'Sessão editada',
    'session.archived': 'Sessão arquivada',
    'session.restored': 'Sessão restaurada',
    'session.duplicated': 'Sessão duplicada',
    'session.finalized': 'Sessão finalizada',
    'session.reopened': 'Sessão reaberta',
    'document.created': 'Documento enviado',
    'document.deleted': 'Documento removido',
    'appointment.created': 'Consulta agendada',
    'appointment.series_created': 'Série de atendimentos criada',
    'appointment.updated': 'Consulta atualizada',
    'appointment.status_changed': 'Status da consulta alterado',
    'appointment.rescheduled': 'Consulta reagendada',
    'appointment.deleted': 'Consulta removida',
    'appointment.record_completed': 'Registro da consulta concluído',
    'charge.created': 'Cobrança criada',
    'charge.updated': 'Cobrança alterada',
    'charge.paid': 'Pagamento registrado',
    'charge.payment_undone': 'Pagamento desfeito',
    'charge.canceled': 'Cobrança cancelada',
    'charge.reopened': 'Cobrança reaberta',
    'charge.receipt_registered': 'Recibo registrado',
    'charge.receipt_dismissed': 'Recibo dispensado',
    'charge.receipt_undone': 'Registro de recibo desfeito',
    'consent.created': 'Termo criado',
    'consent.accepted': 'Termo aceito',
    'consent.canceled': 'Termo cancelado',
    'consent.revoked': 'Termo revogado'
  };
  return translations[action] || action;
};

export default function RecentActivities({ activities }) {
  if (!activities || activities.length === 0) {
    return (
      <div
        style={{
          background: 'var(--bg-primary)',
          padding: '1.5rem',
          borderRadius: 'var(--radius)',
          border: '1px solid var(--border-color)',
          textAlign: 'center',
          color: 'var(--text-muted)'
        }}
      >
        <Clock size={20} style={{ marginBottom: '0.5rem', opacity: 0.5 }} />
        <p>Nenhuma atividade recente</p>
      </div>
    );
  }

  const sorted = [...activities].sort((a, b) => {
    const dateA = parseActivityDate(a.timestamp);
    const dateB = parseActivityDate(b.timestamp);
    return (dateB?.getTime() || 0) - (dateA?.getTime() || 0);
  });

  return (
    <div
      style={{
        background: 'var(--bg-primary)',
        padding: '1.5rem',
        borderRadius: 'var(--radius)',
        border: '1px solid var(--border-color)'
      }}
    >
      <h3
        style={{
          margin: '0 0 1rem 0',
          fontSize: '0.875rem',
          fontWeight: 600,
          color: 'var(--text-secondary)'
        }}
      >
        🕐 Atividades Recentes
      </h3>
      <ul style={{ listStyle: 'none', padding: 0, margin: 0 }}>
        {sorted.map((a, index) => {
          // Traduz a ação para português
          const actionPt = translateAction(a.action);
          const meta = actionMap[actionPt] || { icon: Clock, color: '#94A3B8' };
          const IconComponent = meta.icon;
          // Extrai nome do paciente dos detalhes
          let detailText = '';
          if (a.details?.name) {
            detailText = ` - ${a.details.name}`;
          } else if (a.details?.patientName) {
            detailText = ` - ${a.details.patientName}`;
          } else if (a.details?.fileName) {
            detailText = ` - ${a.details.fileName}`;
          }
          return (
            <li
              key={a.id}
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                padding: '0.5rem 0',
                borderBottom:
                  index < sorted.length - 1 ? '1px solid var(--border-color)' : 'none',
                fontSize: '0.875rem',
                gap: '0.5rem'
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem' }}>
                <IconComponent size={16} color={meta.color} />
                <span style={{ color: 'var(--text-primary)' }}>
                  {actionPt}
                  {detailText && (
                    <span style={{ color: 'var(--text-muted)', fontWeight: 400 }}>
                      {detailText}
                    </span>
                  )}
                </span>
              </div>
              <span style={{ fontSize: '0.75rem', color: 'var(--text-muted)', whiteSpace: 'nowrap' }}>
                {parseActivityDate(a.timestamp)?.toLocaleDateString('pt-BR', {
                  day: '2-digit',
                  month: 'short',
                  hour: '2-digit',
                  minute: '2-digit'
                }) || ''}
              </span>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

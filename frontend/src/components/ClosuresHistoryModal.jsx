import { useEffect } from 'react';
import { createPortal } from 'react-dom';
import { X, Archive, Clock, TrendingUp, DollarSign, CreditCard, Smartphone, Receipt } from 'lucide-react';

const formatDateTime = (value) => {
  if (!value) return 'Fecha desconocida';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return String(value);
  return date.toLocaleString('es-AR', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit'
  });
};

const normalizeByMethod = (byMethod) => ({
  efectivo: Number(byMethod?.efectivo) || 0,
  tarjeta: Number(byMethod?.tarjeta) || 0,
  transferencia: Number(byMethod?.transferencia) || 0
});

function MethodBreakdown({ byMethod, compact = false }) {
  const methods = normalizeByMethod(byMethod);
  const items = [
    { key: 'efectivo', label: 'Efectivo', value: methods.efectivo, Icon: DollarSign },
    { key: 'tarjeta', label: 'Tarjeta', value: methods.tarjeta, Icon: CreditCard },
    { key: 'transferencia', label: 'Transferencia / QR', value: methods.transferencia, Icon: Smartphone }
  ];

  return (
    <div
      style={{
        display: 'grid',
        gridTemplateColumns: 'repeat(3, 1fr)',
        gap: compact ? '8px' : '10px',
        marginTop: compact ? '10px' : '12px'
      }}
    >
      {items.map(({ key, label, value, Icon }) => (
        <div
          key={key}
          style={{
            padding: compact ? '8px 10px' : '10px 12px',
            borderRadius: '10px',
            background: 'rgba(0, 0, 0, 0.22)',
            border: '1px solid var(--border-color)'
          }}
        >
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '5px',
              fontSize: '0.72rem',
              color: 'var(--text-secondary)',
              marginBottom: '2px'
            }}
          >
            <Icon size={12} style={{ color: 'var(--accent-gold)', flexShrink: 0 }} />
            <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
              {label}
            </span>
          </div>
          <div style={{ fontSize: compact ? '0.95rem' : '1.05rem', fontWeight: 700, color: 'var(--text-primary)' }}>
            ${value}
          </div>
        </div>
      ))}
    </div>
  );
}

export default function ClosuresHistoryModal({
  closures = [],
  currentSummary = null,
  loading = false,
  onClose
}) {
  useEffect(() => {
    const handleKeyDown = (e) => {
      if (e.key === 'Escape') onClose?.();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onClose]);

  const currentTotal = Number(currentSummary?.total) || 0;
  const currentOrdersCount = Number(currentSummary?.ordersCount) || 0;
  const currentByMethod = normalizeByMethod(currentSummary?.byMethod);
  const topProducts = Array.isArray(currentSummary?.topProducts)
    ? currentSummary.topProducts.slice(0, 5)
    : [];

  const sortedClosures = Array.isArray(closures)
    ? [...closures].sort((a, b) => new Date(b.closedAt || 0) - new Date(a.closedAt || 0))
    : [];

  return createPortal(
    <div className="modal-overlay" onClick={onClose}>
      <div
        className="glass-panel modal-content"
        onClick={(e) => e.stopPropagation()}
        style={{ maxWidth: '640px', maxHeight: '88vh', display: 'flex', flexDirection: 'column' }}
      >
        <div className="modal-header" style={{ flexShrink: 0 }}>
          <h3 style={{ fontSize: '1.4rem', fontWeight: 800, display: 'flex', alignItems: 'center', gap: '8px' }}>
            <Archive size={22} style={{ color: 'var(--accent-gold)' }} />
            Caja y Cierres
          </h3>
          <button className="modal-close" onClick={onClose} aria-label="Cerrar">
            <X size={24} />
          </button>
        </div>

        {loading ? (
          <div style={{ textAlign: 'center', padding: '40px 20px', color: 'var(--text-secondary)' }}>
            Cargando resumen y cierres de caja...
          </div>
        ) : (
          <div style={{ overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: '20px', paddingRight: '4px' }}>
            {/* Bloque superior: Caja actual (sin cerrar) */}
            <section
              style={{
                padding: '16px',
                borderRadius: '14px',
                background: 'rgba(96, 180, 123, 0.08)',
                border: '1px solid rgba(96, 180, 123, 0.3)'
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '12px' }}>
                <div>
                  <div
                    style={{
                      fontSize: '0.78rem',
                      fontWeight: 700,
                      textTransform: 'uppercase',
                      letterSpacing: '0.05em',
                      color: 'var(--success)'
                    }}
                  >
                    Caja actual (sin cerrar)
                  </div>
                  <div style={{ fontSize: '0.85rem', color: 'var(--text-secondary)', marginTop: '2px' }}>
                    {currentOrdersCount}{' '}
                    {currentOrdersCount === 1 ? 'pedido cobrado' : 'pedidos cobrados'}
                  </div>
                </div>
                <div style={{ fontSize: '1.8rem', fontWeight: 800, color: 'var(--accent-gold)' }}>
                  ${currentTotal}
                </div>
              </div>

              <MethodBreakdown byMethod={currentByMethod} />

              {topProducts.length > 0 && (
                <div
                  style={{
                    marginTop: '14px',
                    paddingTop: '12px',
                    borderTop: '1px solid var(--border-color)'
                  }}
                >
                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: '6px',
                      fontSize: '0.8rem',
                      fontWeight: 700,
                      color: 'var(--text-secondary)',
                      marginBottom: '8px',
                      textTransform: 'uppercase',
                      letterSpacing: '0.04em'
                    }}
                  >
                    <TrendingUp size={14} style={{ color: 'var(--accent-gold)' }} />
                    Top {topProducts.length} productos
                  </div>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                    {topProducts.map((prod, idx) => (
                      <div
                        key={`${prod.name}-${idx}`}
                        style={{
                          display: 'flex',
                          justifyContent: 'space-between',
                          alignItems: 'center',
                          fontSize: '0.85rem',
                          padding: '6px 10px',
                          borderRadius: '8px',
                          background: 'rgba(0, 0, 0, 0.2)'
                        }}
                      >
                        <span style={{ color: 'var(--text-primary)', fontWeight: 500 }}>
                          <strong style={{ color: 'var(--accent-gold)', marginRight: '6px' }}>
                            #{idx + 1}
                          </strong>
                          {prod.name}
                        </span>
                        <span style={{ color: 'var(--text-secondary)', fontSize: '0.82rem', whiteSpace: 'nowrap' }}>
                          {Number(prod.quantity) || 0} u. ·{' '}
                          <strong style={{ color: 'var(--text-primary)' }}>
                            ${Number(prod.revenue) || 0}
                          </strong>
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </section>

            {/* Bloque inferior: Historial de cierres */}
            <section>
              <h4
                style={{
                  fontSize: '0.95rem',
                  fontWeight: 700,
                  color: 'var(--text-primary)',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '8px',
                  marginBottom: '12px'
                }}
              >
                <Clock size={16} style={{ color: 'var(--accent-gold)' }} />
                Historial de cierres ({sortedClosures.length})
              </h4>

              {sortedClosures.length === 0 ? (
                <div
                  style={{
                    textAlign: 'center',
                    padding: '28px 16px',
                    borderRadius: '12px',
                    border: '1px dashed var(--border-color)',
                    color: 'var(--text-muted)',
                    fontSize: '0.88rem'
                  }}
                >
                  Todavía no se registraron cierres de caja.
                </div>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
                  {sortedClosures.map((closure) => {
                    const ordersCount = Number(closure.ordersCount) || 0;
                    const total = Number(closure.total) || 0;
                    return (
                      <div
                        key={closure.id}
                        style={{
                          padding: '14px',
                          borderRadius: '12px',
                          background: 'rgba(255, 255, 255, 0.02)',
                          border: '1px solid var(--border-color)'
                        }}
                      >
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '10px' }}>
                          <div>
                            <div style={{ fontWeight: 700, fontSize: '0.92rem', color: 'var(--text-primary)' }}>
                              {formatDateTime(closure.closedAt)}
                            </div>
                            <div
                              style={{
                                display: 'flex',
                                alignItems: 'center',
                                gap: '5px',
                                fontSize: '0.78rem',
                                color: 'var(--text-muted)',
                                marginTop: '2px'
                              }}
                            >
                              <Receipt size={12} />
                              {ordersCount} {ordersCount === 1 ? 'pedido cobrado' : 'pedidos cobrados'}
                            </div>
                          </div>
                          <div style={{ fontSize: '1.35rem', fontWeight: 800, color: 'var(--accent-gold)' }}>
                            ${total}
                          </div>
                        </div>

                        <MethodBreakdown byMethod={closure.byMethod} compact />
                      </div>
                    );
                  })}
                </div>
              )}
            </section>
          </div>
        )}
      </div>
    </div>,
    document.body
  );
}

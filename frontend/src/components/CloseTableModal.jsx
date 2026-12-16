import { useState, useEffect } from 'react';
import { createPortal } from 'react-dom';
import { X, AlertTriangle, DollarSign, CreditCard, Smartphone, Tag, Check } from 'lucide-react';

const PAYMENT_METHODS = [
  { id: 'efectivo', label: 'Efectivo', Icon: DollarSign },
  { id: 'tarjeta', label: 'Tarjeta', Icon: CreditCard },
  { id: 'transferencia', label: 'Transferencia / QR', Icon: Smartphone }
];

const VALID_METHODS = new Set(PAYMENT_METHODS.map((m) => m.id));

const inputStyle = {
  width: '100%',
  padding: '10px 12px',
  borderRadius: '10px',
  background: 'rgba(0, 0, 0, 0.25)',
  border: '1px solid var(--border-color)',
  color: 'var(--text-primary)',
  fontFamily: 'var(--font-main)',
  fontSize: '0.9rem',
  outline: 'none'
};

export default function CloseTableModal({ table, orders = [], onConfirm, onClose }) {
  const tableTotal = Number(table?.total) || 0;
  const initialMethod = VALID_METHODS.has(table?.paymentMethod) ? table.paymentMethod : 'efectivo';

  const [paymentMethod, setPaymentMethod] = useState(initialMethod);
  const [discountInput, setDiscountInput] = useState('');
  const [discountReason, setDiscountReason] = useState('');

  useEffect(() => {
    const handleKeyDown = (e) => {
      if (e.key === 'Escape') onClose?.();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onClose]);

  if (!table) return null;

  const undeliveredCount = (orders || []).filter((o) => o.status !== 'entregado').length;

  const parsedDiscount = discountInput.trim() === '' ? 0 : Number(discountInput);
  const isDiscountValid =
    Number.isFinite(parsedDiscount) && parsedDiscount >= 0 && parsedDiscount <= tableTotal;
  const safeDiscount = isDiscountValid
    ? parsedDiscount
    : Math.min(Math.max(0, Number.isFinite(parsedDiscount) ? parsedDiscount : 0), tableTotal);
  const finalTotal = Math.max(0, tableTotal - safeDiscount);

  const handleSubmit = (e) => {
    e.preventDefault();
    if (!isDiscountValid) return;
    onConfirm?.({
      tableId: table.id,
      paymentMethod,
      discount: safeDiscount,
      discountReason: discountReason.trim()
    });
  };

  return createPortal(
    <div className="modal-overlay" onClick={onClose}>
      <div
        className="glass-panel modal-content"
        onClick={(e) => e.stopPropagation()}
        style={{ maxWidth: '480px' }}
      >
        <div className="modal-header">
          <h3 style={{ fontSize: '1.4rem', fontWeight: 800, display: 'flex', alignItems: 'center', gap: '8px' }}>
            <DollarSign size={22} style={{ color: 'var(--accent-gold)' }} />
            Cobrar Mesa {table.id}
          </h3>
          <button className="modal-close" onClick={onClose} aria-label="Cerrar">
            <X size={24} />
          </button>
        </div>

        <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: '18px' }}>
          {/* Resumen de consumo */}
          <div
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              padding: '14px 16px',
              borderRadius: '12px',
              background: 'rgba(255, 255, 255, 0.03)',
              border: '1px solid var(--border-color)'
            }}
          >
            <div>
              <div style={{ fontSize: '0.8rem', color: 'var(--text-secondary)', textTransform: 'uppercase', fontWeight: 600 }}>
                Total consumido
              </div>
              <div style={{ fontSize: '0.85rem', color: 'var(--text-muted)' }}>
                Mesa {table.id} · {(orders || []).length}{' '}
                {(orders || []).length === 1 ? 'pedido' : 'pedidos'}
              </div>
            </div>
            <div style={{ fontSize: '1.5rem', fontWeight: 800, color: 'var(--text-primary)' }}>
              ${tableTotal}
            </div>
          </div>

          {/* Advertencia si hay pedidos no entregados */}
          {undeliveredCount > 0 && (
            <div
              role="alert"
              style={{
                display: 'flex',
                alignItems: 'flex-start',
                gap: '10px',
                padding: '12px 14px',
                borderRadius: '12px',
                background: 'rgba(244, 162, 97, 0.12)',
                border: '1px solid rgba(244, 162, 97, 0.4)',
                color: 'var(--warning)',
                fontSize: '0.85rem',
                lineHeight: 1.4
              }}
            >
              <AlertTriangle size={18} style={{ flexShrink: 0, marginTop: '2px' }} />
              <div>
                <strong>Atención:</strong>{' '}
                {undeliveredCount === 1
                  ? 'Hay 1 pedido que todavía no fue marcado como entregado en cocina.'
                  : `Hay ${undeliveredCount} pedidos que todavía no fueron marcados como entregados en cocina.`}
              </div>
            </div>
          )}

          {/* Método de pago real */}
          <div>
            <label
              style={{
                display: 'block',
                fontSize: '0.8rem',
                fontWeight: 700,
                textTransform: 'uppercase',
                letterSpacing: '0.04em',
                color: 'var(--text-secondary)',
                marginBottom: '8px'
              }}
            >
              Método de pago
            </label>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '8px' }}>
              {PAYMENT_METHODS.map(({ id, label, Icon }) => {
                const selected = paymentMethod === id;
                return (
                  <button
                    key={id}
                    type="button"
                    onClick={() => setPaymentMethod(id)}
                    style={{
                      display: 'flex',
                      flexDirection: 'column',
                      alignItems: 'center',
                      justifyContent: 'center',
                      gap: '6px',
                      padding: '12px 8px',
                      borderRadius: '12px',
                      cursor: 'pointer',
                      fontFamily: 'var(--font-main)',
                      fontSize: '0.8rem',
                      fontWeight: selected ? 700 : 500,
                      textAlign: 'center',
                      transition: 'var(--transition-fast)',
                      background: selected ? 'rgba(212, 163, 115, 0.18)' : 'rgba(255, 255, 255, 0.03)',
                      border: selected ? '1px solid var(--accent-gold)' : '1px solid var(--border-color)',
                      color: selected ? 'var(--accent-gold)' : 'var(--text-secondary)'
                    }}
                  >
                    <Icon size={18} />
                    <span>{label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Descuento opcional */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
            <label
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '6px',
                fontSize: '0.8rem',
                fontWeight: 700,
                textTransform: 'uppercase',
                letterSpacing: '0.04em',
                color: 'var(--text-secondary)'
              }}
            >
              <Tag size={14} style={{ color: 'var(--accent-gold)' }} />
              Descuento (opcional)
            </label>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1.6fr', gap: '10px' }}>
              <div>
                <input
                  type="number"
                  min={0}
                  max={tableTotal}
                  step="any"
                  placeholder="$0"
                  aria-label="Descuento en pesos"
                  value={discountInput}
                  onChange={(e) => setDiscountInput(e.target.value)}
                  style={{
                    ...inputStyle,
                    borderColor: isDiscountValid ? 'var(--border-color)' : 'var(--danger)'
                  }}
                />
              </div>
              <div>
                <input
                  type="text"
                  maxLength={120}
                  placeholder="Motivo (ej: cortesía, promo)"
                  aria-label="Motivo del descuento"
                  value={discountReason}
                  onChange={(e) => setDiscountReason(e.target.value)}
                  style={inputStyle}
                />
              </div>
            </div>
            {!isDiscountValid && (
              <div style={{ fontSize: '0.78rem', color: 'var(--danger)' }}>
                El descuento debe ser entre $0 y ${tableTotal}.
              </div>
            )}
          </div>

          {/* Total final a cobrar */}
          <div
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              padding: '16px',
              borderRadius: '14px',
              background: 'rgba(96, 180, 123, 0.1)',
              border: '1px solid rgba(96, 180, 123, 0.35)'
            }}
          >
            <div>
              <div style={{ fontSize: '0.85rem', fontWeight: 700, color: 'var(--success)', textTransform: 'uppercase' }}>
                Total final a cobrar
              </div>
              {safeDiscount > 0 && (
                <div style={{ fontSize: '0.78rem', color: 'var(--text-secondary)' }}>
                  Incluye descuento de -${safeDiscount}
                </div>
              )}
            </div>
            <div style={{ fontSize: '1.8rem', fontWeight: 800, color: 'var(--accent-gold)' }}>
              ${finalTotal}
            </div>
          </div>

          {/* Acciones */}
          <div style={{ display: 'flex', gap: '10px', marginTop: '4px' }}>
            <button
              type="button"
              className="btn-secondary"
              style={{ flex: 1 }}
              onClick={onClose}
            >
              Cancelar
            </button>
            <button
              type="submit"
              className="btn-primary"
              style={{ flex: 1.4 }}
              disabled={!isDiscountValid}
            >
              <Check size={16} /> Confirmar Cobro
            </button>
          </div>
        </form>
      </div>
    </div>,
    document.body
  );
}

import { useState, useEffect, useMemo } from 'react';
import { createPortal } from 'react-dom';
import { X, Plus, Minus, Trash2, Search, ShoppingBag, Send, SlidersHorizontal } from 'lucide-react';
import { MENU_CATEGORIES } from '../menuCategories';

const MAX_NOTES_LENGTH = 300;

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

const optionStyle = {
  background: '#1a1513',
  color: '#f8f1eb'
};

const modifiersKey = (modifiers = []) =>
  [...modifiers]
    .map((m) => `${m.name}:${Number(m.price) || 0}`)
    .sort()
    .join('|');

const calcItemUnitPrice = (basePrice, modifiers = []) =>
  (Number(basePrice) || 0) + modifiers.reduce((sum, m) => sum + (Number(m.price) || 0), 0);

export default function ManualOrderModal({ tables = [], menu = [], onSubmit, onClose }) {
  const [tableId, setTableId] = useState('takeaway');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState('all');
  const [cart, setCart] = useState([]);
  const [notes, setNotes] = useState('');

  // Producto actualmente expandido para elegir modificadores
  const [configuringProductId, setConfiguringProductId] = useState(null);
  const [pendingModifiers, setPendingModifiers] = useState([]);

  useEffect(() => {
    const handleKeyDown = (e) => {
      if (e.key === 'Escape') onClose?.();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onClose]);

  const availableMenu = useMemo(
    () => (menu || []).filter((item) => item.available !== false),
    [menu]
  );

  const categories = useMemo(() => {
    const knownIds = new Set(MENU_CATEGORIES.map((c) => c.id));
    const extras = [];
    for (const item of availableMenu) {
      if (item.category && !knownIds.has(item.category)) {
        knownIds.add(item.category);
        extras.push({ id: item.category, label: item.category.replace(/_/g, ' ') });
      }
    }
    return [{ id: 'all', label: 'Todas' }, ...MENU_CATEGORIES, ...extras];
  }, [availableMenu]);

  const filteredMenu = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();
    return availableMenu.filter((item) => {
      if (selectedCategory !== 'all' && item.category !== selectedCategory) return false;
      if (!query) return true;
      const inName = (item.name || '').toLowerCase().includes(query);
      const inDesc = (item.description || '').toLowerCase().includes(query);
      return inName || inDesc;
    });
  }, [availableMenu, searchQuery, selectedCategory]);

  const addToCart = (product, chosenModifiers = []) => {
    const normalizedMods = chosenModifiers.map((m) => ({
      name: m.name,
      price: Number(m.price) || 0
    }));
    const key = `${product.id}__${modifiersKey(normalizedMods)}`;

    setCart((prev) => {
      const existing = prev.find((entry) => entry.key === key);
      if (existing) {
        return prev.map((entry) =>
          entry.key === key ? { ...entry, quantity: entry.quantity + 1 } : entry
        );
      }
      return [
        ...prev,
        {
          key,
          productId: product.id,
          name: product.name,
          basePrice: Number(product.price) || 0,
          modifiers: normalizedMods,
          quantity: 1
        }
      ];
    });
  };

  const handleProductAddClick = (product) => {
    const hasModifiers = Array.isArray(product.modifiers) && product.modifiers.length > 0;
    if (!hasModifiers) {
      addToCart(product, []);
      return;
    }
    if (configuringProductId === product.id) {
      setConfiguringProductId(null);
      setPendingModifiers([]);
    } else {
      setConfiguringProductId(product.id);
      setPendingModifiers([]);
    }
  };

  const togglePendingModifier = (mod) => {
    setPendingModifiers((prev) => {
      const exists = prev.some((m) => m.name === mod.name);
      return exists ? prev.filter((m) => m.name !== mod.name) : [...prev, mod];
    });
  };

  const confirmConfiguredProduct = (product) => {
    addToCart(product, pendingModifiers);
    setConfiguringProductId(null);
    setPendingModifiers([]);
  };

  const updateCartQty = (key, delta) => {
    setCart((prev) =>
      prev
        .map((entry) =>
          entry.key === key ? { ...entry, quantity: entry.quantity + delta } : entry
        )
        .filter((entry) => entry.quantity > 0)
    );
  };

  const removeCartEntry = (key) => {
    setCart((prev) => prev.filter((entry) => entry.key !== key));
  };

  const handleDestinationChange = (e) => {
    const val = e.target.value;
    if (val === 'takeaway') {
      setTableId('takeaway');
      return;
    }
    const matched = (tables || []).find((t) => String(t.id) === val);
    setTableId(matched ? matched.id : val);
  };

  const cartTotal = cart.reduce(
    (sum, entry) => sum + calcItemUnitPrice(entry.basePrice, entry.modifiers) * entry.quantity,
    0
  );

  const totalUnits = cart.reduce((sum, entry) => sum + entry.quantity, 0);

  const handleSubmit = (e) => {
    e.preventDefault();
    if (cart.length === 0) return;

    onSubmit?.({
      tableId,
      items: cart.map(({ productId, quantity, modifiers }) => ({
        productId,
        quantity,
        modifiers
      })),
      notes: notes.trim()
    });
    onClose?.();
  };

  return createPortal(
    <div className="modal-overlay" onClick={onClose}>
      <div
        className="glass-panel modal-content"
        onClick={(e) => e.stopPropagation()}
        style={{ maxWidth: '820px', maxHeight: '90vh', display: 'flex', flexDirection: 'column' }}
      >
        <div className="modal-header" style={{ marginBottom: '16px', flexShrink: 0 }}>
          <h3 style={{ fontSize: '1.4rem', fontWeight: 800, display: 'flex', alignItems: 'center', gap: '8px' }}>
            <ShoppingBag size={22} style={{ color: 'var(--accent-gold)' }} />
            Nuevo Pedido Manual
          </h3>
          <button className="modal-close" onClick={onClose} aria-label="Cerrar">
            <X size={24} />
          </button>
        </div>

        <form
          onSubmit={handleSubmit}
          style={{ display: 'flex', flexDirection: 'column', gap: '16px', minHeight: 0, flex: 1 }}
        >
          {/* Selector de destino */}
          <div style={{ display: 'flex', alignItems: 'center', gap: '12px', flexWrap: 'wrap' }}>
            <label
              htmlFor="manual-order-destination"
              style={{
                fontSize: '0.8rem',
                fontWeight: 700,
                textTransform: 'uppercase',
                letterSpacing: '0.04em',
                color: 'var(--text-secondary)',
                whiteSpace: 'nowrap'
              }}
            >
              Destino del pedido:
            </label>
            <select
              id="manual-order-destination"
              value={String(tableId)}
              onChange={handleDestinationChange}
              style={{ ...inputStyle, flex: 1, minWidth: '220px' }}
            >
              <option value="takeaway" style={optionStyle}>
                Para llevar / Mostrador
              </option>
              {(tables || []).map((t) => (
                <option key={t.id} value={String(t.id)} style={optionStyle}>
                  Mesa {t.id} {t.status && t.status !== 'libre' ? `(${t.status.replace(/_/g, ' ')})` : ''}
                </option>
              ))}
            </select>
          </div>

          {/* Cuerpo en dos columnas: Catálogo + Carrito */}
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(290px, 1fr))',
              gap: '16px',
              minHeight: 0,
              flex: 1
            }}
          >
            {/* Columna izquierda: Menú filtrable */}
            <div
              style={{
                display: 'flex',
                flexDirection: 'column',
                gap: '10px',
                minHeight: 0,
                padding: '14px',
                borderRadius: '14px',
                background: 'rgba(255, 255, 255, 0.02)',
                border: '1px solid var(--border-color)'
              }}
            >
              <div style={{ position: 'relative' }}>
                <Search
                  size={16}
                  style={{
                    position: 'absolute',
                    left: '12px',
                    top: '50%',
                    transform: 'translateY(-50%)',
                    color: 'var(--text-muted)',
                    pointerEvents: 'none'
                  }}
                />
                <input
                  type="text"
                  placeholder="Buscar producto..."
                  aria-label="Buscar producto"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  style={{ ...inputStyle, paddingLeft: '36px' }}
                />
              </div>

              <div className="filter-bar" style={{ marginBottom: '2px', paddingBottom: '4px', gap: '6px' }}>
                {categories.map((cat) => (
                  <button
                    key={cat.id}
                    type="button"
                    className={`filter-btn ${selectedCategory === cat.id ? 'active' : ''}`}
                    style={{ padding: '6px 12px', fontSize: '0.78rem' }}
                    onClick={() => setSelectedCategory(cat.id)}
                  >
                    {cat.label}
                  </button>
                ))}
              </div>

              <div
                style={{
                  overflowY: 'auto',
                  maxHeight: '340px',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '8px',
                  paddingRight: '4px'
                }}
              >
                {filteredMenu.length === 0 ? (
                  <p style={{ color: 'var(--text-muted)', fontSize: '0.85rem', textAlign: 'center', padding: '24px 8px' }}>
                    No se encontraron productos disponibles.
                  </p>
                ) : (
                  filteredMenu.map((item) => {
                    const hasModifiers = Array.isArray(item.modifiers) && item.modifiers.length > 0;
                    const isConfiguring = configuringProductId === item.id;

                    return (
                      <div
                        key={item.id}
                        style={{
                          padding: '10px 12px',
                          borderRadius: '10px',
                          border: isConfiguring
                            ? '1px solid var(--accent-gold)'
                            : '1px solid var(--border-color)',
                          background: isConfiguring
                            ? 'rgba(212, 163, 115, 0.08)'
                            : 'rgba(255, 255, 255, 0.02)'
                        }}
                      >
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '10px' }}>
                          <div style={{ minWidth: 0 }}>
                            <div
                              style={{
                                fontWeight: 700,
                                fontSize: '0.9rem',
                                color: 'var(--text-primary)',
                                overflow: 'hidden',
                                textOverflow: 'ellipsis',
                                whiteSpace: 'nowrap'
                              }}
                            >
                              {item.name}
                            </div>
                            <div style={{ fontSize: '0.8rem', color: 'var(--accent-gold)', fontWeight: 600 }}>
                              ${item.price}
                              {hasModifiers && (
                                <span style={{ color: 'var(--text-muted)', fontWeight: 400, marginLeft: '6px' }}>
                                  · con opciones
                                </span>
                              )}
                            </div>
                          </div>

                          <button
                            type="button"
                            className="btn-secondary"
                            style={{ padding: '6px 10px', fontSize: '0.8rem', flexShrink: 0 }}
                            onClick={() => handleProductAddClick(item)}
                            title={hasModifiers ? `Elegir opciones para ${item.name}` : `Agregar ${item.name}`}
                            aria-label={`Agregar ${item.name}`}
                          >
                            {hasModifiers ? <SlidersHorizontal size={14} /> : <Plus size={14} />}
                          </button>
                        </div>

                        {/* Selector de modificadores */}
                        {isConfiguring && hasModifiers && (
                          <div
                            style={{
                              marginTop: '10px',
                              paddingTop: '10px',
                              borderTop: '1px dashed var(--border-color)',
                              display: 'flex',
                              flexDirection: 'column',
                              gap: '8px'
                            }}
                          >
                            <div style={{ fontSize: '0.75rem', color: 'var(--text-secondary)', fontWeight: 600 }}>
                              Opciones / Adicionales:
                            </div>
                            <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                              {item.modifiers.map((mod) => {
                                const checked = pendingModifiers.some((m) => m.name === mod.name);
                                const modPrice = Number(mod.price) || 0;
                                return (
                                  <label
                                    key={mod.name}
                                    style={{
                                      display: 'flex',
                                      justifyContent: 'space-between',
                                      alignItems: 'center',
                                      fontSize: '0.82rem',
                                      cursor: 'pointer',
                                      padding: '6px 8px',
                                      borderRadius: '8px',
                                      background: checked ? 'rgba(212, 163, 115, 0.14)' : 'rgba(0, 0, 0, 0.2)',
                                      color: 'var(--text-primary)'
                                    }}
                                  >
                                    <span style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                                      <input
                                        type="checkbox"
                                        checked={checked}
                                        onChange={() => togglePendingModifier(mod)}
                                        style={{ accentColor: 'var(--accent-gold)' }}
                                      />
                                      {mod.name}
                                    </span>
                                    {modPrice > 0 && (
                                      <span style={{ color: 'var(--accent-gold)', fontWeight: 600 }}>
                                        +${modPrice}
                                      </span>
                                    )}
                                  </label>
                                );
                              })}
                            </div>
                            <div style={{ display: 'flex', gap: '8px', marginTop: '2px' }}>
                              <button
                                type="button"
                                className="btn-primary"
                                style={{ flex: 1, padding: '7px 12px', fontSize: '0.8rem' }}
                                onClick={() => confirmConfiguredProduct(item)}
                              >
                                <Plus size={14} /> Agregar (${calcItemUnitPrice(item.price, pendingModifiers)})
                              </button>
                              <button
                                type="button"
                                className="btn-secondary"
                                style={{ padding: '7px 10px', fontSize: '0.8rem' }}
                                onClick={() => {
                                  setConfiguringProductId(null);
                                  setPendingModifiers([]);
                                }}
                              >
                                Cancelar
                              </button>
                            </div>
                          </div>
                        )}
                      </div>
                    );
                  })
                )}
              </div>
            </div>

            {/* Columna derecha: Carrito + Notas */}
            <div
              style={{
                display: 'flex',
                flexDirection: 'column',
                gap: '12px',
                minHeight: 0,
                padding: '14px',
                borderRadius: '14px',
                background: 'rgba(255, 255, 255, 0.02)',
                border: '1px solid var(--border-color)'
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <span style={{ fontWeight: 700, fontSize: '0.95rem', color: 'var(--text-primary)' }}>
                  Pedido ({totalUnits} {totalUnits === 1 ? 'ítem' : 'ítems'})
                </span>
                {cart.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setCart([])}
                    style={{
                      background: 'transparent',
                      border: 'none',
                      color: 'var(--danger)',
                      fontSize: '0.78rem',
                      cursor: 'pointer',
                      fontFamily: 'var(--font-main)'
                    }}
                  >
                    Vaciar
                  </button>
                )}
              </div>

              <div
                style={{
                  overflowY: 'auto',
                  maxHeight: '220px',
                  flex: 1,
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '8px'
                }}
              >
                {cart.length === 0 ? (
                  <p style={{ color: 'var(--text-muted)', fontSize: '0.85rem', textAlign: 'center', padding: '24px 8px' }}>
                    Agregá productos desde la lista para armar el pedido.
                  </p>
                ) : (
                  cart.map((entry) => {
                    const unitPrice = calcItemUnitPrice(entry.basePrice, entry.modifiers);
                    return (
                      <div
                        key={entry.key}
                        style={{
                          padding: '10px',
                          borderRadius: '10px',
                          background: 'rgba(0, 0, 0, 0.2)',
                          border: '1px solid var(--border-color)',
                          display: 'flex',
                          justifyContent: 'space-between',
                          alignItems: 'center',
                          gap: '8px'
                        }}
                      >
                        <div style={{ minWidth: 0, flex: 1 }}>
                          <div style={{ fontWeight: 600, fontSize: '0.88rem', color: 'var(--text-primary)' }}>
                            {entry.name}
                          </div>
                          {entry.modifiers.length > 0 && (
                            <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>
                              {entry.modifiers.map((m) => m.name).join(', ')}
                            </div>
                          )}
                          <div style={{ fontSize: '0.8rem', color: 'var(--accent-gold)', fontWeight: 600 }}>
                            ${unitPrice * entry.quantity}
                            {entry.quantity > 1 && (
                              <span style={{ color: 'var(--text-muted)', fontWeight: 400 }}>
                                {' '}(${unitPrice} c/u)
                              </span>
                            )}
                          </div>
                        </div>

                        <div style={{ display: 'flex', alignItems: 'center', gap: '4px', flexShrink: 0 }}>
                          <button
                            type="button"
                            className="btn-secondary"
                            style={{ padding: '4px 7px' }}
                            onClick={() => updateCartQty(entry.key, -1)}
                            aria-label={`Restar ${entry.name}`}
                          >
                            <Minus size={12} />
                          </button>
                          <span style={{ minWidth: '22px', textAlign: 'center', fontWeight: 700, fontSize: '0.85rem' }}>
                            {entry.quantity}
                          </span>
                          <button
                            type="button"
                            className="btn-secondary"
                            style={{ padding: '4px 7px' }}
                            onClick={() => updateCartQty(entry.key, 1)}
                            aria-label={`Sumar ${entry.name}`}
                          >
                            <Plus size={12} />
                          </button>
                          <button
                            type="button"
                            className="btn-secondary"
                            style={{
                              padding: '4px 7px',
                              color: 'var(--danger)',
                              borderColor: 'rgba(231, 111, 81, 0.3)'
                            }}
                            onClick={() => removeCartEntry(entry.key)}
                            aria-label={`Quitar ${entry.name}`}
                          >
                            <Trash2 size={12} />
                          </button>
                        </div>
                      </div>
                    );
                  })
                )}
              </div>

              {/* Notas del pedido */}
              <div>
                <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '4px' }}>
                  <label
                    htmlFor="manual-order-notes"
                    style={{ fontSize: '0.78rem', fontWeight: 600, color: 'var(--text-secondary)' }}
                  >
                    Notas para cocina (opcional)
                  </label>
                  <span style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>
                    {notes.length}/{MAX_NOTES_LENGTH}
                  </span>
                </div>
                <textarea
                  id="manual-order-notes"
                  rows={2}
                  maxLength={MAX_NOTES_LENGTH}
                  placeholder="Ej: sin azúcar, leche descremada, para llevar..."
                  value={notes}
                  onChange={(e) => setNotes(e.target.value.slice(0, MAX_NOTES_LENGTH))}
                  style={{ ...inputStyle, resize: 'vertical', minHeight: '58px' }}
                />
              </div>

              {/* Total del pedido */}
              <div
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  paddingTop: '10px',
                  borderTop: '1px solid var(--border-color)'
                }}
              >
                <span style={{ fontWeight: 700, color: 'var(--text-secondary)' }}>Total</span>
                <span style={{ fontSize: '1.4rem', fontWeight: 800, color: 'var(--accent-gold)' }}>
                  ${cartTotal}
                </span>
              </div>
            </div>
          </div>

          {/* Botones de acción */}
          <div style={{ display: 'flex', gap: '10px', flexShrink: 0 }}>
            <button type="button" className="btn-secondary" style={{ flex: 1 }} onClick={onClose}>
              Cancelar
            </button>
            <button
              type="submit"
              className="btn-primary"
              style={{ flex: 1.5 }}
              disabled={cart.length === 0}
            >
              <Send size={16} /> Enviar Pedido
            </button>
          </div>
        </form>
      </div>
    </div>,
    document.body
  );
}

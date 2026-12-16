import { test, expect } from '@playwright/test';
import { BACKEND, login, connectStaff, clientUrl, settle } from './helpers.js';

test('cliente en QR no ve botón Volver al Portal y logout revoca sesión en el servidor', async ({ browser }) => {
  const clientCtx = await browser.newContext();
  const clientPage = await clientCtx.newPage();
  await clientPage.goto(await clientUrl('8'));
  await expect(clientPage.getByText('Nuestro Menú')).toBeVisible({ timeout: 15000 });

  // Sin DEMO_MODE, el cliente no puede salir al portal de simulador
  await expect(clientPage.getByRole('button', { name: /volver al portal/i })).toHaveCount(0);

  // Login y verificación de roles en /api/closures + revocación en /api/auth/logout
  const kitchenToken = await login('kitchen', 'cocina123');
  const counterToken = await login('counter', 'mostrador123');

  const kitchenClosures = await fetch(`${BACKEND}/api/closures`, {
    headers: { Authorization: `Bearer ${kitchenToken}` }
  });
  expect(kitchenClosures.status).toBe(403);

  const counterClosures = await fetch(`${BACKEND}/api/closures`, {
    headers: { Authorization: `Bearer ${counterToken}` }
  });
  expect(counterClosures.status).toBe(200);
  const closuresData = await counterClosures.json();
  expect(closuresData.currentSummary.byMethod).toHaveProperty('efectivo');
  expect(closuresData.currentSummary.byMethod).toHaveProperty('tarjeta');
  expect(closuresData.currentSummary.byMethod).toHaveProperty('transferencia');
  expect(Array.isArray(closuresData.closures)).toBe(true);

  // Logout revoca el token inmediatamente
  const logoutRes = await fetch(`${BACKEND}/api/auth/logout`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${counterToken}` }
  });
  expect(logoutRes.ok).toBe(true);

  const afterLogout = await fetch(`${BACKEND}/api/closures`, {
    headers: { Authorization: `Bearer ${counterToken}` }
  });
  expect(afterLogout.status).toBe(401);

  await clientCtx.close();
});

test('pedido manual desde mostrador y cancelación forzada en preparación', async ({ browser }) => {
  const counterCtx = await browser.newContext();
  const counterPage = await counterCtx.newPage();
  await counterPage.goto('/?view=counter');
  await counterPage.getByPlaceholder('Contraseña').fill('mostrador123');
  await counterPage.getByRole('button', { name: /ingresar/i }).click();
  await expect(counterPage.getByText('Panel del Mostrador')).toBeVisible({ timeout: 15000 });

  const { socket: counterSocket } = await connectStaff('counter', 'mostrador123');
  const { socket: kitchenSocket } = await connectStaff('kitchen', 'cocina123');
  await settle();

  // Crear mesa dedicada 40 para no interferir con otros tests en paralelo
  counterSocket.emit('add-table', { id: 40 });
  const mesa40 = counterPage.locator('.table-card', { hasText: 'Mesa 40' });
  await expect(mesa40).toBeVisible({ timeout: 10000 });

  // Crear pedido manual desde el Mostrador hacia Mesa 40
  const orderPromise = new Promise(resolve => {
    kitchenSocket.once('order-received', resolve);
  });
  counterSocket.emit('counter-create-order', {
    tableId: '40',
    items: [{ productId: 'm1', quantity: 2 }],
    notes: 'Pedido tomado en barra'
  });
  const createdOrder = await orderPromise;
  expect(createdOrder.tableId).toBe('40');
  expect(createdOrder.source).toBe('counter');

  await expect(mesa40.getByText('$3600')).toBeVisible({ timeout: 10000 });

  // Cocina pasa a en_preparacion
  kitchenSocket.emit('update-order-status', { orderId: createdOrder.id, status: 'en_preparacion' });
  await expect(mesa40.getByText(/en_preparacion/i)).toBeVisible({ timeout: 10000 });

  // Sin force, cancel-order no cancela un pedido en preparación
  counterSocket.emit('cancel-order', { orderId: createdOrder.id });
  await settle();
  await expect(mesa40.getByText('$3600')).toBeVisible();

  // Con force: true, el mostrador puede anularlo y la mesa vuelve a quedar libre
  counterSocket.emit('cancel-order', { orderId: createdOrder.id, force: true });
  await expect(mesa40.getByText('Mesa vacía')).toBeVisible({ timeout: 10000 });

  // Limpiar mesa 40
  counterSocket.emit('remove-table', { tableId: '40' });
  await expect(mesa40).toHaveCount(0, { timeout: 10000 });

  counterSocket.disconnect();
  kitchenSocket.disconnect();
  await counterCtx.close();
});

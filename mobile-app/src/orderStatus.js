// Єдиний словник статусів замовлення для чипів у списках і на екранах.
// Тони: neutral — нічого не відбувається, action — потрібна дія від користувача,
// progress — у процесі, done — завершено, danger — скасовано або відмовлено.

const DRIVER_WAITING_RESPONSES = ['PENDING_CONFIRM'];

export function getOrderStatusView(order, role, now = new Date()) {
  const status = order?.status;
  const isDriver = role === 'DRIVER';
  const reservedActive =
    Boolean(order?.reservedBy) &&
    Boolean(order?.reservedUntil) &&
    new Date(order.reservedUntil) > now;
  const hasResponses = Number(order?.responseCount) > 0;

  switch (status) {
    case 'CREATED':
      if (isDriver) {
        if (order?.myResponseStatus === 'COUNTER_OFFERED') {
          return { label: 'Очікує вашого рішення', tone: 'action' };
        }
        if (order?.myResponseStatus === 'RESPONDED') {
          return { label: 'Зателефонуйте замовнику', tone: 'action' };
        }
        if (order?.myResponseStatus === 'CALL_MADE') {
          return { label: 'Вкажіть результат розмови', tone: 'action' };
        }
        if (order?.myResponseStatus === 'DISCUSSING') {
          return { label: 'Обговорюється', tone: 'neutral' };
        }
        if (reservedActive || DRIVER_WAITING_RESPONSES.includes(order?.myResponseStatus)) {
          return { label: 'Очікує рішення замовника', tone: 'neutral' };
        }
        return { label: 'Шукаємо водія', tone: 'neutral' };
      }
      if (reservedActive || hasResponses) {
        return { label: 'Очікує вашого рішення', tone: 'action' };
      }
      return { label: 'Шукаємо водія', tone: 'neutral' };
    case 'PENDING':
    case 'PENDING_CONFIRM':
      return isDriver
        ? { label: 'Очікує рішення замовника', tone: 'neutral' }
        : { label: 'Очікує вашого рішення', tone: 'action' };
    case 'DISCUSSING':
      return { label: 'Обговорюється', tone: 'neutral' };
    case 'ACCEPTED':
      return { label: 'Водій в дорозі', tone: 'progress' };
    case 'IN_PROGRESS':
      return { label: 'Вантаж у водія', tone: 'progress' };
    case 'DELIVERED':
      return isDriver
        ? { label: 'Чекаємо підтвердження', tone: 'progress' }
        : { label: 'Підтвердьте доставку', tone: 'action' };
    case 'COMPLETED':
      return { label: 'Виконано', tone: 'done' };
    case 'CANCELLED':
      return { label: 'Скасовано', tone: 'danger' };
    case 'REJECTED':
      return { label: 'Відмовлено', tone: 'danger' };
    default:
      return { label: status ? String(status) : '—', tone: 'neutral' };
  }
}

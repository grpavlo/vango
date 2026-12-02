// Тексти підтверджень дій із замовленням: питання з номером, наслідок одним реченням
// і кнопка з назвою дії. Спільні для списку замовлень і екрана замовлення.
// Кожна функція приймає замовлення або його номер для показу.

import { orderDisplayNumber } from './format';

export function deleteOrderDialog(orderOrNumber) {
  const id = orderDisplayNumber(orderOrNumber);
  return {
    title: `Видалити замовлення № ${id}?`,
    message: 'Водії більше не побачать його. Відновити замовлення не можна.',
    confirmLabel: 'Видалити',
    cancelLabel: 'Залишити',
    destructive: true,
  };
}

export function receivedDialog(orderOrNumber) {
  const id = orderDisplayNumber(orderOrNumber);
  return {
    title: `Ви отримали вантаж за замовленням № ${id}?`,
    message: 'Замовник побачить, що вантаж уже у вас.',
    confirmLabel: 'Вантаж отримано',
  };
}

export function deliveredDialog(orderOrNumber) {
  const id = orderDisplayNumber(orderOrNumber);
  return {
    title: `Ви передали вантаж за замовленням № ${id}?`,
    message: 'Замовник отримає запит підтвердити доставку.',
    confirmLabel: 'Вантаж доставлено',
  };
}

export function confirmDeliveryDialog(orderOrNumber) {
  const id = orderDisplayNumber(orderOrNumber);
  return {
    title: `Підтвердити доставку замовлення № ${id}?`,
    message: 'Замовлення буде виконано, і ви зможете оцінити водія.',
    confirmLabel: 'Підтвердити',
  };
}

export function moveToHistoryDialog(orderOrNumber) {
  const id = orderDisplayNumber(orderOrNumber);
  return {
    title: `Завершити замовлення № ${id}?`,
    message: 'Водій не позначив доставку. Замовлення вважатиметься виконаним, і ви зможете оцінити водія.',
    confirmLabel: 'Завершити',
  };
}

export function cancelDriverDialog(orderOrNumber) {
  const id = orderDisplayNumber(orderOrNumber);
  return {
    title: 'Відмовитися від водія?',
    message: `Водія буде знято із замовлення № ${id}, і воно знову з'явиться в пошуку.`,
    confirmLabel: 'Відмовитися',
    cancelLabel: 'Залишити водія',
    destructive: true,
  };
}

export function rejectCounterOfferDialog(orderOrNumber) {
  const id = orderDisplayNumber(orderOrNumber);
  return {
    title: `Відмовитися від замовлення № ${id}?`,
    message: 'Ціна замовника вам не підходить. Ваш відгук буде закрито, і замовник шукатиме іншого водія.',
    confirmLabel: 'Відмовитися',
    cancelLabel: 'Залишити',
    destructive: true,
  };
}

export function chooseDriverDialog(orderOrNumber, driverName, priceText) {
  const id = orderDisplayNumber(orderOrNumber);
  return {
    title: `Обрати водія для замовлення № ${id}?`,
    message: priceText
      ? `${driverName || 'Водій'} виконає перевезення за ${priceText}.`
      : `${driverName || 'Водій'} отримає підтвердження і почне виконання.`,
    confirmLabel: priceText ? `Обрати за ${priceText}` : 'Обрати водія',
    cancelLabel: 'Скасувати',
  };
}

export function rejectResponseDialog(orderOrNumber, driverName) {
  const id = orderDisplayNumber(orderOrNumber);
  return {
    title: `Відхилити пропозицію до замовлення № ${id}?`,
    message: `${driverName || 'Водій'} більше не зможе обговорювати це замовлення.`,
    confirmLabel: 'Відхилити',
    cancelLabel: 'Залишити',
    destructive: true,
  };
}

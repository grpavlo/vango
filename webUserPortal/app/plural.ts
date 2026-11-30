// Ukrainian plural forms: 1 замовлення, 2 замовлення, 5 замовлень, 21 замовлення.
export function pluralUk(count: number, one: string, few: string, many: string) {
  const n = Math.abs(Math.trunc(Number(count) || 0));
  const lastTwo = n % 100;
  const last = n % 10;
  if (lastTwo >= 11 && lastTwo <= 14) return many;
  if (last === 1) return one;
  if (last >= 2 && last <= 4) return few;
  return many;
}

export const ordersWord = (count: number) => pluralUk(count, "замовлення", "замовлення", "замовлень");
export const driversWord = (count: number) => pluralUk(count, "водій", "водії", "водіїв");

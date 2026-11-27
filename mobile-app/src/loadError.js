// Shared wording for "could not load data from the server" states.
export const CONNECTION_ERROR_MESSAGE =
  "Немає з’єднання з сервером. Перевірте інтернет і спробуйте ще раз.";

export function isConnectionError(err) {
  if (!err) return false;
  if (err.name === "AbortError" || err instanceof TypeError) return true;
  const message = String(err.message || "");
  return /network request failed|failed to fetch|network error|timeout/i.test(message);
}

export function loadErrorMessage(err, fallback = "Не вдалося завантажити дані. Спробуйте ще раз.") {
  if (isConnectionError(err)) return CONNECTION_ERROR_MESSAGE;
  if (err?.status >= 500) return "Сервер тимчасово недоступний. Спробуйте ще раз.";
  return err?.message || fallback;
}

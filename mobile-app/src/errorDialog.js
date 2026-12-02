import { infoDialog } from './components/ConfirmDialog';
import { loadErrorMessage } from './loadError';

// Помилка дії у вікні застосунку: заголовок — що не вдалося, текст — зрозуміла причина
// (без сирих «Network request failed»).
export function errorDialog(title, err, fallback = 'Спробуйте ще раз.') {
  return infoDialog({
    title,
    message: loadErrorMessage(err, fallback),
    buttonLabel: 'Зрозуміло',
    tone: 'error',
  });
}

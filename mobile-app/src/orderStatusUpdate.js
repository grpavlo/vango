import { apiFetch } from './api';

// Тіло запиту зміни статусу: JSON без фото або FormData з фото вантажу.
export function buildStatusBody(status, photoUris = []) {
  const uris = (photoUris || []).filter(Boolean);
  if (uris.length === 0) return JSON.stringify({ status });
  const fd = new FormData();
  fd.append('status', status);
  uris.forEach((uri, index) => {
    const filenameFromUri = uri.split('/').pop() || `photo-${Date.now()}-${index + 1}.jpg`;
    const extMatch = /\.(\w+)$/.exec(filenameFromUri);
    const name = extMatch ? filenameFromUri : `${filenameFromUri}.jpg`;
    const ext = (extMatch ? extMatch[1] : 'jpg').toLowerCase();
    const type = ext === 'jpg' || ext === 'jpeg' ? 'image/jpeg' : `image/${ext || 'jpeg'}`;
    fd.append(uris.length === 1 ? 'statusPhoto' : 'statusPhotos', { uri, name, type });
  });
  return fd;
}

// Кидає помилку, якщо сервер не прийняв зміну: виклик вирішує, як її показати.
export function patchOrderStatus({ id, status, photoUris, token }) {
  return apiFetch(`/orders/${id}/status`, {
    method: 'PATCH',
    headers: { Authorization: `Bearer ${token}` },
    body: buildStatusBody(status, photoUris),
  });
}

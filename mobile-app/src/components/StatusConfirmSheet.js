import React, { useCallback, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Image,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import * as ImagePicker from 'expo-image-picker';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { colors } from './Colors';
import { ensurePhotoPermission } from '../photoPermissions';
import { patchOrderStatus } from '../orderStatusUpdate';
import { loadErrorMessage } from '../loadError';
import { orderDisplayNumber } from '../format';

// Одне нижнє вікно замість ланцюжка «Підтвердити? → Додати фото? → камера → Ще фото?».
// Фото лишаються у вікні, якщо відправка не вдалася, тож водій просто натискає ще раз.
const COPY = {
  IN_PROGRESS: {
    title: 'Підтвердити отримання вантажу?',
    message: 'Замовник побачить, що вантаж уже у вас.',
  },
  DELIVERED: {
    title: 'Підтвердити доставку вантажу?',
    message: 'Замовник отримає запит підтвердити доставку.',
  },
};

export function useStatusConfirmSheet({ token }) {
  const [request, setRequest] = useState(null);
  const resolverRef = useRef(null);

  const requestStatusChange = useCallback((order, status) => (
    new Promise((resolve) => {
      resolverRef.current = resolve;
      setRequest({ order, status });
    })
  ), []);

  const finish = useCallback((result) => {
    const resolve = resolverRef.current;
    resolverRef.current = null;
    setRequest(null);
    if (resolve) resolve(result);
  }, []);

  const sheet = (
    <StatusConfirmSheet
      key={request ? `${request.order?.id}-${request.status}` : 'closed'}
      request={request}
      token={token}
      onDone={finish}
    />
  );
  return { sheet, requestStatusChange };
}

function StatusConfirmSheet({ request, token, onDone }) {
  const insets = useSafeAreaInsets();
  const [photos, setPhotos] = useState([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  if (!request) return null;
  const copy = COPY[request.status] || COPY.IN_PROGRESS;
  const number = orderDisplayNumber(request.order);

  async function addPhoto() {
    try {
      if (!(await ensurePhotoPermission('camera'))) return;
      const result = await ImagePicker.launchCameraAsync({ mediaTypes: ['images'], quality: 0.5 });
      const uri = !result.canceled && result.assets?.[0]?.uri;
      if (uri) setPhotos((prev) => [...prev, uri]);
    } catch (err) {
      console.log('status photo error', err);
      setError('Не вдалося зробити фото. Спробуйте ще раз.');
    }
  }

  async function submit() {
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      const updated = await patchOrderStatus({
        id: request.order.id,
        status: request.status,
        photoUris: photos,
        token,
      });
      onDone(updated || null);
    } catch (err) {
      console.log('status update error', err);
      setError(`${loadErrorMessage(err, 'Не вдалося оновити статус.')} Фото збережено — надішліть ще раз.`);
      setBusy(false);
    }
  }

  const cancel = () => {
    if (!busy) onDone(null);
  };
  const confirmLabel = error
    ? 'Надіслати ще раз'
    : photos.length
    ? `Підтвердити з ${photos.length} фото`
    : 'Підтвердити без фото';

  return (
    <Modal visible transparent animationType="slide" statusBarTranslucent onRequestClose={cancel}>
      <Pressable style={styles.backdrop} onPress={cancel}>
        <Pressable
          style={[styles.sheet, { paddingBottom: 16 + insets.bottom }]}
          onPress={() => {}}
          accessibilityViewIsModal
        >
          <View style={styles.handle} />
          <Text style={styles.title} accessibilityRole="header">{copy.title}</Text>
          <Text style={styles.subtitle}>Замовлення № {number}. {copy.message}</Text>

          <Text style={styles.photosLabel}>Фото вантажу · необов'язково</Text>
          <Text style={styles.photosHint}>Фото захистять вас, якщо виникнуть питання щодо стану вантажу.</Text>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.photos}>
            {photos.map((uri, index) => (
              <View key={uri} style={styles.photoWrap}>
                <Image source={{ uri }} style={styles.photo} />
                <Pressable
                  onPress={() => setPhotos((prev) => prev.filter((item) => item !== uri))}
                  style={styles.photoRemove}
                  hitSlop={8}
                  disabled={busy}
                  accessibilityRole="button"
                  accessibilityLabel={`Прибрати фото ${index + 1}`}
                >
                  <Ionicons name="close" size={14} color="#fff" />
                </Pressable>
              </View>
            ))}
            <Pressable
              onPress={addPhoto}
              disabled={busy}
              style={({ pressed }) => [styles.addTile, pressed && styles.pressed]}
              accessibilityRole="button"
              accessibilityLabel="Зробити фото вантажу"
            >
              <Ionicons name="camera-outline" size={24} color={colors.green} />
              <Text style={styles.addTileText}>{photos.length ? 'Ще фото' : 'Фото'}</Text>
            </Pressable>
          </ScrollView>

          {error ? (
            <View style={styles.errorBox} accessibilityRole="alert">
              <Ionicons name="cloud-offline-outline" size={18} color={colors.danger} />
              <Text style={styles.errorText}>{error}</Text>
            </View>
          ) : null}

          <Pressable
            onPress={submit}
            disabled={busy}
            style={({ pressed }) => [styles.primary, (pressed || busy) && styles.pressed]}
            accessibilityRole="button"
          >
            {busy ? <ActivityIndicator color="#fff" /> : <Text style={styles.primaryText}>{confirmLabel}</Text>}
          </Pressable>
          <Pressable onPress={cancel} disabled={busy} style={styles.secondary} accessibilityRole="button">
            <Text style={styles.secondaryText}>Скасувати</Text>
          </Pressable>
        </Pressable>
      </Pressable>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: 'rgba(17, 24, 39, 0.45)', justifyContent: 'flex-end' },
  sheet: {
    backgroundColor: '#fff',
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    paddingHorizontal: 20,
    paddingTop: 10,
  },
  handle: {
    alignSelf: 'center',
    width: 40,
    height: 4,
    borderRadius: 2,
    backgroundColor: '#E5E7EB',
    marginBottom: 14,
  },
  title: { fontSize: 18, lineHeight: 24, fontWeight: '800', color: '#111827' },
  subtitle: { fontSize: 15, lineHeight: 21, color: '#4B5563', marginTop: 6 },
  photosLabel: { fontSize: 14, fontWeight: '700', color: '#111827', marginTop: 18 },
  photosHint: { fontSize: 13, lineHeight: 18, color: '#6B7280', marginTop: 2 },
  photos: { gap: 10, paddingVertical: 12 },
  photoWrap: { width: 72, height: 72 },
  photo: { width: 72, height: 72, borderRadius: 12, backgroundColor: '#F3F4F6' },
  photoRemove: {
    position: 'absolute',
    top: 4,
    right: 4,
    width: 22,
    height: 22,
    borderRadius: 11,
    backgroundColor: 'rgba(17,24,39,0.7)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  addTile: {
    width: 72,
    height: 72,
    borderRadius: 12,
    borderWidth: 1.5,
    borderStyle: 'dashed',
    borderColor: colors.green,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 2,
  },
  addTileText: { fontSize: 12, fontWeight: '600', color: colors.green },
  errorBox: {
    flexDirection: 'row',
    gap: 8,
    alignItems: 'flex-start',
    backgroundColor: '#FDE8E6',
    borderRadius: 12,
    padding: 12,
    marginBottom: 4,
  },
  errorText: { flex: 1, fontSize: 14, lineHeight: 20, color: colors.danger },
  primary: {
    minHeight: 56,
    borderRadius: 12,
    backgroundColor: colors.green,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 8,
  },
  primaryText: { color: '#fff', fontSize: 16, fontWeight: '700' },
  secondary: { minHeight: 48, alignItems: 'center', justifyContent: 'center', marginTop: 4 },
  secondaryText: { fontSize: 16, fontWeight: '600', color: '#4B5563' },
  pressed: { opacity: 0.8 },
});

import { Linking } from 'react-native';
import * as ImagePicker from 'expo-image-picker';
import { confirmDialog, infoDialog } from './components/ConfirmDialog';

export async function ensurePhotoPermission(source) {
  const isCamera = source === 'camera';
  const permission = isCamera
    ? await ImagePicker.requestCameraPermissionsAsync()
    : await ImagePicker.requestMediaLibraryPermissionsAsync();
  if (permission.granted || permission.status === 'granted' ||
      (!isCamera && permission.accessPrivileges === 'limited')) {
    return true;
  }

  const resource = isCamera ? 'камери' : 'фотобібліотеки';
  const retryHint = permission.canAskAgain
    ? 'Спробуйте ще раз або змініть доступ у налаштуваннях.'
    : 'Змініть доступ у налаштуваннях і поверніться до застосунку.';
  const openSettings = await confirmDialog({
    title: `Немає доступу до ${resource}`,
    message: `Щоб додати фото, дозвольте VanGo доступ до ${resource}. ${retryHint}`,
    confirmLabel: 'Відкрити налаштування',
  });
  if (openSettings) {
    try {
      await Linking.openSettings();
    } catch {
      infoDialog({ title: 'Не вдалося відкрити налаштування', message: 'Відкрийте налаштування пристрою та знайдіть VanGo, щоб змінити доступ.', tone: 'error' });
    }
  }
  return false;
}

import React, { useCallback, useRef, useState } from "react";
import {
  View,
  TouchableOpacity,
  Image,
  Modal,
  StyleSheet,
  ScrollView,
  Pressable,
  Text,
} from "react-native";
import { useToast } from "./Toast";
import * as ImagePicker from "expo-image-picker";
import { Ionicons } from "@expo/vector-icons";
import { colors } from "./Colors";
import { ensurePhotoPermission } from "../photoPermissions";
import { chooseDialog } from "./ConfirmDialog";

// variant="tile": одна плитка «Додати фото» з мініатюрами поруч (форма замовлення).
// required — підпис «обов'язково», error — текст помилки під полем.
// canRemove(uri) — false для фото, які прибрати не можна (уже збережені на сервері).
export default function PhotoPicker({
  photos,
  onChange,
  canRemove = () => true,
  maxCount = 10,
  variant = "buttons",
  label,
  required = false,
  error,
}) {
  // нормалізуємо у масив рядків-URL
  const list = Array.isArray(photos)
    ? photos.filter(Boolean)
    : photos
    ? [photos]
    : [];
  const [previewIndex, setPreviewIndex] = useState(null);
  const toast = useToast();
  const previewTouchStartRef = useRef(null);
  const closePreview = useCallback(() => setPreviewIndex(null), []);

  function handlePreviewTouchStart(event) {
    const touch = event.nativeEvent?.touches?.[0] || event.nativeEvent;
    previewTouchStartRef.current = {
      x: touch?.pageX || 0,
      y: touch?.pageY || 0,
      at: Date.now(),
    };
  }

  function handlePreviewTouchEnd(event) {
    const start = previewTouchStartRef.current;
    previewTouchStartRef.current = null;
    if (!start) return;
    const touch =
      event.nativeEvent?.changedTouches?.[0] ||
      event.nativeEvent?.touches?.[0] ||
      event.nativeEvent;
    const dx = (touch?.pageX || 0) - start.x;
    const dy = (touch?.pageY || 0) - start.y;
    const elapsed = Math.max(Date.now() - start.at, 1);
    const distance = Math.max(Math.abs(dx), Math.abs(dy));
    const velocity = distance / elapsed;
    if (distance > 45 || velocity > 0.35) {
      closePreview();
    }
  }

  const makeNextPhotos = (newUri) => {
    if (!newUri) return list;
    if (maxCount === 1) return [newUri];
    return [...list, newUri].slice(0, maxCount);
  };

  async function pickFromLibrary() {
    if (maxCount > 1 && list.length >= maxCount) {
      toast.show(`Максимум ${maxCount} фотографій`);
      return;
    }
    await pickPhoto('library');
  }

  async function takePhoto() {
    if (maxCount > 1 && list.length >= maxCount) {
      toast.show(`Максимум ${maxCount} фотографій`);
      return;
    }
    await pickPhoto('camera');
  }

  const pickingRef = useRef(false);

  async function pickPhoto(source) {
    if (pickingRef.current) return;
    pickingRef.current = true;
    try {
      if (!(await ensurePhotoPermission(source))) return;
      const options = { mediaTypes: ['images'], quality: 0.5 };
      const result = source === 'camera'
        ? await ImagePicker.launchCameraAsync(options)
        : await ImagePicker.launchImageLibraryAsync(options);
      const uri = result.assets?.[0]?.uri;
      if (!result.canceled && uri) onChange(makeNextPhotos(uri));
    } catch {
      toast.show('Не вдалося додати фото. Спробуйте ще раз.');
    } finally {
      pickingRef.current = false;
    }
  }

  async function chooseSource() {
    if (maxCount > 1 && list.length >= maxCount) {
      toast.show(`Максимум ${maxCount} фотографій`);
      return;
    }
    const source = await chooseDialog({
      title: "Додати фото",
      options: [
        { label: "Зробити фото", value: "camera", icon: "camera-outline" },
        { label: "Вибрати з галереї", value: "library", icon: "images-outline" },
      ],
    });
    if (source) await pickPhoto(source);
  }

  const preview = previewIndex !== null && list.length > 0 && (
    <Modal visible transparent onRequestClose={closePreview}>
      <View style={styles.modal}>
        <Image
          source={{ uri: list[previewIndex] }}
          style={styles.full}
          resizeMode="contain"
        />
        <View
          style={styles.swipeCloseLayer}
          onTouchStart={handlePreviewTouchStart}
          onTouchEnd={handlePreviewTouchEnd}
        />
        <TouchableOpacity style={styles.close} onPress={closePreview} accessibilityLabel="Закрити">
          <Ionicons name="close" size={32} color="#fff" />
        </TouchableOpacity>
        {previewIndex !== null && canRemove(list[previewIndex]) ? (
          <TouchableOpacity
            style={styles.delete}
            accessibilityLabel="Видалити фото"
            onPress={() => {
              onChange(list.filter((_, idx) => idx !== previewIndex));
              closePreview();
            }}
          >
            <Ionicons name="trash" size={32} color="#fff" />
          </TouchableOpacity>
        ) : null}
      </View>
    </Modal>
  );

  if (variant === "tile") {
    const canAddMore = maxCount <= 1 || list.length < maxCount;
    return (
      <View>
        {label ? (
          <Text style={styles.tileLabel}>
            {label}
            {required ? <Text style={styles.tileRequired}> · обов'язково</Text> : null}
          </Text>
        ) : null}
        <View style={styles.tileGrid}>
          {list.map((p, i) => (
            <TouchableOpacity
              key={`${p}-${i}`}
              onPress={() => setPreviewIndex(i)}
              accessibilityLabel={`Фото ${i + 1}`}
            >
              <Image source={{ uri: p }} style={styles.tileThumb} />
            </TouchableOpacity>
          ))}
          {canAddMore && (
            <Pressable
              onPress={chooseSource}
              accessibilityRole="button"
              accessibilityLabel="Додати фото"
              style={({ pressed }) => [
                styles.tile,
                list.length === 0 && styles.tileWide,
                error && styles.tileError,
                pressed && styles.actionPressed,
              ]}
            >
              <Ionicons name="camera-outline" size={24} color={error ? "#C62828" : colors.green} />
              <Text style={[styles.tileText, error && { color: "#C62828" }]}>
                {list.length === 0 ? "Додати фото" : maxCount <= 1 ? "Замінити" : "Ще фото"}
              </Text>
            </Pressable>
          )}
        </View>
        {error ? <Text style={styles.tileErrorText}>{error}</Text> : null}
        {preview}
      </View>
    );
  }

  return (
    <View style={styles.container}>
      <View style={styles.row}>
        <Pressable
          onPress={takePhoto}
          style={({ pressed }) => [
            styles.action,
            pressed && styles.actionPressed,
          ]}
        >
          <Text style={styles.actionText}>Фото</Text>
        </Pressable>
        <Pressable
          onPress={pickFromLibrary}
          style={({ pressed }) => [
            styles.action,
            pressed && styles.actionPressed,
          ]}
        >
          <Text style={styles.actionText}>Галерея</Text>
        </Pressable>
      </View>
      {list.length > 0 && (
        <ScrollView horizontal style={{ marginTop: 8 }}>
          {list.map((p, i) => (
            <TouchableOpacity key={i} onPress={() => setPreviewIndex(i)}>
              <Image source={{ uri: p }} style={styles.thumbnail} />
            </TouchableOpacity>
          ))}
        </ScrollView>
      )}
      {preview}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { alignItems: "center" },
  row: { flexDirection: "row", gap: 8, width: "100%" },
  action: {
    flex: 1,
    alignItems: "center",
    paddingVertical: 14,
    borderWidth: 1,
    borderColor: colors.gray300,
    borderRadius: 12,
    backgroundColor: "#fff",
  },
  actionPressed: { backgroundColor: "#F3F4F6" },
  actionText: { fontWeight: "600", color: colors.text },
  thumbnail: { width: 100, height: 100, marginRight: 8 },
  tileLabel: { fontSize: 14, fontWeight: "600", color: colors.text, marginBottom: 8 },
  tileRequired: { fontWeight: "400", color: colors.gray600 },
  tileGrid: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  tileThumb: { width: 84, height: 84, borderRadius: 12 },
  tile: {
    width: 84,
    height: 84,
    borderRadius: 12,
    borderWidth: 1.5,
    borderStyle: "dashed",
    borderColor: colors.green,
    backgroundColor: "#F0FDF4",
    alignItems: "center",
    justifyContent: "center",
    gap: 4,
  },
  tileWide: { width: "100%", height: 96 },
  tileError: { borderColor: "#C62828", backgroundColor: "#FEF2F2" },
  tileText: { fontSize: 14, fontWeight: "600", color: colors.green },
  tileErrorText: { marginTop: 6, fontSize: 13, color: "#C62828" },
  modal: {
    flex: 1,
    backgroundColor: "black",
    justifyContent: "center",
    alignItems: "center",
  },
  full: { width: "100%", height: "100%" },
  swipeCloseLayer: {
    ...StyleSheet.absoluteFillObject,
    zIndex: 1,
  },
  close: { position: "absolute", top: 40, right: 20, zIndex: 2 },
  delete: { position: "absolute", top: 40, left: 20, zIndex: 2 },
});

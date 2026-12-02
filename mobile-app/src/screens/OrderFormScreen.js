import { useRouteDistance } from "../useRouteDistance";
import RouteDistanceNotice from "../components/RouteDistanceNotice";
import React, { useEffect, useRef, useState } from "react";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import {
  View,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  TouchableWithoutFeedback,
  Keyboard,
  BackHandler,
} from "react-native";
import { Marker } from "react-native-maps";
import { KeyboardAwareScrollView } from "react-native-keyboard-aware-scroll-view";
import { Ionicons } from "@expo/vector-icons";
import AsyncStorage from "../personalStorage";
import * as Location from "expo-location";

import AppText from "../components/AppText";
import AppInput from "../components/AppInput";
import AppButton from "../components/AppButton";
import DateInput from "../components/DateInput";
import TimeInput from "../components/TimeInput";
import AddressSearchInput from "../components/AddressSearchInput";
import { colors } from "../components/Colors";
import { GOOGLE_PLACES_API_KEY } from "../config";
import PhotoPicker from "../components/PhotoPicker";
import OptionSwitch from "../components/OptionSwitch";
import CheckBox from "../components/CheckBox";
import { apiFetch, HOST_URL } from "../api";
import { useAuth } from "../AuthContext";
import { useToast } from "../components/Toast";
import { formatPointAddress } from "../addressFormat";
import { confirmDialog, infoDialog } from "../components/ConfirmDialog";
import { loadErrorMessage } from "../loadError";
import AppMap from "../components/AppMap";
import StatusChip from "../components/StatusChip";
import { emitOrderChange } from "../orderChangeEvents";
import { orderDisplayNumber } from "../format";
import {
  ORDER_TYPE_LOCAL,
  ORDER_TYPE_LONG_DISTANCE,
  TIMING_ASAP,
  TIMING_WITHIN_1_HOUR,
  TIMING_SCHEDULED,
  buildDefaultSchedule,
  buildOrderFormData,
  computeCargoVolume,
  getScheduleError,
  isIntraCityRoute,
  isLongDistanceByDistance,
  isSavedPhoto,
  moveWindowToDate,
  orderToFormState,
  parseLocaleNumber,
  resolveOrderType,
  sameCityLocalHint,
} from "../orderForm";

const LOCATION_STORAGE_KEYS = ["userLocation", "location"];
const CREATE_STEPS = ["Маршрут", "Вантаж", "Час і ціна"];
const LOCAL_ORDER_HINT_TEXT =
  "\u0412\u043e\u0434\u0456\u0457 \u0437\u0430\u043f\u0440\u043e\u043f\u043e\u043d\u0443\u044e\u0442\u044c \u0446\u0456\u043d\u0443 \u0442\u0430 \u0443\u043c\u043e\u0432\u0438";
const LOCAL_DISTANCE_HINT_TEXT =
  "\u041c\u0456\u0441\u0446\u0435\u0432\u0456 \u0437\u0430\u043c\u043e\u0432\u043b\u0435\u043d\u043d\u044f \u043d\u0430\u0439\u043a\u0440\u0430\u0449\u0435 \u043f\u0456\u0434\u0445\u043e\u0434\u044f\u0442\u044c \u0434\u043b\u044f \u043c\u0456\u0441\u0442\u0430 \u0442\u0430 \u043f\u0435\u0440\u0435\u0434\u043c\u0456\u0441\u0442\u044c";
const LOCAL_PRICE_HINT_TEXT =
  "\u0412\u043e\u0434\u0456\u0457 \u043d\u0430\u0434\u0456\u0448\u043b\u044e\u0442\u044c \u043f\u0440\u043e\u043f\u043e\u0437\u0438\u0446\u0456\u0457 \u0437 \u043f\u043e\u0433\u043e\u0434\u0438\u043d\u043d\u043e\u044e \u043e\u043f\u043b\u0430\u0442\u043e\u044e";
const FREE_DATE_TITLE = "\u0412\u0456\u043b\u044c\u043d\u0430 \u0434\u0430\u0442\u0430";
const FREE_DATE_INFO_TEXT =
  "\u042f\u043a\u0449\u043e \u0434\u0430\u0442\u0430 \u0440\u043e\u0437\u0432\u0430\u043d\u0442\u0430\u0436\u0435\u043d\u043d\u044f \u0432\u0456\u043b\u044c\u043d\u0430, \u0437\u0430\u043c\u043e\u0432\u043b\u0435\u043d\u043d\u044f \u0431\u0443\u0434\u0435 \u0430\u043a\u0442\u0443\u0430\u043b\u044c\u043d\u0438\u043c 7 \u0434\u043d\u0456\u0432 \u0456 \u043f\u043e\u043a\u0430\u0437\u0443\u0432\u0430\u0442\u0438\u043c\u0435\u0442\u044c\u0441\u044f \u0432\u043e\u0434\u0456\u044f\u043c \u0443 \u0432\u0438\u0431\u0440\u0430\u043d\u043e\u043c\u0443 \u043c\u0456\u0441\u0442\u0456 \u0437\u0430\u0432\u0430\u043d\u0442\u0430\u0436\u0435\u043d\u043d\u044f.";
const FREE_DATE_INLINE_TEXT =
  "\u041f\u043e\u043b\u044f \u0437\u0430\u0432\u0430\u043d\u0442\u0430\u0436\u0435\u043d\u043d\u044f \u0442\u0430 \u0440\u043e\u0437\u0432\u0430\u043d\u0442\u0430\u0436\u0435\u043d\u043d\u044f \u043c\u043e\u0436\u043d\u0430 \u043d\u0435 \u0437\u0430\u043f\u043e\u0432\u043d\u044e\u0432\u0430\u0442\u0438.\n\u0417\u0430\u043c\u043e\u0432\u043b\u0435\u043d\u043d\u044f \u0431\u0443\u0434\u0435 \u0430\u043a\u0442\u0438\u0432\u043d\u0438\u043c 7 \u0434\u043d\u0456\u0432.";

function normalizeLocationCoords(value) {
  if (!value) return null;
  try {
    const parsed = typeof value === "string" ? JSON.parse(value) : value;
    const latitude = Number(parsed?.latitude);
    const longitude = Number(parsed?.longitude);
    if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) return null;
    return { latitude, longitude };
  } catch {
    return null;
  }
}

async function getCachedLocationCoords() {
  for (const key of LOCATION_STORAGE_KEYS) {
    const stored = await AsyncStorage.getItem(key);
    const coords = normalizeLocationCoords(stored);
    if (coords) return coords;
  }
  return null;
}

async function storeLocationCoords(coords) {
  const value = JSON.stringify(coords);
  await Promise.all(
    LOCATION_STORAGE_KEYS.map((key) => AsyncStorage.setItem(key, value))
  );
}


// One form for both flows. mode="create": type choice, POST, reset; mode="edit":
// prefilled from `order`, PATCH, back to where the customer came from.
export default function OrderFormScreen({ navigation, mode = "create", order = null }) {
  const isEdit = mode === "edit";
  const { token } = useAuth();
  const toast = useToast();
  const insets = useSafeAreaInsets();
  const [initial] = useState(() => (isEdit ? orderToFormState(order, HOST_URL) : null));
  const defaults = buildDefaultSchedule();

  const [selectedOrderType, setSelectedOrderType] = useState(initial?.selectedOrderType ?? null);
  const [localTiming, setLocalTiming] = useState(initial?.localTiming ?? TIMING_ASAP);
  const [step, setStep] = useState(1);
  const [showErrors, setShowErrors] = useState(false);
  // Guards against a second request while the first (with photo upload) is still running.
  const [submitting, setSubmitting] = useState(false);
  const submittingRef = useRef(false);
  const scrollRef = useRef(null);
  const [pickupQuery, setPickupQuery] = useState(() => (initial?.pickup ? formatPointAddress(initial.pickup) || initial.pickup.text || "" : ""));
  const [pickup, setPickup] = useState(initial?.pickup ?? null);
  const [dropoffQuery, setDropoffQuery] = useState(() => (initial?.dropoff ? formatPointAddress(initial.dropoff) || initial.dropoff.text || "" : ""));
  const [dropoff, setDropoff] = useState(initial?.dropoff ?? null);
  const [cargoLength, setCargoLength] = useState(initial?.cargoLength ?? "");
  const [cargoWidth, setCargoWidth] = useState(initial?.cargoWidth ?? "");
  const [cargoHeight, setCargoHeight] = useState(initial?.cargoHeight ?? "");
  const [cargoWeight, setCargoWeight] = useState(initial?.cargoWeight ?? "");
  const [cargoVolume, setCargoVolume] = useState("0");
  const { distance, error: routeError, loading: routeLoading, retry: retryRoute } = useRouteDistance(
    pickup,
    dropoff,
    isEdit ? { pickup: initial.pickup, dropoff: initial.dropoff, distance: order?.distance } : null,
    token
  );
  const [loadHelp, setLoadHelp] = useState(initial?.loadHelp ?? false);
  const [unloadHelp, setUnloadHelp] = useState(initial?.unloadHelp ?? false);
  const [freeDate, setFreeDate] = useState(initial?.freeDate ?? false);
  const [payment, setPayment] = useState(initial?.payment ?? "cash");
  const [loadFrom, setLoadFrom] = useState(initial?.loadFrom ?? defaults.loadFrom);
  const [loadTo, setLoadTo] = useState(initial?.loadTo ?? defaults.loadTo);
  const [unloadFrom, setUnloadFrom] = useState(initial?.unloadFrom ?? defaults.unloadFrom);
  const [unloadTo, setUnloadTo] = useState(initial?.unloadTo ?? defaults.unloadTo);
  const [photos, setPhotos] = useState(initial?.photos ?? []);
  const [description, setDescription] = useState(initial?.description ?? "");
  const [systemPrice, setSystemPrice] = useState(initial?.systemPrice ?? null);
  const [agreedPrice, setAgreedPrice] = useState(initial?.agreedPrice ?? false);
  const [currentLocation, setCurrentLocation] = useState(null);
  const isSameCityRoute = isIntraCityRoute(pickup?.city, dropoff?.city);
  const isForcedLongDistance = isLongDistanceByDistance(distance);
  const effectiveOrderType = resolveOrderType({
    selectedOrderType,
    pickupCity: pickup?.city,
    dropoffCity: dropoff?.city,
    distance,
  });
  const isLocalSelected = effectiveOrderType === ORDER_TYPE_LOCAL;
  // The customer asked for a long-distance order, but both addresses are in
  // the same city, so it is created as local (same rule on the server).
  const isLongDistanceDowngradedToLocal =
    selectedOrderType === ORDER_TYPE_LONG_DISTANCE && isLocalSelected && isSameCityRoute;
  const isLocalQuickOrder =
    isLocalSelected && localTiming !== TIMING_SCHEDULED;
  const isEffectiveLocalOrder = isLocalSelected;

  useEffect(() => {
    let mounted = true;

    async function loadCurrentLocation() {
      try {
        const cached = await getCachedLocationCoords();
        if (cached && mounted) {
          setCurrentLocation(cached);
        }

        const { status } = await Location.getForegroundPermissionsAsync();
        if (status !== "granted") return;

        const loc = await Location.getCurrentPositionAsync({});
        const coords = normalizeLocationCoords({
          latitude: loc?.coords?.latitude,
          longitude: loc?.coords?.longitude,
        });
        if (!coords || !mounted) return;

        await storeLocationCoords(coords);
        if (mounted) {
          setCurrentLocation(coords);
        }
      } catch {
        // The map screen will fall back to cached coords or the default region.
      }
    }

    loadCurrentLocation();
    return () => {
      mounted = false;
    };
  }, []);



  useEffect(() => {
    setCargoVolume(computeCargoVolume(cargoLength, cargoWidth, cargoHeight));
  }, [cargoLength, cargoWidth, cargoHeight]);

  useEffect(() => {
    if (!selectedOrderType) return undefined;
    const subscription = BackHandler.addEventListener("hardwareBackPress", () => {
      if (typeof navigation?.isFocused === "function" && !navigation.isFocused()) return false;
      if (step > 1) {
        goToStep(step - 1);
      } else if (isEdit) {
        return false; // default back: leave the edit screen
      } else {
        setSelectedOrderType(null);
      }
      return true;
    });
    return () => subscription.remove();
  }, [selectedOrderType, step, navigation, isEdit]);

  function goToStep(nextStep, withErrors = false) {
    setShowErrors(withErrors);
    setStep(nextStep);
    scrollRef.current?.scrollTo?.({ x: 0, y: 0, animated: false });
  }

  function getRouteError() {
    if (!pickup || !dropoff) return "Оберіть обидві адреси зі списку підказок або на мапі";
    return "";
  }

  function getCargoErrors() {
    return {
      description: description.trim() ? "" : "Опишіть, що потрібно перевезти",
      // Saved photos cannot be removed in edit, so only new orders can end up without one.
      photos:
        !isEdit && (!photos || photos.length === 0)
          ? "Додайте хоча б одне фото, щоб продовжити"
          : photos.length > 10
          ? "Максимум 10 фото"
          : "",
    };
  }

  function goNext() {
    if (step === 1 && getRouteError()) {
      setShowErrors(true);
      return;
    }
    if (step === 2) {
      const errors = getCargoErrors();
      if (errors.description || errors.photos) {
        setShowErrors(true);
        return;
      }
    }
    if (step < CREATE_STEPS.length) {
      goToStep(step + 1);
      return;
    }
    confirmSubmit();
  }

  function resetForm() {
    const defaults = buildDefaultSchedule();
    setSelectedOrderType(null);
    setLocalTiming(TIMING_ASAP);
    setStep(1);
    setShowErrors(false);
    setPickupQuery("");
    setPickup(null);
    setDropoffQuery("");
    setDropoff(null);
    setLoadFrom(defaults.loadFrom);
    setLoadTo(defaults.loadTo);
    setUnloadFrom(defaults.unloadFrom);
    setUnloadTo(defaults.unloadTo);
    setLoadHelp(false);
    setUnloadHelp(false);
    setFreeDate(false);
    setPayment("cash");
    setDescription("");
    setPhotos([]);
    setSystemPrice(null);
    setAgreedPrice(false);
    setCargoLength("");
    setCargoWidth("");
    setCargoHeight("");
    setCargoWeight("");
    setCargoVolume("0");
  }

  // The same explanation is already shown inline under the checkbox, so ticking it
  // does not pop a window; the info button opens it on demand.
  function handleFreeDateChange(value) {
    setFreeDate(value);
    // A saved free-date order stores a seven-day window; unticking needs real dates.
    if (!value && isEdit && order?.freeDate) {
      const fresh = buildDefaultSchedule();
      setLoadFrom(fresh.loadFrom);
      setLoadTo(fresh.loadTo);
      setUnloadFrom(fresh.unloadFrom);
      setUnloadTo(fresh.unloadTo);
    }
  }

  function showFreeDateInfo() {
    infoDialog({ title: FREE_DATE_TITLE, message: FREE_DATE_INFO_TEXT });
  }

  async function submit() {
    if (submittingRef.current) return;
    submittingRef.current = true;
    setSubmitting(true);
    try {
      const fd = buildOrderFormData(
        {
          effectiveOrderType, localTiming, pickup, dropoff, description,
          cargoLength, cargoWidth, cargoHeight, cargoWeight, cargoVolume, distance,
          freeDate, loadFrom, loadTo, unloadFrom, unloadTo,
          loadHelp, unloadHelp, payment, systemPrice, agreedPrice, photos,
        },
        { mode, originalOrder: order }
      );

      if (isEdit) {
        await apiFetch(`/orders/${order.id}`, {
          method: "PATCH",
          headers: { Authorization: `Bearer ${token}` },
          body: fd,
        });
        toast.show("Зміни збережено");
        // The order screen and the list listen for this and reload.
        emitOrderChange({ orderId: order.id });
        navigation.goBack();
        return;
      }

      await apiFetch("/orders", {
        method: "POST",
        headers: { Authorization: `Bearer ${token}` },
        body: fd,
      });
      resetForm();
      toast.show("Замовлення розміщено. Водії вже бачать його");
      navigation.navigate("MyOrders");
    } catch (err) {
      console.log(err);
      // Keep the form filled so the customer can retry without re-entering anything.
      infoDialog({
        title: isEdit ? "Не вдалося зберегти зміни" : "Не вдалося розмістити замовлення",
        message: loadErrorMessage(err, "Перевірте інтернет і спробуйте ще раз."),
        buttonLabel: "Зрозуміло",
        tone: "error",
      });
    } finally {
      submittingRef.current = false;
      setSubmitting(false);
    }
  }

  async function confirmSubmit() {
    if (submittingRef.current) return;
    if (!selectedOrderType) {
      toast.show("Оберіть тип перевезення");
      return;
    }
    if (getRouteError()) {
      goToStep(1, true);
      return;
    }
    if (getCargoErrors().description || getCargoErrors().photos) {
      goToStep(2, true);
      return;
    }
    if (!isEffectiveLocalOrder && !agreedPrice && parseLocaleNumber(systemPrice) <= 0) {
      toast.show("Потрібно вказати ціну");
      return;
    }
    const scheduleError = getScheduleError({
      freeDate, isLocalQuickOrder, loadFrom, loadTo, unloadFrom, unloadTo,
    });
    if (scheduleError) {
      toast.show(scheduleError);
      return;
    }

    const ok = await confirmDialog(
      isEdit
        ? {
            title: "Зберегти зміни в замовленні?",
            message: "Водії побачать оновлені дані.",
            confirmLabel: "Зберегти",
          }
        : {
            title: "Розмістити замовлення?",
            message: "Водії побачать його й зможуть запропонувати свою участь.",
            confirmLabel: "Розмістити",
          }
    );
    if (ok) submit();
  }

  function chooseOrderType(type) {
    setSelectedOrderType(type);
    setStep(1);
    setShowErrors(false);
    if (type === ORDER_TYPE_LOCAL) {
      setLocalTiming(TIMING_ASAP);
    }
  }

  function renderChoiceBullet(text) {
    return (
      <View style={styles.choiceBulletRow}>
        <AppText style={styles.choiceBulletMarker}>{"\u2022"}</AppText>
        <AppText style={styles.choiceCardText}>{text}</AppText>
      </View>
    );
  }

  if (!isEdit && !selectedOrderType) {
    return (
      <ScrollView contentContainerStyle={styles.container}>
        <AppText style={styles.choiceTitle}>{"\u042f\u043a\u0435 \u043f\u0435\u0440\u0435\u0432\u0435\u0437\u0435\u043d\u043d\u044f \u043f\u043e\u0442\u0440\u0456\u0431\u043d\u0435?"}</AppText>
        <AppText style={styles.choiceSubtitle}>
          {"\u041e\u0431\u0435\u0440\u0456\u0442\u044c \u0444\u043e\u0440\u043c\u0430\u0442, \u0449\u043e\u0431 \u043c\u0438 \u043f\u043e\u043a\u0430\u0437\u0430\u043b\u0438 \u043f\u043e\u0442\u0440\u0456\u0431\u043d\u0456 \u043f\u043e\u043b\u044f."}
        </AppText>

        <TouchableOpacity
          style={styles.choiceCard}
          activeOpacity={0.85}
          onPress={() => chooseOrderType(ORDER_TYPE_LOCAL)}
        >
          <View style={styles.choiceIcon}>
            <Ionicons name="time-outline" size={24} color={colors.green} />
          </View>
          <AppText style={styles.choiceCardTitle}>{"\u041c\u0456\u0441\u0446\u0435\u0432\u0435 \u043f\u0435\u0440\u0435\u0432\u0435\u0437\u0435\u043d\u043d\u044f"}</AppText>
          {renderChoiceBullet(LOCAL_ORDER_HINT_TEXT)}
          {renderChoiceBullet("\u041c\u0456\u0441\u0442\u043e \u0442\u0430 \u043f\u0435\u0440\u0435\u0434\u043c\u0456\u0441\u0442\u044f")}
          {renderChoiceBullet("\u041f\u043e\u0433\u043e\u0434\u0438\u043d\u043d\u0430 \u043e\u043f\u043b\u0430\u0442\u0430")}
        </TouchableOpacity>

        <TouchableOpacity
          style={styles.choiceCard}
          activeOpacity={0.85}
          onPress={() => chooseOrderType(ORDER_TYPE_LONG_DISTANCE)}
        >
          <View style={[styles.choiceIcon, styles.choiceIconOrange]}>
            <Ionicons name="trail-sign-outline" size={24} color={colors.orange} />
          </View>
          <AppText style={styles.choiceCardTitle}>{"\u0414\u0430\u043b\u0435\u043a\u0435 \u043f\u0435\u0440\u0435\u0432\u0435\u0437\u0435\u043d\u043d\u044f"}</AppText>
          {renderChoiceBullet(
            "\u0412\u0438 \u043f\u0440\u043e\u043f\u043e\u043d\u0443\u0454\u0442\u0435 \u0446\u0456\u043d\u0443 \u0430\u0431\u043e \u043e\u0431\u0438\u0440\u0430\u0454\u0442\u0435 \u00ab\u0414\u043e\u0433\u043e\u0432\u0456\u0440\u043d\u0430\u00bb"
          )}
          {renderChoiceBullet("\u0414\u043b\u044f \u043c\u0430\u0440\u0448\u0440\u0443\u0442\u0456\u0432 \u043f\u043e\u0437\u0430 \u043c\u0456\u0441\u0442\u043e\u043c")}
        </TouchableOpacity>
      </ScrollView>
    );
  }

  const routeErrorText = showErrors ? getRouteError() : "";
  const cargoErrors = showErrors ? getCargoErrors() : { description: "", photos: "" };
  const volumeValue = parseLocaleNumber(cargoVolume);
  // Do not show an old distance next to a route error: it contradicts it.
  const distanceText =
    !routeError && distance !== null && Number.isFinite(Number(distance))
      ? `≈ ${Math.round(Number(distance))} км дорогою`
      : routeLoading
      ? "Розраховуємо відстань…"
      : "";
  const routeRegion = buildRouteRegion(pickup, dropoff);
  const nextLabel = submitting
    ? isEdit ? "Зберігаємо…" : "Розміщуємо…"
    : step === 1 ? "Далі: вантаж"
    : step === 2 ? "Далі: час і ціна"
    : isEdit ? "Зберегти зміни" : "Створити замовлення";

  return (
    <View style={[styles.screen, isEdit && { paddingTop: insets.top }]}>
      {isEdit ? (
        <View style={styles.editBar}>
          <TouchableOpacity
            onPress={() => navigation.goBack()}
            style={styles.editBack}
            accessibilityRole="button"
            accessibilityLabel="Назад"
          >
            <Ionicons name="arrow-back" size={24} color={colors.text} />
          </TouchableOpacity>
          <AppText style={styles.editTitle} accessibilityRole="header">
            Редагування замовлення № {orderDisplayNumber(order)}
          </AppText>
          <View style={styles.editBack} />
        </View>
      ) : null}
    <KeyboardAwareScrollView
      innerRef={(ref) => {
        scrollRef.current = ref;
      }}
      keyboardShouldPersistTaps="handled"
      extraScrollHeight={80}
      enableOnAndroid
      showsVerticalScrollIndicator={false}
    >
      <TouchableWithoutFeedback onPress={Keyboard.dismiss}>
        <ScrollView
          contentContainerStyle={styles.container}
          keyboardShouldPersistTaps="handled"
          nestedScrollEnabled
        >
          <View style={styles.stepHeader}>
            {isEdit && step === 1 ? (
              <View />
            ) : (
              <TouchableOpacity
                onPress={() => (step > 1 ? goToStep(step - 1) : setSelectedOrderType(null))}
                hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                accessibilityRole="button"
                style={styles.stepBack}
              >
                <Ionicons name="chevron-back" size={20} color={colors.green} />
                <AppText style={styles.stepBackText}>
                  {step > 1 ? CREATE_STEPS[step - 2] : "Тип перевезення"}
                </AppText>
              </TouchableOpacity>
            )}
            <AppText style={styles.stepCounter}>
              {step} з {CREATE_STEPS.length}
            </AppText>
          </View>
          <View style={styles.stepBar} accessibilityLabel={`Крок ${step} з ${CREATE_STEPS.length}: ${CREATE_STEPS[step - 1]}`}>
            {CREATE_STEPS.map((title, index) => (
              // In edit every step already has data, so the customer can jump straight to it.
              <TouchableOpacity
                key={title}
                style={styles.stepItem}
                disabled={!isEdit}
                onPress={() => goToStep(index + 1)}
                accessibilityRole={isEdit ? "tab" : undefined}
                accessibilityState={isEdit ? { selected: index === step - 1 } : undefined}
              >
                <View style={[styles.stepTrack, (isEdit ? index === step - 1 : index < step) && styles.stepTrackDone]} />
                <AppText style={[styles.stepTitle, index === step - 1 && styles.stepTitleCurrent]}>
                  {title}
                </AppText>
              </TouchableOpacity>
            ))}
          </View>

          {step === 1 && (
            <>
          <View style={styles.selectedTypeHeader}>
            <View>
              <AppText style={styles.selectedTypeEyebrow}>{"Тип замовлення"}</AppText>
              <AppText style={styles.selectedTypeTitle}>
                {isLocalSelected
                  ? "Місцеве перевезення"
                  : "Далеке перевезення"}
              </AppText>
            </View>
            {!isEdit ? (
              <TouchableOpacity
                style={styles.changeTypeButton}
                onPress={() => setSelectedOrderType(null)}
              >
                <AppText style={styles.changeTypeText}>{"Змінити"}</AppText>
              </TouchableOpacity>
            ) : null}
          </View>

          <AppText style={styles.fieldLabel}>Звідки</AppText>
          <AddressSearchInput
            placeholder="Адреса завантаження"
            value={pickupQuery}
            onChangeText={(text) => {
              setPickupQuery(text);
              setPickup((current) => current && text === formatPointAddress(current) ? current : null);
            }}
            onSelect={(point) => {
              setPickup(point);
              setPickupQuery(formatPointAddress(point));
            }}
            navigation={navigation}
            lat={pickup?.lat}
            lon={pickup?.lon}
            currentLocation={currentLocation}
            provider="google"
            googleApiKey={GOOGLE_PLACES_API_KEY}
            suggestionStyles={{
              box: styles.suggestionsBoxWrapper,
              item: styles.suggestionItem,
              main: styles.suggestionMain,
              sub: styles.suggestionSub,
            }}
          />

          <AppText style={styles.fieldLabel}>Куди</AppText>
          <AddressSearchInput
            placeholder="Адреса доставки"
            value={dropoffQuery}
            onChangeText={(text) => {
              setDropoffQuery(text);
              setDropoff((current) => current && text === formatPointAddress(current) ? current : null);
            }}
            onSelect={(point) => {
              setDropoff(point);
              setDropoffQuery(formatPointAddress(point));
            }}
            navigation={navigation}
            lat={dropoff?.lat}
            lon={dropoff?.lon}
            currentLocation={currentLocation}
            provider="google"
            googleApiKey={GOOGLE_PLACES_API_KEY}
            suggestionStyles={{
              box: styles.suggestionsBoxWrapper,
              item: styles.suggestionItem,
              main: styles.suggestionMain,
              sub: styles.suggestionSub,
            }}
          />
          {routeErrorText ? <AppText style={styles.fieldError}>{routeErrorText}</AppText> : null}

          {routeRegion && (
            <View style={styles.routeCard}>
              <View style={styles.routeMap} pointerEvents="none">
                <AppMap
                  key={`${routeRegion.latitude}:${routeRegion.longitude}:${routeRegion.latitudeDelta}`}
                  style={{ flex: 1 }}
                  initialRegion={routeRegion}
                  showMyLocationButton={false}
                  scrollEnabled={false}
                  zoomEnabled={false}
                  rotateEnabled={false}
                  pitchEnabled={false}
                >
                  <Marker
                    coordinate={{ latitude: Number(pickup.lat), longitude: Number(pickup.lon) }}
                    pinColor={colors.green}
                  />
                  <Marker
                    coordinate={{ latitude: Number(dropoff.lat), longitude: Number(dropoff.lon) }}
                    pinColor={colors.orange}
                  />
                </AppMap>
              </View>
              <View style={styles.routeSummaryRow}>
                <AppText style={styles.routeDistance}>{distanceText || (routeError ? "Відстань не розраховано" : "Відстань уточнюється")}</AppText>
                <StatusChip
                  label={isLocalSelected ? "Місцеве перевезення" : "Далеке перевезення"}
                  tone="progress"
                />
              </View>
              {isForcedLongDistance ? (
                <AppText style={styles.routeHint}>
                  {"Маршрут понад 70 км, тому замовлення буде оформлене як далеке: ціну пропонуєте ви або обираєте «Договірна»."}
                </AppText>
              ) : isLongDistanceDowngradedToLocal ? (
                <AppText style={styles.routeHint}>{sameCityLocalHint(pickup?.city)}</AppText>
              ) : isLocalSelected ? (
                <AppText style={styles.routeHint}>{LOCAL_DISTANCE_HINT_TEXT}</AppText>
              ) : null}
            </View>
          )}
          <RouteDistanceNotice error={routeError} loading={false} onRetry={retryRoute} />
            </>
          )}

          {step === 2 && (
            <>
          <AppText style={[styles.fieldLabel, styles.fieldLabelFirst]}>Що веземо</AppText>
          <AppInput
            value={description}
            onChangeText={setDescription}
            multiline
            numberOfLines={3}
            placeholder="Наприклад: диван і дві коробки"
            style={[styles.descriptionInput, cargoErrors.description ? styles.inputError : null]}
          />
          {cargoErrors.description ? (
            <AppText style={styles.fieldError}>{cargoErrors.description}</AppText>
          ) : null}

          <AppText style={styles.fieldLabel}>
            Габарити <AppText style={styles.optionalText}>· необов'язково</AppText>
          </AppText>
          <View style={styles.dimsRow}>
            <UnitInput value={cargoLength} onChangeText={setCargoLength} placeholder="Довжина" unit="м" />
            <UnitInput value={cargoWidth} onChangeText={setCargoWidth} placeholder="Ширина" unit="м" />
            <UnitInput value={cargoHeight} onChangeText={setCargoHeight} placeholder="Висота" unit="м" />
          </View>
          <View style={styles.dimsHintRow}>
            <AppText style={styles.hintText}>Довжина × ширина × висота</AppText>
            {volumeValue > 0 ? (
              <AppText style={styles.hintText}>{String(cargoVolume).replace(".", ",")} м³</AppText>
            ) : null}
          </View>

          <AppText style={styles.fieldLabel}>
            Вага <AppText style={styles.optionalText}>· необов'язково</AppText>
          </AppText>
          <UnitInput
            value={cargoWeight}
            onChangeText={setCargoWeight}
            placeholder="Вага вантажу"
            unit="кг"
            style={styles.weightInput}
          />

          <View style={styles.photoBlock}>
            <PhotoPicker
              variant="tile"
              label="Фото вантажу"
              photos={photos}
              onChange={setPhotos}
              canRemove={isEdit ? (uri) => !isSavedPhoto(uri) : undefined}
              required={!isEdit}
              error={cargoErrors.photos}
            />
          </View>

          <AppText style={styles.fieldLabel}>Допомога з вантажем</AppText>
          <View style={styles.serviceRow}>
            <CheckBox
              value={loadHelp}
              onChange={setLoadHelp}
              label="Завантаження"
            />
            <CheckBox
              value={unloadHelp}
              onChange={setUnloadHelp}
              label="Розвантаження"
            />
          </View>
            </>
          )}

          {step === 3 && (
            <>
          {isLocalSelected && (
            <>
              <AppText style={[styles.fieldLabel, styles.fieldLabelFirst]}>{"Коли потрібне авто"}</AppText>
              <OptionSwitch
                style={styles.timingSwitch}
                options={[
                  { label: "Якнайшвидше", value: TIMING_ASAP },
                  { label: "До 1 год", value: TIMING_WITHIN_1_HOUR },
                  { label: "Запланувати", value: TIMING_SCHEDULED },
                ]}
                value={localTiming}
                onChange={(value) => {
                  setLocalTiming(value);
                  if (value !== TIMING_SCHEDULED) {
                    setFreeDate(false);
                  }
                }}
              />
            </>
          )}

          {!isLocalQuickOrder && (
          <View style={styles.freeDateBox}>
            <View style={styles.freeDateHeader}>
              <CheckBox
                value={freeDate}
                onChange={handleFreeDateChange}
                label="Вільна дата"
              />
              <TouchableOpacity
                style={styles.freeDateInfoButton}
                onPress={showFreeDateInfo}
                accessibilityRole="button"
                accessibilityLabel="Інформація про вільну дату"
                hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
              >
                <Ionicons name="information-circle-outline" size={22} color={colors.green} />
              </TouchableOpacity>
            </View>
            {freeDate && (
              <AppText style={styles.freeDateHint}>
                {FREE_DATE_INLINE_TEXT}
              </AppText>
            )}
          </View>
          )}

          {!freeDate && !isLocalQuickOrder && (
            <>
              <AppText style={styles.fieldLabel}>Завантаження</AppText>
              <DateInput
                value={loadFrom}
                onChange={(date) => {
                  const next = moveWindowToDate(loadFrom, loadTo, date);
                  setLoadFrom(next.from);
                  setLoadTo(next.to);
                }}
                style={{ marginTop: 0, marginBottom: 12 }}
                placeholder="DD.MM.YYYY"
              />
              <View style={styles.timeRow}>
                <AppText style={styles.timeSep}>з</AppText>
                <TimeInput
                  value={loadFrom}
                  onChange={setLoadFrom}
                  style={{ flex: 1 }}
                  placeholder="09:00"
                />
                <AppText style={styles.timeSep}>до</AppText>
                <TimeInput
                  value={loadTo}
                  onChange={setLoadTo}
                  style={{ flex: 1 }}
                  placeholder="18:00"
                />
              </View>

              <AppText style={styles.fieldLabel}>Розвантаження</AppText>
              <DateInput
                value={unloadFrom}
                onChange={(date) => {
                  const next = moveWindowToDate(unloadFrom, unloadTo, date);
                  setUnloadFrom(next.from);
                  setUnloadTo(next.to);
                }}
                style={{ marginTop: 0, marginBottom: 12 }}
                placeholder="DD.MM.YYYY"
              />
              <View style={styles.timeRow}>
                <AppText style={styles.timeSep}>з</AppText>
                <TimeInput
                  value={unloadFrom}
                  onChange={setUnloadFrom}
                  style={{ flex: 1 }}
                  placeholder="09:00"
                />
                <AppText style={styles.timeSep}>до</AppText>
                <TimeInput
                  value={unloadTo}
                  onChange={setUnloadTo}
                  style={{ flex: 1 }}
                  placeholder="18:00"
                />
              </View>
            </>
          )}

          <AppText style={styles.fieldLabel}>Оплата</AppText>
          <OptionSwitch
            options={[
              { label: "Готівка", value: "cash" },
              { label: "Картка", value: "card" },
            ]}
            value={payment}
            onChange={setPayment}
          />

          <View style={{ marginTop: 16 }}>
            {isEffectiveLocalOrder ? (
              <View style={styles.intraCityHintBox}>
                <AppText style={styles.intraCityHintText}>{LOCAL_PRICE_HINT_TEXT}</AppText>
              </View>
            ) : (
              <>
                <AppText style={styles.fieldLabel}>Ціна, грн</AppText>
                <View style={styles.priceRow}>
                  <AppInput
                    style={[
                      { marginRight: 8, flex: 1 },
                    ]}
                    value={systemPrice ? String(systemPrice) : ""}
                    onChangeText={setSystemPrice}
                    keyboardType="number-pad"
                    placeholder="Наприклад, 3 000"
                  />
                  <CheckBox
                    value={agreedPrice}
                    onChange={setAgreedPrice}
                    label="Договірна"
                  />
                </View>
              </>
            )}
          </View>
            </>
          )}
        </ScrollView>
      </TouchableWithoutFeedback>
    </KeyboardAwareScrollView>
      <View style={[styles.footer, isEdit && { paddingBottom: Math.max(insets.bottom, 12) }]}>
        <AppButton
          title={nextLabel}
          onPress={goNext}
          disabled={submitting}
          style={styles.footerButton}
        />
      </View>
    </View>
  );
}

function UnitInput({ unit, style, ...props }) {
  return (
    <View style={[styles.unitWrap, style]}>
      <AppInput keyboardType="numeric" {...props} style={styles.unitInput} />
      <View style={styles.unitSuffix} pointerEvents="none">
        <AppText style={styles.unitText}>{unit}</AppText>
      </View>
    </View>
  );
}

function buildRouteRegion(pickup, dropoff) {
  const pLat = Number(pickup?.lat);
  const pLon = Number(pickup?.lon);
  const dLat = Number(dropoff?.lat);
  const dLon = Number(dropoff?.lon);
  if (![pLat, pLon, dLat, dLon].every(Number.isFinite)) return null;
  return {
    latitude: (pLat + dLat) / 2,
    longitude: (pLon + dLon) / 2,
    latitudeDelta: Math.max(Math.abs(pLat - dLat), 0.01) * 1.6,
    longitudeDelta: Math.max(Math.abs(pLon - dLon), 0.01) * 1.6,
  };
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  container: { padding: 20, paddingBottom: 32 },
  stepHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  stepBack: { flexDirection: "row", alignItems: "center", minHeight: 32 },
  stepBackText: { color: colors.green, fontSize: 15, fontWeight: "600", marginLeft: 2 },
  stepCounter: { color: colors.gray600, fontSize: 14 },
  stepBar: { flexDirection: "row", gap: 6, marginTop: 10, marginBottom: 16 },
  stepItem: { flex: 1 },
  stepTrack: { height: 4, borderRadius: 2, backgroundColor: colors.border },
  stepTrackDone: { backgroundColor: colors.green },
  stepTitle: { marginTop: 6, fontSize: 13, color: colors.gray600, textAlign: "center" },
  stepTitleCurrent: { color: colors.text, fontWeight: "700" },
  fieldLabel: { marginTop: 20, fontSize: 15, color: colors.text, fontWeight: "600" },
  fieldLabelFirst: { marginTop: 4 },
  optionalText: { fontSize: 15, fontWeight: "400", color: colors.gray600 },
  fieldError: { marginTop: -4, fontSize: 13, color: "#C62828" },
  inputError: { borderColor: "#C62828" },
  hintText: { fontSize: 13, color: colors.gray600 },
  descriptionInput: { height: 88, paddingTop: 14, textAlignVertical: "top" },
  dimsRow: { flexDirection: "row", gap: 8, marginTop: 8 },
  dimsHintRow: { flexDirection: "row", justifyContent: "space-between", marginTop: 6 },
  unitWrap: { flex: 1, justifyContent: "center" },
  unitInput: { marginVertical: 0, paddingRight: 34 },
  unitSuffix: { position: "absolute", right: 12, top: 0, bottom: 0, justifyContent: "center" },
  unitText: { fontSize: 15, color: colors.gray600 },
  weightInput: { flex: 0, marginTop: 8 },
  photoBlock: { marginTop: 20 },
  routeCard: {
    marginTop: 16,
    padding: 12,
    borderRadius: 14,
    backgroundColor: "#fff",
    borderWidth: 1,
    borderColor: colors.border,
  },
  routeMap: { height: 140, borderRadius: 10, overflow: "hidden" },
  routeSummaryRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    flexWrap: "wrap",
    gap: 8,
    marginTop: 12,
  },
  routeDistance: { fontSize: 17, fontWeight: "800", color: colors.text },
  routeHint: { marginTop: 8, fontSize: 14, lineHeight: 20, color: colors.textSecondary },
  footer: {
    paddingHorizontal: 20,
    paddingTop: 10,
    paddingBottom: 12,
    backgroundColor: "#fff",
    borderTopWidth: 1,
    borderTopColor: colors.border,
  },
  footerButton: { marginVertical: 0 },
  editBar: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 8,
    paddingVertical: 4,
    backgroundColor: "#fff",
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  editBack: { width: 44, height: 44, alignItems: "center", justifyContent: "center" },
  editTitle: { flex: 1, textAlign: "center", fontSize: 17, fontWeight: "700", color: colors.text },
  timeRow: { flexDirection: "row", alignItems: "center", gap: 8 },
  timeSep: { color: colors.textSecondary, fontSize: 14 },
  choiceTitle: {
    marginTop: 24,
    color: colors.text,
    fontSize: 24,
    fontWeight: "800",
  },
  choiceSubtitle: {
    marginTop: 8,
    color: colors.textSecondary,
    lineHeight: 20,
  },
  choiceCard: {
    marginTop: 16,
    padding: 18,
    borderRadius: 12,
    backgroundColor: "#fff",
    borderWidth: 1,
    borderColor: colors.border,
  },
  choiceIcon: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: colors.primary100,
    marginBottom: 12,
  },
  choiceIconOrange: {
    backgroundColor: "#FFEDD5",
  },
  choiceCardTitle: {
    color: colors.text,
    fontSize: 18,
    fontWeight: "800",
    marginBottom: 8,
  },
  choiceBulletRow: {
    flexDirection: "row",
    alignItems: "flex-start",
    marginTop: 4,
  },
  choiceBulletMarker: {
    width: 14,
    color: colors.textSecondary,
    lineHeight: 20,
  },
  choiceCardText: {
    flex: 1,
    color: colors.textSecondary,
    lineHeight: 20,
  },
  selectedTypeHeader: {
    marginBottom: 4,
    padding: 14,
    borderRadius: 12,
    backgroundColor: "#fff",
    borderWidth: 1,
    borderColor: colors.border,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  selectedTypeEyebrow: {
    color: colors.textSecondary,
    fontSize: 12,
    fontWeight: "700",
    textTransform: "uppercase",
  },
  selectedTypeTitle: {
    color: colors.text,
    fontSize: 16,
    fontWeight: "800",
    marginTop: 2,
  },
  changeTypeButton: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 8,
    backgroundColor: colors.primary100,
  },
  changeTypeText: {
    color: colors.green,
    fontWeight: "800",
  },
  timingSwitch: {
    marginTop: 10,
  },
  suggestionItem: {
    padding: 12,
    borderBottomWidth: 1,
    borderColor: "#eee",
    backgroundColor: "#fff",
  },
  suggestionSub: {
    fontSize: 13,
    color: "#666",
    marginTop: 2,
  },
  suggestionMain: { fontSize: 16 },
  freeDateBox: {
    marginTop: 24,
    padding: 16,
    borderRadius: 12,
    backgroundColor: "#F0FDF4",
  },
  freeDateHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  freeDateInfoButton: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "#ECFDF5",
    borderWidth: 1,
    borderColor: "#86EFAC",
  },
  freeDateHint: {
    marginTop: 8,
    color: "#166534",
    lineHeight: 20,
  },
  suggestionsBoxWrapper: {
    backgroundColor: "#fff",
    borderRadius: 8,
    maxHeight: 200,
    shadowColor: "#000",
    shadowOpacity: 0.05,
    shadowOffset: { width: 0, height: 2 },
    shadowRadius: 4,
  },
  serviceRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    marginTop: 8,
  },
  priceRow: {
    flexDirection: "row",
    justifyContent: "space-between",
  },
  intraCityHintBox: {
    borderRadius: 12,
    padding: 12,
    backgroundColor: "#EFF6FF",
    borderWidth: 1,
    borderColor: "#BFDBFE",
  },
  intraCityHintText: {
    color: "#1E3A8A",
    lineHeight: 20,
    fontWeight: "500",
  },
});

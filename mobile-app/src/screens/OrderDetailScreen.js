import React, { useState, useEffect, useRef, useMemo, useCallback } from 'react';

import {
  View,
  Text,
  StyleSheet,
  Alert,
  TouchableOpacity,
  Image,
  ScrollView,
  SafeAreaView,
  ActivityIndicator,
  Modal,
  Linking,
  Platform,
  AppState,
  Keyboard,
} from 'react-native';
import AsyncStorage from '../personalStorage';
import AppButton from '../components/AppButton';
import AccountAvatar from '../components/AccountAvatar';
import AppInput from '../components/AppInput';
import { Ionicons } from '@expo/vector-icons';
import {
  apiFetch,
  isAccountSessionUnavailable,
  HOST_URL,
  respondToOrder,
  markCallMade,
  submitCallResult,
  confirmResponse,
  submitCounterOffer,
  submitCounterDecision,
  rejectResponse,
  withdrawResponse,
  cancelConfirmedDriver,
  fetchOrderResponses,
  fetchMyResponse,
} from '../api';
import { colors } from '../components/Colors';
import { useAuth } from '../AuthContext';
import StatusTimeline from '../components/StatusTimeline';
import StatusChip from '../components/StatusChip';
import { confirmDialog, infoDialog } from '../components/ConfirmDialog';
import { useStatusConfirmSheet } from '../components/StatusConfirmSheet';
import { patchOrderStatus } from '../orderStatusUpdate';
import {
  confirmDeliveryDialog,
  deleteOrderDialog,
  moveToHistoryDialog,
  cancelDriverDialog,
  rejectCounterOfferDialog,
  chooseDriverDialog,
  rejectResponseDialog,
} from '../orderDialogs';
import OrderStageProgress, { getOrderStageIndex } from '../components/OrderStageProgress';
import { getOrderStatusView } from '../orderStatus';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import AppText from '../components/AppText';
import Screen from '../components/Screen';
import { markOrderUpdatesSeen } from '../orderUpdates';
import { subscribeOrderChanges } from '../orderChangeEvents';
import { openLocationInMaps } from '../maps';
import { completedOrdersText, customerFinishWaitText, formatMoneyUah, formatRating, getRealRating, interestedDriversText, orderDisplayNumber } from '../format';
import LoadErrorNotice from '../components/LoadErrorNotice';
import { loadErrorMessage } from '../loadError';
import DriverCompletionCelebration, {
  getOrderCompletionEarnings,
} from '../components/DriverCompletionCelebration';

const MAX_ACTIVE_RESPONSES = 5;

const FEATURE_FLAGS = {
  NEW_RESPONSE_FLOW: true,
  SHOW_CARGO_DIMENSIONS: true,
  SHOW_DISTANCE: true,
  SECONDARY_CTA: true,
  DISCUSSING_STATE: true,
};

const CUSTOMER_IN_PROGRESS_HISTORY_DELAY_MS = 3 * 24 * 60 * 60 * 1000;
const MOVE_TO_HISTORY_TITLE = "Завершити замовлення";

const statusLabels = {
  CREATED: 'Створено',
  ACCEPTED: 'Водій в дорозі',
  IN_PROGRESS: 'Водій отримав вантаж',
  DELIVERED: 'Доставлено',
  COMPLETED: 'Виконано',
  PENDING: 'Очікує підтвердження',
  CANCELLED: 'Скасовано',
  REJECTED: 'Відмовлено',
  DRIVER_REFUSAL: '\u0412\u0456\u0434\u043c\u043e\u0432\u0430 \u0432\u043e\u0434\u0456\u044f',
};

const responseStatusLabelsCustomer = {
  RESPONDED: 'Відгукнувся',
  CALL_MADE: 'Дзвонив',
  PENDING_CONFIRM: 'Готовий виконати',
  DISCUSSING: 'Обговорює',
  COUNTER_OFFERED: 'Очікується відповідь водія',
  CONFIRMED: 'Підтверджено',
  DECLINED: 'Відмовився',
  REJECTED: 'Відхилено',
  EXPIRED: 'Час вичерпано',
};

const responseStatusIcons = {
  RESPONDED: '🟢',
  CALL_MADE: '📞',
  PENDING_CONFIRM: '⏳',
  DISCUSSING: '🟡',
  COUNTER_OFFERED: '\uD83D\uDCAC',
  CONFIRMED: '✅',
  DECLINED: '❌',
  REJECTED: '❌',
  EXPIRED: '⏰',
};

const CITY_ARRIVAL_ETA_OPTIONS = [
  { value: 'UP_TO_15_MIN', label: 'до 15 хв' },
  { value: 'UP_TO_30_MIN', label: 'до 30 хв' },
  { value: 'UP_TO_1_HOUR', label: 'до 1 год' },
  { value: 'SEVERAL_HOURS', label: 'кілька годин' },
  { value: 'AT_APPOINTED_TIME', label: 'на призначений час' },
];

const CITY_ARRIVAL_ETA_LABELS = CITY_ARRIVAL_ETA_OPTIONS.reduce((acc, option) => {
  acc[option.value] = option.label;
  return acc;
}, {});

const responseStatusIconsSafe = {
  RESPONDED: '\uD83D\uDFE2',
  CALL_MADE: '\uD83D\uDCDE',
  PENDING_CONFIRM: '\u23F3',
  DISCUSSING: '\uD83D\uDFE1',
  COUNTER_OFFERED: '\uD83D\uDCAC',
  CONFIRMED: '\u2705',
  DECLINED: '\u274C',
  REJECTED: '\u274C',
  EXPIRED: '\u23F0',
};

function normalizeCityKey(value) {
  return String(value || '').trim().replace(/\s+/g, ' ').toLowerCase();
}

function getOrderCityKey(order) {
  const pickup = normalizeCityKey(order?.pickupCity);
  if (pickup) return pickup;
  return normalizeCityKey(order?.dropoffCity);
}

function formatCityOfferSummary(response) {
  if (!response) return null;
  const hourly = Number(response.hourlyRate);
  const minHours = Number(response.minHours);
  const eta = CITY_ARRIVAL_ETA_LABELS[response.arrivalEta] || response.arrivalEta || '';
  if (!Number.isFinite(hourly) || !Number.isFinite(minHours)) return null;
  return `${formatMoneyUah(hourly)}/год · мін ${Math.round(minHours)} год · буде ${eta}`;
}

function formatResponseFinalPrice(response) {
  const offered = Number(response?.finalPriceOffer);
  if (!Number.isFinite(offered) || offered <= 0) return null;
  return formatMoneyUah(offered);
}

const historyActorLabels = {
  DRIVER: 'Водій',
  CUSTOMER: 'Замовник',
  BOTH: 'Користувач',
};

const priceFieldLabels = {
  finalPrice: 'фінальну ціну',
  price: 'ціну',
};


function formatTime(dateStr) {
  const d = toLocalDate(dateStr);
  if (Number.isNaN(d.getTime())) return '';
  const pad = (n) => (n < 10 ? `0${n}` : n);
  return `${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function formatDate(dateStr) {
  const d = toLocalDate(dateStr);
  if (Number.isNaN(d.getTime())) return '';
  const pad = (n) => (n < 10 ? `0${n}` : n);
  return `${pad(d.getDate())}.${pad(d.getMonth() + 1)}.${d.getFullYear()}`;
}

function toLocalDate(value) {
  if (!value) return new Date(NaN);
  return value instanceof Date ? new Date(value.getTime()) : new Date(value);
}

function parseBooleanLike(value) {
  if (typeof value === 'boolean') return value;
  if (typeof value === 'number') return value === 1;
  if (typeof value === 'string') {
    const normalized = value.trim().toLowerCase();
    if (normalized === 'true' || normalized === '1') return true;
    if (normalized === 'false' || normalized === '0') return false;
  }
  return null;
}

function isOrderDateOutdated(order) {
  if (String(order?.timingOption || '').trim().toUpperCase() === 'ASAP') return false;

  const backendOutdated = parseBooleanLike(order?.isDateOutdated);
  if (backendOutdated === true) return true;

  const staleDays = Number(order?.staleDays);
  if (Number.isFinite(staleDays) && staleDays > 0) return true;

  const staleSince = toLocalDate(order?.staleSince);
  if (!Number.isNaN(staleSince.getTime()) && new Date() >= staleSince) return true;

  const referenceValue = order?.freeDate
    ? order?.freeDateUntil || order?.unloadTo || order?.loadTo || order?.loadFrom
    : order?.unloadTo || order?.loadTo || order?.loadFrom;
  const referenceDate = toLocalDate(referenceValue);
  if (Number.isNaN(referenceDate.getTime())) return false;

  const staleStart = new Date(referenceDate);
  staleStart.setHours(0, 0, 0, 0);
  staleStart.setDate(staleStart.getDate() + 1);
  return new Date() >= staleStart;
}

function formatDateTimeLocal(value) {
  const d = toLocalDate(value);
  if (Number.isNaN(d.getTime())) return '';
  const pad = (n) => (n < 10 ? `0${n}` : n);
  const date = `${pad(d.getDate())}.${pad(d.getMonth() + 1)}.${d.getFullYear()}`;
  const time = `${pad(d.getHours())}:${pad(d.getMinutes())}`;
  return `${date} ${time}`;
}


function formatFactNumber(value) {
  const num = Number(String(value ?? '').replace(',', '.'));
  if (!Number.isFinite(num) || num <= 0) return '';
  return String(Math.round(num * 100) / 100).replace('.', ',');
}

// Чотири головні параметри замовлення для сітки 2×2; порожні не показуємо.
function buildOrderFacts(order, cargoVolumeDisplay) {
  const facts = [];
  const distance = Number(order?.distance);
  if (FEATURE_FLAGS.SHOW_DISTANCE && Number.isFinite(distance) && distance > 0) {
    facts.push({ key: 'distance', label: 'Відстань', value: `≈ ${Math.round(distance)} км` });
  }
  facts.push({ key: 'price', label: 'Ціна', value: formatOrderPriceValue(order) });
  const cargo = [
    formatFactNumber(order?.cargoWeight) && `${formatFactNumber(order.cargoWeight)} кг`,
    formatFactNumber(cargoVolumeDisplay) && `${formatFactNumber(cargoVolumeDisplay)} м³`,
  ].filter(Boolean);
  if (FEATURE_FLAGS.SHOW_CARGO_DIMENSIONS && cargo.length > 0) {
    facts.push({ key: 'cargo', label: 'Вантаж', value: cargo.join(' · ') });
  }
  facts.push({
    key: 'payment',
    label: 'Оплата',
    value: order?.payment === 'card' ? 'Картка' : 'Готівка',
  });
  return facts;
}

function formatLoadHelp(order) {
  if (order?.loadHelp && order?.unloadHelp) return 'Завантаження і розвантаження';
  if (order?.loadHelp) return 'Лише завантаження';
  if (order?.unloadHelp) return 'Лише розвантаження';
  return 'Не потрібна';
}

function getStageHeadline(status, role) {
  const isDriver = role === 'DRIVER';
  switch (status) {
    case 'ACCEPTED':
      return isDriver ? 'Їдьте на завантаження' : 'Водій їде до вас';
    case 'IN_PROGRESS':
      return isDriver ? 'Везіть вантаж до місця розвантаження' : 'Вантаж у водія';
    case 'DELIVERED':
      return isDriver ? 'Чекаємо підтвердження замовника' : 'Підтвердьте доставку';
    case 'COMPLETED':
      return 'Замовлення виконано';
    default:
      return null;
  }
}

// Час, коли замовлення перейшло в поточний статус: «22:57» сьогодні або «25.11, 22:57».
function formatStageSince(order) {
  const history = parseOrderHistory(order);
  for (let i = history.length - 1; i >= 0; i -= 1) {
    const entry = history[i];
    if (entry?.status !== order?.status || !entry?.at) continue;
    const d = toLocalDate(entry.at);
    if (Number.isNaN(d.getTime())) return '';
    const pad = (n) => (n < 10 ? `0${n}` : n);
    const time = `${pad(d.getHours())}:${pad(d.getMinutes())}`;
    const today = new Date();
    const sameDay =
      d.getFullYear() === today.getFullYear() &&
      d.getMonth() === today.getMonth() &&
      d.getDate() === today.getDate();
    return sameDay ? time : `${pad(d.getDate())}.${pad(d.getMonth() + 1)}, ${time}`;
  }
  return '';
}

function formatTimingOptionDetail(order) {
  switch (order?.timingOption) {
    case 'ASAP':
      return '\u042f\u043a\u043d\u0430\u0439\u0448\u0432\u0438\u0434\u0448\u0435';
    case 'WITHIN_1_HOUR':
      return '\u0414\u043e 1 \u0433\u043e\u0434\u0438\u043d\u0438';
    default:
      return null;
  }
}

function calcVolume(dimensions) {
  if (!dimensions) return null;
  const parts = dimensions.split('x').map((n) => parseFloat(n));
  if (parts.length !== 3 || parts.some((n) => isNaN(n))) return null;
  return parts[0] * parts[1] * parts[2];
}

function fullPhotoUrl(path) {
  if (!path) return null;
  if (/^https?:/i.test(path)) return path;
  return `${HOST_URL}${path}`;
}

function formatPriceValue(value) {
  if (value === null || value === undefined) return null;
  const num = Number(value);
  if (!Number.isFinite(num)) return null;
  return formatMoneyUah(num);
}

function getPriceNumber(value) {
  if (value === null || value === undefined) return null;
  const num = Number(value);
  return Number.isFinite(num) ? num : null;
}

function isPriceAcceptanceEntry(entries, index, entry) {
  const nextEntry = entries[index + 1];
  if (!nextEntry || nextEntry.status !== 'ACCEPTED') return false;
  if (entry.changedByRole && nextEntry.changedByRole && entry.changedByRole !== nextEntry.changedByRole) {
    return false;
  }
  if (entry.changedById && nextEntry.changedById && entry.changedById !== nextEntry.changedById) {
    return false;
  }
  return true;
}

function shouldShowAgreedPriceOnly(order) {
  const price = Number(order?.price);
  return Boolean(order?.agreedPrice) && (!Number.isFinite(price) || price <= 0);
}

function shouldShowDriverProposedPrice(order) {
  return (
    Boolean(order?.isIntraCity) &&
    !['ACCEPTED', 'IN_PROGRESS', 'DELIVERED', 'COMPLETED'].includes(order?.status)
  );
}

function formatOrderPriceValue(order) {
  const price = Number(order?.price);
  if (shouldShowDriverProposedPrice(order)) {
    return '\u043f\u0440\u043e\u043f\u043e\u043d\u0443\u0454\u0442\u044c\u0441\u044f \u0432\u043e\u0434\u0456\u0454\u043c';
  }
  if (shouldShowAgreedPriceOnly(order)) return 'Договірна';
  if (!Number.isFinite(price)) return order?.agreedPrice ? 'Договірна' : '-';
  return `${formatMoneyUah(price)}${order?.agreedPrice ? ' (договірна)' : ''}`;
}

function getDisplayRating(value) {
  const rating = Number(value);
  return Number.isFinite(rating) && rating > 0 ? rating : null;
}

// «★ 4,8 · 12 поїздок» або «Новий водій · ще немає оцінок». subject — чий рейтинг.
function RatingSummary({ label, rating, ratingCount, completedOrders, subject = 'DRIVER', style }) {
  const displayRating = getRealRating(rating, ratingCount);
  if (!displayRating) {
    return (
      <View style={[styles.ratingSummaryRow, style]}>
        <Text style={styles.ratingSummaryLabel}>
          {subject === 'CUSTOMER' ? 'Новий замовник' : 'Новий водій'} · ще немає оцінок
        </Text>
      </View>
    );
  }
  return (
    <View
      style={[styles.ratingSummaryRow, style]}
      accessible
      accessibilityLabel={`${label ? `${label}: ` : ''}${formatRating(displayRating)} з 5, ${completedOrdersText(completedOrders, subject)}`}
    >
      {label ? <Text style={styles.ratingSummaryLabel}>{label}:</Text> : null}
      <Ionicons name="star" size={15} color="#F59E0B" />
      <Text style={styles.ratingSummaryText}>{formatRating(displayRating)}</Text>
      <Text style={styles.ratingSummaryLabel}> · {completedOrdersText(completedOrders, subject)}</Text>
    </View>
  );
}

function OrderRatingCard({ title, rating }) {
  const displayRating = getDisplayRating(rating?.rating);
  if (!displayRating) return null;

  return (
    <View style={styles.orderRatingCard}>
      <View style={styles.orderRatingHeader}>
        <Text style={styles.orderRatingTitle}>{title}</Text>
        <View style={styles.orderRatingStars}>
          {[1, 2, 3, 4, 5].map((value) => (
            <Ionicons
              key={value}
              name={value <= Math.round(displayRating) ? 'star' : 'star-outline'}
              size={18}
              color="#F59E0B"
            />
          ))}
          <Text style={styles.orderRatingValue}>{displayRating.toFixed(1)}</Text>
        </View>
      </View>
      {!!rating?.comment && (
        <Text style={styles.orderRatingComment}>{rating.comment}</Text>
      )}
    </View>
  );
}

function formatHistoryEntries(history) {
  if (!Array.isArray(history)) return [];
  const acceptedEntry = history.find((entry) => entry?.status === 'ACCEPTED' && entry?.at);
  const acceptedAtMs = acceptedEntry ? new Date(acceptedEntry.at).getTime() : null;
  const visibleHistory = history.filter((entry) => {
    if (entry?.status !== 'PRICE_UPDATED' || entry?.field !== 'finalPrice') return true;
    if (!acceptedAtMs || !Number.isFinite(acceptedAtMs)) return false;
    const entryAtMs = new Date(entry.at).getTime();
    return Number.isFinite(entryAtMs) && entryAtMs >= acceptedAtMs;
  });

  return visibleHistory.map((entry, index) => {
    if (entry.status === 'PRICE_UPDATED') {
      const actor =
        historyActorLabels[entry.changedByRole] ||
        (entry.changedByRole ? 'Користувач' : 'Система');
      const fieldLabel = priceFieldLabels[entry.field] || priceFieldLabels.price;
      const fromNum = getPriceNumber(entry.fromPrice);
      const from = formatPriceValue(entry.fromPrice);
      const to = formatPriceValue(entry.toPrice);
      let label;
      if (to && isPriceAcceptanceEntry(visibleHistory, index, entry)) {
        label = `${actor} погодив ${fieldLabel} ${to}`;
      } else if (to && (!Number.isFinite(fromNum) || fromNum <= 0)) {
        label = `${actor} запропонував ${fieldLabel} ${to}`;
      } else if (from && to) {
        label = `${actor} змінив ${fieldLabel} з ${from} на ${to}`;
      } else if (to) {
        label = `${actor} запропонував ${fieldLabel} ${to}`;
      } else {
        label = `${actor} змінив ${fieldLabel}`;
      }
      return { ...entry, label };
    }
    return {
      ...entry,
      label: (['DELIVERED', 'COMPLETED'].includes(entry.status) ? statusLabels[entry.status] : entry.label) || statusLabels[entry.status] || entry.status,
    };
  });
}

function formatMinutesLeft(expiresAt) {
  if (!expiresAt) return null;
  const diff = new Date(expiresAt) - new Date();
  if (diff <= 0) return 0;
  return Math.ceil(diff / 60000);
}

function toPhotoArray(value) {
  if (Array.isArray(value)) return value.filter(Boolean).map((item) => String(item).trim()).filter(Boolean);
  if (!value) return [];
  const single = String(value).trim();
  return single ? [single] : [];
}

function uniqPhotos(items) {
  return Array.from(new Set((items || []).filter(Boolean)));
}

function getHistoryPhotosByStatus(history, targetStatus) {
  if (!Array.isArray(history)) return [];
  const photos = [];
  history.forEach((entry) => {
    if (entry?.status !== targetStatus) return;
    photos.push(...toPhotoArray(entry?.photos));
    photos.push(...toPhotoArray(entry?.photo));
  });
  return uniqPhotos(photos);
}

function parseOrderHistory(order) {
  if (Array.isArray(order?.history)) return order.history;
  if (typeof order?.history === 'string') {
    try {
      const parsed = JSON.parse(order.history);
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }
  return [];
}

function getLatestStatusTimeMs(order, status) {
  const history = parseOrderHistory(order);
  for (let i = history.length - 1; i >= 0; i -= 1) {
    const entry = history[i];
    if (!entry || entry.status !== status || !entry.at) continue;
    const ms = new Date(entry.at).getTime();
    if (Number.isFinite(ms) && ms > 0) return ms;
  }
  const fallbackMs = new Date(order?.updatedAt || 0).getTime();
  return Number.isFinite(fallbackMs) && fallbackMs > 0 ? fallbackMs : 0;
}

function canCustomerMoveInProgressOrderToHistory(order, role, currentTimeMs = Date.now()) {
  if (role !== 'CUSTOMER' || order?.status !== 'IN_PROGRESS') return false;
  const inProgressAtMs = getLatestStatusTimeMs(order, 'IN_PROGRESS');
  if (!inProgressAtMs) return false;
  return currentTimeMs - inProgressAtMs >= CUSTOMER_IN_PROGRESS_HISTORY_DELAY_MS;
}

function getMoveToHistoryWaitText(order, role, currentTimeMs = Date.now()) {
  if (role !== 'CUSTOMER' || order?.status !== 'IN_PROGRESS') return '';
  const inProgressAtMs = getLatestStatusTimeMs(order, 'IN_PROGRESS');
  if (!inProgressAtMs) return '';
  const remainingMs = CUSTOMER_IN_PROGRESS_HISTORY_DELAY_MS - (currentTimeMs - inProgressAtMs);
  if (remainingMs <= 0) return '';
  return customerFinishWaitText(remainingMs, currentTimeMs - inProgressAtMs);
}

function normalizeText(value) {
  return String(value || '').trim().replace(/\s+/g, ' ');
}

function isStreetLike(value) {
  return /(вул|вулиця|ул|улица|просп|проспект|бульвар|бул\.?|провул|пров\.?|площа|пл\.?|наб(ережна)?|шосе|дорога|алея|street|st\.?|avenue|ave\.?|road|rd\.?|boulevard|blvd\.?)/i.test(
    normalizeText(value)
  );
}

function isLikelyHouseNumber(value) {
  const text = normalizeText(value);
  if (!text) return false;
  if (/\s/.test(text)) return false;
  // Postal indexes like 18005 should not be treated as house numbers.
  if (/^\d{5,}$/.test(text)) return false;
  return /^\d{1,4}[A-Za-zА-Яа-яІіЇїЄє]?(?:[\/-]\d{1,4}[A-Za-zА-Яа-яІіЇїЄє]?)?$/.test(text);
}

function formatStreetAndHouse(value) {
  const parts = normalizeText(value)
    .split(',')
    .map((part) => part.trim())
    .filter(Boolean);
  if (!parts.length) return '';
  if (parts.length === 1) {
    if (isStreetLike(parts[0]) && /\d/.test(parts[0])) return parts[0];
    return isLikelyHouseNumber(parts[0]) ? parts[0] : '';
  }

  const combinedPart = parts.find((part) => isStreetLike(part) && /\d/.test(part));
  if (combinedPart) return combinedPart;

  for (let i = 1; i < parts.length; i += 1) {
    if (!isLikelyHouseNumber(parts[i])) continue;
    if (!isStreetLike(parts[i - 1])) continue;
    return `${parts[i - 1]}, ${parts[i]}`;
  }
  return '';
}

function prependCity(city, value) {
  const cityPart = normalizeText(city);
  const text = normalizeText(value);
  if (!cityPart) return text;
  if (!text) return cityPart;
  if (text.toLowerCase().includes(cityPart.toLowerCase())) return text;
  return `${cityPart}, ${text}`;
}

function formatOrderAddress(city, address, location) {
  const streetAndHouse = formatStreetAndHouse(address) || formatStreetAndHouse(location);
  if (streetAndHouse) return prependCity(city, streetAndHouse);

  const locationText = normalizeText(location);
  const addressText = normalizeText(address);
  if (locationText) {
    if (addressText && !locationText.toLowerCase().includes(addressText.toLowerCase())) {
      return `${addressText}, ${locationText}`;
    }
    return locationText;
  }

  if (addressText) return prependCity(city, addressText);

  return normalizeText(city) || '-';
}

export default function OrderDetailScreen({ route, navigation }) {
  const params = route?.params ?? {};
  const initialOrder = params.order ?? null;
  const orderId = params.orderId ?? params.order?.id ?? null;
  const notificationReminderStep = params.notificationReminderStep ?? null;
  const notificationOpenedAt = params.notificationOpenedAt ?? null;
  const { token, role, userId } = useAuth();
  const { sheet: statusSheet, requestStatusChange } = useStatusConfirmSheet({ token });
  const [order, setOrder] = useState(role === 'DRIVER' ? null : initialOrder);
  const isOwnOrder = userId != null && String(order?.customerId ?? order?.customer?.id) === String(userId);
  const [previewPhotoUri, setPreviewPhotoUri] = useState(null);
  const photoPreviewTouchStartRef = useRef(null);
  const closePhotoPreview = useCallback(() => setPreviewPhotoUri(null), []);

  function handlePhotoPreviewTouchStart(event) {
    const touch = event.nativeEvent?.touches?.[0] || event.nativeEvent;
    photoPreviewTouchStartRef.current = {
      x: touch?.pageX || 0,
      y: touch?.pageY || 0,
      at: Date.now(),
    };
  }

  function handlePhotoPreviewTouchEnd(event) {
    const start = photoPreviewTouchStartRef.current;
    photoPreviewTouchStartRef.current = null;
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
      closePhotoPreview();
    }
  }
  // Legacy reserve state (kept for old flow fallback)
  const [reserved, setReserved] = useState(false);
  const [reservedUntil, setReservedUntil] = useState(null);
  const [timeLeft, setTimeLeft] = useState(null);
  const [phone, setPhone] = useState(null);
  const [customerName, setCustomerName] = useState(null);

  // New response flow state
  const [myResponse, setMyResponse] = useState(null);
  // Message for the full-screen error when the order itself could not be loaded.
  const [orderLoadError, setOrderLoadError] = useState('');
  const [orderRetrying, setOrderRetrying] = useState(false);
  const [responses, setResponses] = useState([]);
  const [showResultScreen, setShowResultScreen] = useState(false);
  const [callResultLoading, setCallResultLoading] = useState(false);
  const [respondLoading, setRespondLoading] = useState(false);
  const [confirmTimeLeft, setConfirmTimeLeft] = useState(null);
  const [actionHeight, setActionHeight] = useState(0);
  const [keyboardHeight, setKeyboardHeight] = useState(0);
  const insets = useSafeAreaInsets();

  const [keyboardOffset, setKeyboardOffset] = useState(0);
  const [finalPrice, setFinalPrice] = useState(order?.price ? String(order.price) : '');
  const [cityHourlyRate, setCityHourlyRate] = useState('');
  const [cityMinHours, setCityMinHours] = useState('');
  const [cityArrivalEta, setCityArrivalEta] = useState('UP_TO_30_MIN');
  // Open by default: a driver without a saved rate must see the fields before the button.
  const [cityOfferExpanded, setCityOfferExpanded] = useState(true);
  const [counterOfferModalVisible, setCounterOfferModalVisible] = useState(false);
  const [counterOfferValue, setCounterOfferValue] = useState('');
  const [counterOfferResponse, setCounterOfferResponse] = useState(null);
  const [counterOfferLoading, setCounterOfferLoading] = useState(false);
  const [nowMs, setNowMs] = useState(Date.now());
  const [completionCelebration, setCompletionCelebration] = useState(null);
  const wsRef = useRef(null);
  const wsShouldReconnectRef = useRef(true);
  const wsReconnectTimerRef = useRef(null);
  const priceInputRef = useRef(null);
  const appStateRef = useRef(AppState.currentState);
  const callingRef = useRef(false);
  const unavailableHandledRef = useRef(false);

  const closeUnavailableOrder = useCallback(() => {
    if (unavailableHandledRef.current) return;
    unavailableHandledRef.current = true;
    wsShouldReconnectRef.current = false;
    if (wsReconnectTimerRef.current) {
      clearTimeout(wsReconnectTimerRef.current);
      wsReconnectTimerRef.current = null;
    }
    if (wsRef.current) wsRef.current.close();
    setOrder(null);
    navigation.reset({
      index: 0,
      routes: [{ name: 'Main', params: { screen: 'MyOrders' } }],
    });
  }, [navigation]);

  const useNewFlow = FEATURE_FLAGS.NEW_RESPONSE_FLOW;
  const HALF_FINAL_PRICE_INPUT_HEIGHT = 0;
  // На Android з edgeToEdgeEnabled вікно не зменшується під клавіатуру,
  // тож нижній блок (поле фінальної ціни) піднімаємо вручну на обох платформах.
  // Панель прилягає до низу екрана, щоб під нею не просвічував текст;
  // відступ від жестової панелі дає внутрішній padding.
  const actionAreaBottom = keyboardHeight;
  const actionAreaPaddingBottom = 10 + (keyboardHeight > 0 ? 0 : insets.bottom);
  const isCityOrder = Boolean(order?.isIntraCity);
  const cityOrderKey = useMemo(() => getOrderCityKey(order), [order?.pickupCity, order?.dropoffCity, order?.id]);
  const cityTemplateStorageKey = useMemo(
    () => (cityOrderKey ? `city-offer-template:${cityOrderKey}` : null),
    [cityOrderKey]
  );
  const cityOfferValid = Number(cityHourlyRate) > 0 && Number(cityMinHours) > 0;
  const cityOfferTotalPreview = useMemo(() => {
    const hourly = Number(cityHourlyRate);
    const hours = Number(cityMinHours);
    if (!Number.isFinite(hourly) || !Number.isFinite(hours) || hourly <= 0 || hours <= 0) return null;
    return Math.round(hourly * hours);
  }, [cityHourlyRate, cityMinHours]);

  const contactPhone = useMemo(() => {
    if (useNewFlow) return myResponse?.customerPhone || null;
    return order ? phone || (order.customer ? order.customer.phone : null) : phone;
  }, [useNewFlow, myResponse, order, phone]);

  const contactName = useMemo(() => {
    if (useNewFlow) return myResponse?.customerName || null;
    return order ? customerName || (order.customer ? order.customer.name : null) : customerName;
  }, [useNewFlow, myResponse, order, customerName]);

  const showContact = useMemo(() => {
    if (useNewFlow) return Boolean(myResponse?.customerPhone);
    return Boolean(order && (order.reservedBy || order.driverId));
  }, [useNewFlow, myResponse, order, myResponse?.customerPhone]);

  const effectiveMyResponseStatus = useMemo(() => {
    const status = myResponse?.status || null;
    if (!status) return null;
    if (status === 'PENDING_CONFIRM' && order?.status && order.status !== 'CREATED') {
      if (['ACCEPTED', 'IN_PROGRESS', 'DELIVERED', 'COMPLETED'].includes(order.status)) {
        return 'CONFIRMED';
      }
    }
    return status;
  }, [myResponse?.status, order?.status]);

  const assignedDriver = useMemo(() => {
    if (!order) return null;
    return order.driver || order.reservedDriver || order.candidateDriver || null;
  }, [order?.driver, order?.reservedDriver, order?.candidateDriver]);

  const driverPhotoUri = useMemo(
    () => fullPhotoUrl(assignedDriver?.driverProfile?.selfiePhoto),
    [assignedDriver?.driverProfile?.selfiePhoto]
  );

  const openDriverProfile = useCallback(() => {
    if (!assignedDriver) return;
    navigation.navigate('DriverProfile', { driver: assignedDriver });
  }, [assignedDriver, navigation]);

  const volume = order ? calcVolume(order.dimensions) : null;

  const cargoVolumeDisplay = useMemo(() => {
    if (order?.cargoVolume && parseFloat(order.cargoVolume) > 0) {
      return parseFloat(order.cargoVolume).toFixed(2);
    }
    if (order?.cargoLength && order?.cargoWidth && order?.cargoHeight) {
      const v = parseFloat(order.cargoLength) * parseFloat(order.cargoWidth) * parseFloat(order.cargoHeight);
      return v > 0 ? v.toFixed(2) : null;
    }
    return volume ? volume.toFixed(2) : null;
  }, [order?.cargoVolume, order?.cargoLength, order?.cargoWidth, order?.cargoHeight, volume]);

  const formattedHistory = useMemo(
    () => formatHistoryEntries(order?.history),
    [order?.history]
  );
  const receivedStatusPhotos = useMemo(
    () => getHistoryPhotosByStatus(order?.history, 'IN_PROGRESS'),
    [order?.history]
  );
  const deliveredStatusPhotos = useMemo(
    () => getHistoryPhotosByStatus(order?.history, 'DELIVERED'),
    [order?.history]
  );
  const orderCreationPhotos = useMemo(() => {
    const statusPhotoSet = new Set([...receivedStatusPhotos, ...deliveredStatusPhotos]);
    return toPhotoArray(order?.photos).filter((photo) => !statusPhotoSet.has(photo));
  }, [order?.photos, receivedStatusPhotos, deliveredStatusPhotos]);
  const photoSections = useMemo(
    () => [
      { key: 'order', title: '1. Замовлення', photos: orderCreationPhotos },
      { key: 'received', title: '2. Отримання', photos: receivedStatusPhotos },
      { key: 'delivered', title: '3. Доставка', photos: deliveredStatusPhotos },
    ].filter((section) => section.photos.length > 0),
    [orderCreationPhotos, receivedStatusPhotos, deliveredStatusPhotos]
  );
  const pickupAddressDisplay = useMemo(
    () => formatOrderAddress(order?.pickupCity, order?.pickupAddress, order?.pickupLocation),
    [order?.pickupCity, order?.pickupAddress, order?.pickupLocation]
  );
  const dropoffAddressDisplay = useMemo(
    () => formatOrderAddress(order?.dropoffCity, order?.dropoffAddress, order?.dropoffLocation),
    [order?.dropoffCity, order?.dropoffAddress, order?.dropoffLocation]
  );

  const refreshOrderState = useCallback(async () => {
    const id = initialOrder ? initialOrder.id : orderId;
    if (!id || !token) return;
    try {
      const data = await apiFetch(`/orders/${id}`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      setOrder(data);
      setOrderLoadError('');

      if (useNewFlow && role === 'CUSTOMER') {
        try {
          const nextResponses = await fetchOrderResponses(id, token);
          setResponses(Array.isArray(nextResponses) ? nextResponses : []);
        } catch {
          setResponses([]);
        }
      } else if (useNewFlow && role === 'DRIVER') {
        try {
          const resp = await fetchMyResponse(id, token);
          setMyResponse(resp);
        } catch (err) {
          // Keep the last known response: resetting it to null would offer
          // "Відгукнутися" again on an order the driver already responded to.
          console.log('my response refresh error', err);
        }
      }
    } catch (err) {
      if (role === 'DRIVER' && err?.status === 403) {
        closeUnavailableOrder();
        return;
      }
      console.log(err);
      setOrderLoadError(loadErrorMessage(err, 'Не вдалося завантажити замовлення. Спробуйте ще раз.'));
    }
  }, [initialOrder, orderId, token, role, useNewFlow, closeUnavailableOrder]);
  // ── WebSocket ──
  useEffect(() => {
    wsShouldReconnectRef.current = true;
    connectWs();
    return () => {
      wsShouldReconnectRef.current = false;
      if (wsReconnectTimerRef.current) {
        clearTimeout(wsReconnectTimerRef.current);
        wsReconnectTimerRef.current = null;
      }
      if (wsRef.current) wsRef.current.close();
    };
  }, [token, initialOrder?.id, orderId]);

  useEffect(() => {
    setFinalPrice(order?.price ? String(order.price) : '');
  }, [order?.price]);

  useEffect(() => {
    if (!order?.id || !role || !token) return;
    markOrderUpdatesSeen(role, token, order).catch((err) =>
      console.log('mark order updates seen error', err)
    );
  }, [order?.id, order?.status, order?.history, order?.updatedAt, role, token]);

  useEffect(() => {
    if (!notificationOpenedAt) return;
    refreshOrderState();
  }, [notificationOpenedAt, refreshOrderState]);

  useEffect(() => {
    return subscribeOrderChanges((event) => {
      const currentId = initialOrder ? initialOrder.id : orderId;
      if (!currentId || !event?.orderId) return;
      if (String(currentId) === String(event.orderId)) {
        refreshOrderState();
      }
    });
  }, [initialOrder, orderId, refreshOrderState]);

  useEffect(() => {
    const timer = setInterval(() => setNowMs(Date.now()), 60 * 1000);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    if (role !== 'DRIVER' || !isCityOrder || !cityTemplateStorageKey) return;
    if (myResponse) return;

    let isMounted = true;
    setCityHourlyRate('');
    setCityMinHours('');
    setCityArrivalEta('UP_TO_30_MIN');
    setCityOfferExpanded(true);

    async function loadTemplate() {
      try {
        const saved = await AsyncStorage.getItem(cityTemplateStorageKey);
        if (!saved || !isMounted) return;
        const parsed = JSON.parse(saved);
        if (parsed?.hourlyRate) setCityHourlyRate(String(parsed.hourlyRate));
        if (parsed?.minHours) setCityMinHours(String(parsed.minHours));
        if (parsed?.arrivalEta) setCityArrivalEta(parsed.arrivalEta);
        // A complete saved rate collapses the form to a one-line summary.
        if (parsed?.hourlyRate && parsed?.minHours) setCityOfferExpanded(false);
      } catch {}
    }

    loadTemplate();
    return () => {
      isMounted = false;
    };
  }, [role, isCityOrder, cityTemplateStorageKey, myResponse?.id, order?.id]);

  useEffect(() => {
    const showEvent = Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow';
    const hideEvent = Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide';

    const showSub = Keyboard.addListener(showEvent, (event) => {
      setKeyboardHeight(event?.endCoordinates?.height || 0);
    });
    const hideSub = Keyboard.addListener(hideEvent, () => {
      setKeyboardHeight(0);
    });

    return () => {
      showSub.remove();
      hideSub.remove();
    };
  }, []);

  function connectWs() {
    if (!token) return;
    if (wsReconnectTimerRef.current) {
      clearTimeout(wsReconnectTimerRef.current);
      wsReconnectTimerRef.current = null;
    }
    if (wsRef.current) wsRef.current.close();
    const url = `${HOST_URL.replace(/^http/, 'ws')}/api/orders/stream`;
    const ws = new WebSocket(url, null, {
      headers: { Authorization: `Bearer ${token}` },
    });
    wsRef.current = ws;
    ws.onmessage = (ev) => {
      try {
        const data = JSON.parse(ev.data);
        const id = initialOrder ? initialOrder.id : orderId;
        if (id != null && data?.id != null && String(data.id) === String(id)) {
          if (data.unavailable && role === 'DRIVER') {
            closeUnavailableOrder();
            return;
          }
          refreshOrderState();
        }
      } catch (e) {
        console.log('ws message error', e);
      }
    };
    ws.onclose = () => {
      if (!wsShouldReconnectRef.current || !token) return;
      wsReconnectTimerRef.current = setTimeout(() => {
        connectWs();
      }, 1500);
    };
    ws.onerror = (e) => console.log('ws error', e.message);
  }

  // в”Ђв”Ђ Fetch order в”Ђв”Ђ
  useEffect(() => {
    refreshOrderState();
    const sub = navigation.addListener('focus', refreshOrderState);
    return sub;
  }, [navigation, refreshOrderState]);

  // ── Fetch my response (new flow) ──
  useEffect(() => {
    if (!useNewFlow || role !== 'DRIVER' || !order?.id || !token) return;
    loadMyResponse();
  }, [useNewFlow, role, order?.id, token]);

  async function loadMyResponse() {
    try {
      const resp = await fetchMyResponse(order.id, token);
      setMyResponse(resp);
    } catch {
      setMyResponse(null);
    }
  }

  // ── Fetch responses for customer ──
  useEffect(() => {
    if (!useNewFlow || role !== 'CUSTOMER' || !order?.id || !token) return;
    loadResponses();
  }, [useNewFlow, role, order?.id, token]);

  async function loadResponses() {
    try {
      const data = await fetchOrderResponses(order.id, token);
      setResponses(Array.isArray(data) ? data : []);
    } catch {
      setResponses([]);
    }
  }

  // ── Legacy reserve state ──
  useEffect(() => {
    if (!useNewFlow && order?.reservedBy && order?.reservedUntil) {
      const until = new Date(order.reservedUntil);
      if (until > new Date()) setReserved(true);
      setReservedUntil(until);
    }
  }, [order, useNewFlow]);

  useEffect(() => {
    if (useNewFlow) return;
    async function loadPhone() {
      if (reserved && !phone) {
        try {
          const stored = await AsyncStorage.getItem('reservedPhones');
          if (stored) {
            const map = JSON.parse(stored);
            if (map[order.id]) {
              setPhone(map[order.id].phone);
              setCustomerName(map[order.id].name);
            }
          }
        } catch {}
      }
    }
    loadPhone();
  }, [reserved, phone, order?.id, useNewFlow]);

  // Legacy reserve timer
  useEffect(() => {
    if (useNewFlow) return;
    let interval;
    if (reserved && reservedUntil) {
      const update = () => {
        const diff = reservedUntil - new Date();
        if (diff <= 0) {
          clearInterval(interval);
          cancelReserve();
        } else {
          setTimeLeft(diff);
        }
      };
      update();
      interval = setInterval(update, 1000);
    }
    return () => clearInterval(interval);
  }, [reserved, reservedUntil, useNewFlow]);

  // ── PENDING_CONFIRM timer ──
  useEffect(() => {
    if (!myResponse || effectiveMyResponseStatus !== 'PENDING_CONFIRM' || !myResponse.expiresAt) return;
    const update = () => {
      const diff = new Date(myResponse.expiresAt) - new Date();
      setConfirmTimeLeft(diff > 0 ? diff : 0);
    };
    update();
    const interval = setInterval(update, 1000);
    return () => clearInterval(interval);
  }, [effectiveMyResponseStatus, myResponse?.expiresAt, myResponse]);

  // ── AppState listener for post-call detection ──
  useEffect(() => {
    if (!useNewFlow) return;
    const subscription = AppState.addEventListener('change', (nextAppState) => {
      if (nextAppState === 'active') {
        refreshOrderState();
      }
      if (
        appStateRef.current.match(/inactive|background/) &&
        nextAppState === 'active' &&
        callingRef.current &&
        myResponse
      ) {
        callingRef.current = false;
        if (!isCityOrder && (myResponse.status === 'RESPONDED' || myResponse.status === 'CALL_MADE')) {
          setShowResultScreen(true);
        }
      }
      appStateRef.current = nextAppState;
    });
    return () => subscription?.remove();
  }, [useNewFlow, myResponse, isCityOrder, refreshOrderState]);

  // ── New flow: Respond ──
  async function handleRespond() {
    if (isOwnOrder) { infoDialog({ title: 'Це ваше замовлення', message: 'Відгукуватися на нього можуть інші водії.' }); return; }
    try {
      setRespondLoading(true);
      let payload = {};

      if (isCityOrder) {
        const hourlyRate = Number(cityHourlyRate);
        const minHours = Number(cityMinHours);
        if (!Number.isFinite(hourlyRate) || hourlyRate <= 0) {
          Alert.alert('Помилка', 'Вкажіть коректну ставку за годину');
          setRespondLoading(false);
          return;
        }
        if (!Number.isFinite(minHours) || minHours <= 0) {
          Alert.alert('Помилка', 'Вкажіть коректний мінімум годин');
          setRespondLoading(false);
          return;
        }
        payload = {
          hourlyRate: String(Math.round(hourlyRate)),
          minHours: String(Math.round(minHours)),
          arrivalEta: cityArrivalEta,
        };
      } else {
        const offerPrice = driverOfferPrice();
        const finalPriceNumber = Number(offerPrice);
        if (offerPrice === '' || !Number.isFinite(finalPriceNumber) || finalPriceNumber <= 0) {
          Alert.alert('\u041f\u043e\u0442\u0440\u0456\u0431\u043d\u0430 \u0446\u0456\u043d\u0430', '\u0412\u043a\u0430\u0436\u0456\u0442\u044c \u0444\u0456\u043d\u0430\u043b\u044c\u043d\u0443 \u0446\u0456\u043d\u0443');
          setRespondLoading(false);
          return;
        }
        payload = { finalPrice: String(Math.round(finalPriceNumber)) };
      }

      const resp = await respondToOrder(order.id, token, payload);
      if (isAccountSessionUnavailable(token)) return;
      setMyResponse(resp);
      if (isCityOrder && cityTemplateStorageKey) {
        try {
          await AsyncStorage.setItem(
            cityTemplateStorageKey,
            JSON.stringify({
              hourlyRate: payload.hourlyRate,
              minHours: payload.minHours,
              arrivalEta: payload.arrivalEta,
            })
          );
        } catch {}
      }
      setRespondLoading(false);
    } catch (err) {
      setRespondLoading(false);
      const msg = err?.message || '';
      if (msg.includes('limit') || msg.includes('MAX')) {
        Alert.alert('Ліміт відгуків', 'Завершіть поточні обговорення перед новими відгуками');
      } else {
        Alert.alert('Помилка', msg || 'Не вдалося відгукнутися');
      }
    }
  }

  // Водій може запропонувати свою ціну лише для «Договірної»; інакше — ціна замовника.
  function driverOfferPrice() {
    if (order?.agreedPrice) return finalPrice;
    const customerPrice = Number(order?.price);
    return Number.isFinite(customerPrice) && customerPrice > 0
      ? String(Math.round(customerPrice))
      : finalPrice;
  }

  async function handleRespondImmediate() {
    if (isOwnOrder) { infoDialog({ title: 'Це ваше замовлення', message: 'Відгукуватися на нього можуть інші водії.' }); return; }
    if (isCityOrder) return;
    try {
      setRespondLoading(true);
      const payload = { immediateConfirm: true };
      const offerPrice = driverOfferPrice();
      const finalPriceNumber = Number(offerPrice);
      if (offerPrice === '' || !Number.isFinite(finalPriceNumber) || finalPriceNumber <= 0) {
        Alert.alert('\u041f\u043e\u0442\u0440\u0456\u0431\u043d\u0430 \u0446\u0456\u043d\u0430', '\u0412\u043a\u0430\u0436\u0456\u0442\u044c \u0444\u0456\u043d\u0430\u043b\u044c\u043d\u0443 \u0446\u0456\u043d\u0443');
        setRespondLoading(false);
        return;
      }
      payload.finalPrice = String(Math.round(finalPriceNumber));
      const resp = await respondToOrder(order.id, token, payload);
      if (isAccountSessionUnavailable(token)) return;
      setMyResponse(resp);
      setRespondLoading(false);
    } catch (err) {
      setRespondLoading(false);
      const msg = err?.message || '';
      if (msg.includes('limit') || msg.includes('MAX')) {
        Alert.alert('Ліміт відгуків', 'Завершіть поточні обговорення перед новими відгуками');
      } else {
        Alert.alert('Помилка', msg || 'Не вдалося підтвердити');
      }
    }
  }

  // ── New flow: Make call ──
  function handleCall() {
    if (!contactPhone) return;
    callingRef.current = true;
    if (myResponse && myResponse.status === 'RESPONDED') {
      markCallMade(order.id, myResponse.id, token)
        .then((resp) => setMyResponse(resp))
        .catch(() => {});
    }
    Linking.openURL(`tel:${contactPhone}`);
  }

  // ── New flow: Submit call result ──
  async function handleCallResult(result) {
    if (callResultLoading) return;
    setCallResultLoading(true);
    try {
      const resp = await submitCallResult(order.id, myResponse.id, token, result);
      setMyResponse(resp);
      setShowResultScreen(false);
      if (result === 'declined') {
        navigation.goBack();
      }
    } catch (err) {
      Alert.alert('Помилка', err?.message || 'Не вдалося зберегти результат');
    } finally {
      setCallResultLoading(false);
    }
  }

  // ── New flow: Cancel request ──
  async function handleWithdraw() {
    try {
      await withdrawResponse(order.id, myResponse.id, token);
      setMyResponse(null);
    } catch (err) {
      Alert.alert('Помилка', err?.message || 'Не вдалося відкликати відгук');
    }
  }

  // ── New flow: Re-call from DISCUSSING ──
  function handleReCall() {
    callingRef.current = true;
    Linking.openURL(`tel:${contactPhone}`);
  }

  // ── New flow: Agree from DISCUSSING ──
  async function handleAgreeFromDiscussing() {
    try {
      const resp = await submitCallResult(order.id, myResponse.id, token, 'agreed');
      setMyResponse(resp);
    } catch (err) {
      Alert.alert('Помилка', err?.message || 'Не вдалося підтвердити');
    }
  }

  // ── Customer: confirm/reject response ──
  async function handleConfirmResponse(responseId) {
    try {
      const updated = await confirmResponse(order.id, responseId, token);
      setOrder(updated);
      loadResponses();
    } catch (err) {
      Alert.alert('Помилка', err?.message || 'Не вдалося підтвердити');
    }
  }

  function openCounterOfferModal(response) {
    const baseValue = Number(response?.customerCounterPrice);
    const fallbackValue = Number(response?.finalPriceOffer);
    const initial = Number.isFinite(baseValue) && baseValue > 0
      ? String(Math.round(baseValue))
      : Number.isFinite(fallbackValue) && fallbackValue > 0
      ? String(Math.round(fallbackValue))
      : '';
    setCounterOfferResponse(response || null);
    setCounterOfferValue(initial);
    setCounterOfferModalVisible(true);
  }

  function closeCounterOfferModal() {
    if (counterOfferLoading) return;
    setCounterOfferModalVisible(false);
    setCounterOfferResponse(null);
    setCounterOfferValue('');
  }

  async function submitCounterOfferForSelected() {
    const value = Number(counterOfferValue);
    if (!Number.isFinite(value) || value <= 0 || !counterOfferResponse?.id) {
      Alert.alert('Помилка', 'Вкажіть коректну ціну');
      return;
    }
    try {
      setCounterOfferLoading(true);
      await submitCounterOffer(order.id, counterOfferResponse.id, token, String(Math.round(value)));
      closeCounterOfferModal();
      await refreshOrderState();
    } catch (err) {
      Alert.alert('Помилка', err?.message || 'Не вдалося надіслати контрпропозицію');
    } finally {
      setCounterOfferLoading(false);
    }
  }

  async function promptConfirmWithPrice(response) {
    const priceText = isCityOrder ? null : formatResponseFinalPrice(response);
    if (await confirmDialog(chooseDriverDialog(order, response?.driverName, priceText))) {
      handleConfirmResponse(response.id);
    }
  }

  async function promptRejectResponse(response) {
    if (await confirmDialog(rejectResponseDialog(order, response?.driverName))) {
      handleRejectResponse(response.id);
    }
  }

  async function handleDriverCounterDecision(decision) {
    if (!myResponse?.id) return;
    try {
      const result = await submitCounterDecision(order.id, myResponse.id, token, decision);
      if (decision === 'accept' && result?.id) {
        setOrder(result);
      } else if (decision === 'reject') {
        setMyResponse(result);
      }
      await refreshOrderState();
    } catch (err) {
      Alert.alert('Помилка', err?.message || 'Не вдалося обробити контрпропозицію');
    }
  }

  async function handleRejectResponse(responseId) {
    try {
      await rejectResponse(order.id, responseId, token);
      loadResponses();
    } catch (err) {
      Alert.alert('Помилка', err?.message || 'Не вдалося відхилити');
    }
  }

  // ── Legacy actions ──
  async function accept() {
    try {
      const payload =
        order.agreedPrice && finalPrice !== '' && !Number.isNaN(Number(finalPrice))
          ? { finalPrice: String(Math.round(Number(finalPrice))) }
          : {};
      const options = {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
      };
      if (Object.keys(payload).length) {
        options.body = JSON.stringify(payload);
      }
      await apiFetch(`/orders/${order.id}/accept`, options);
      navigation.navigate('Main', { screen: 'MyOrders' });
    } catch (err) {
      console.log(err);
    }
  }

  async function reserve() {
    try {
      const payload =
        order.agreedPrice && finalPrice !== '' && !Number.isNaN(Number(finalPrice))
          ? { finalPrice: String(Math.round(Number(finalPrice))) }
          : {};
      const options = {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
      };
      if (Object.keys(payload).length) {
        options.body = JSON.stringify(payload);
      }
      const data = await apiFetch(`/orders/${order.id}/reserve`, options);
      setReserved(true);
      setPhone(data.phone);
      setCustomerName(data.name);
      try {
        const stored = await AsyncStorage.getItem('reservedPhones');
        if (isAccountSessionUnavailable(token)) return;
        const map = stored ? JSON.parse(stored) : {};
        if (data.phone) {
          map[order.id] = { phone: data.phone, name: data.name };
          await AsyncStorage.setItem('reservedPhones', JSON.stringify(map));
        }
      } catch {}
      if (data.order && data.order.reservedUntil)
        setReservedUntil(new Date(data.order.reservedUntil));
    } catch (err) {
      console.log(err);
    }
  }

  async function cancelReserve() {
    try {
      await apiFetch(`/orders/${order.id}/cancel-reserve`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
      });
      setReserved(false);
      setPhone(null);
      setCustomerName(null);
      setReservedUntil(null);
      setTimeLeft(null);
      try {
        const stored = await AsyncStorage.getItem('reservedPhones');
        if (isAccountSessionUnavailable(token)) return;
        const map = stored ? JSON.parse(stored) : {};
        if (map[order.id]) {
          delete map[order.id];
          await AsyncStorage.setItem('reservedPhones', JSON.stringify(map));
        }
      } catch {}
      navigation.goBack();
    } catch (err) {
      console.log(err);
    }
  }

  async function remove() {
    try {
      await apiFetch(`/orders/${order.id}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${token}` },
      });
      Alert.alert('Замовлення видалено');
      navigation.goBack();
    } catch (err) {
      Alert.alert('Не вдалося видалити замовлення', err?.message || 'Спробуйте ще раз');
    }
  }

  function edit() {
    navigation.navigate('EditOrder', { order });
  }

  function confirmDelete() {
    confirmDialog(deleteOrderDialog(order)).then((ok) => {
      if (ok) remove();
    });
  }

  function confirmAction(message) {
    return new Promise((resolve) => {
      confirmDialog(message).then(resolve);
    });
  }

  async function updateStatus(id, status) {
    try {
      const updated = await patchOrderStatus({ id, status, token });
      setOrder(updated);
      return updated;
    } catch (err) {
      console.log(err);
      infoDialog({
        title: 'Не вдалося оновити статус',
        message: loadErrorMessage(err, 'Спробуйте ще раз.'),
        tone: 'error',
      });
      return null;
    }
  }

  // Dialogs show the human order number; screen actions often only pass the id.
  function dialogTarget(orderOrId) {
    if (orderOrId && typeof orderOrId === 'object') return orderOrId;
    return order?.id === orderOrId ? order : orderOrId;
  }

  // One bottom sheet: confirm + optional photos; photos survive a failed upload.
  async function markReceived(id) {
    const updated = await requestStatusChange(dialogTarget(id), 'IN_PROGRESS');
    if (updated) setOrder(updated);
  }

  function showCompletionCelebration(orderLike) {
    setCompletionCelebration({
      id: orderLike?.id ?? Date.now(),
      earnings: getOrderCompletionEarnings(orderLike),
      rateOrder: orderLike,
    });
  }

  function openRateUser(orderLike, targetRole) {
    const target =
      targetRole === 'CUSTOMER'
        ? orderLike?.customer
        : orderLike?.driver || orderLike?.candidateDriver || orderLike?.reservedDriver;
    const toUserId =
      targetRole === 'CUSTOMER'
        ? orderLike?.customerId || target?.id
        : orderLike?.driverId || target?.id;
    if (!orderLike?.id || !toUserId) return;
    navigation.navigate('RateUser', {
      orderId: orderLike.id,
      orderNumber: orderDisplayNumber(orderLike),
      toUserId,
      targetName: target?.name,
      targetRole,
    });
  }

  async function markDelivered(orderOrId) {
    const updated = await requestStatusChange(dialogTarget(orderOrId), 'DELIVERED');
    if (updated) {
      setOrder(updated);
      // Rating opens after the driver closes the celebration, not underneath it.
      showCompletionCelebration(updated);
    }
  }

  async function confirmDelivery(orderOrId) {
    const id = typeof orderOrId === 'object' ? orderOrId?.id : orderOrId;
    if (await confirmAction(confirmDeliveryDialog(dialogTarget(orderOrId)))) {
      const updated = await updateStatus(id, 'COMPLETED');
      if (updated) {
        openRateUser(updated || orderOrId, 'DRIVER');
      }
    }
  }

  async function moveOrderToHistory(orderOrId) {
    const id = typeof orderOrId === 'object' ? orderOrId?.id : orderOrId;
    if (await confirmAction(moveToHistoryDialog(dialogTarget(orderOrId)))) {
      const updated = await updateStatus(id, 'COMPLETED');
      if (updated) {
        openRateUser(updated || orderOrId, 'DRIVER');
      }
    }
  }

  async function confirmDriver() {
    try {
      const updated = await apiFetch(`/orders/${order.id}/confirm-driver`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
      });
      setOrder(updated);
    } catch (err) {
      console.log(err);
    }
  }

  async function rejectDriver() {
    try {
      const updated = await apiFetch(`/orders/${order.id}/reject-driver`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
      });
      setOrder(updated);
    } catch (err) {
      console.log(err);
    }
  }

  async function handleCancelConfirmedDriver() {
    if (!(await confirmDialog(cancelDriverDialog(order)))) return;
    try {
      const updated = await cancelConfirmedDriver(order.id, token);
      setOrder(updated);
      if (useNewFlow) {
        loadResponses();
      }
    } catch (err) {
      Alert.alert('Помилка', err?.message || 'Не вдалося скасувати водія');
    }
  }

  // Порівняння цін, коли замовник запропонував іншу ціну водію.
  function getCounterOfferPrices() {
    const offered = Number(myResponse?.customerCounterPrice);
    const ownCandidates = [myResponse?.finalPriceOffer, order?.finalPrice, order?.price].map(Number);
    const own = ownCandidates.find((value) => Number.isFinite(value) && value > 0);
    return {
      offered: Number.isFinite(offered) && offered > 0 ? Math.round(offered) : null,
      own: own ? Math.round(own) : null,
    };
  }

  function renderCounterOfferCard() {
    if (role !== 'DRIVER' || effectiveMyResponseStatus !== 'COUNTER_OFFERED') return null;
    const { offered, own } = getCounterOfferPrices();
    const diff = offered && own ? own - offered : 0;
    return (
      <View style={styles.counterCard}>
        <Text style={styles.counterCardTitle}>Замовник пропонує іншу ціну</Text>
        <View style={styles.counterPricesRow}>
          {own ? (
            <View>
              <Text style={styles.counterPriceLabel}>Ваша ціна</Text>
              <Text style={styles.counterOwnPrice}>{formatMoneyUah(own)}</Text>
            </View>
          ) : <View />}
          <View style={styles.counterOfferedCol}>
            <Text style={styles.counterPriceLabel}>Ціна замовника</Text>
            <Text style={styles.counterOfferedPrice}>{offered ? formatMoneyUah(offered) : '—'}</Text>
          </View>
        </View>
        {diff !== 0 && (
          <Text style={styles.counterDiff}>
            {diff > 0
              ? `На ${formatMoneyUah(diff)} менше, ніж ви просили`
              : `На ${formatMoneyUah(-diff)} більше, ніж ви просили`}
          </Text>
        )}
      </View>
    );
  }

  async function confirmRejectCounterOffer() {
    if (await confirmDialog(rejectCounterOfferDialog(order))) {
      handleDriverCounterDecision('reject');
    }
  }


  // ── Render: Post-call result screen ──
  // Три однакові рядки-варіанти з поясненням усередині; головний варіант виділено.
  const CALL_RESULT_OPTIONS = [
    { key: 'agreed', title: 'Домовились', hint: 'Замовник отримає запит на підтвердження', primary: true },
    { key: 'discussing', title: 'Ще обговорюємо', hint: 'Замовлення лишиться у вас в «На підтвердженні»' },
    { key: 'declined', title: 'Не підходить', hint: 'Повернетесь до пошуку замовлень' },
  ];

  function renderResultScreen() {
    const route = `${order.pickupCity || order.pickupLocation} → ${order.dropoffCity || order.dropoffLocation}`;
    const priceText = isCityOrder
      ? formatCityOfferSummary(myResponse) || formatOrderPriceValue(order)
      : formatResponseFinalPrice(myResponse);
    return (
      <View style={styles.resultOverlay}>
        <Text style={styles.resultTitle} accessibilityRole="header">Як пройшла розмова?</Text>

        <View style={styles.resultCard}>
          <Text style={styles.resultRouteText} numberOfLines={2}>{route}</Text>
          <Text style={styles.resultPriceText}>{priceText || 'Пропозицію ще не надіслано'}</Text>
        </View>

        {CALL_RESULT_OPTIONS.map((opt) => (
          <TouchableOpacity
            key={opt.key}
            onPress={() => handleCallResult(opt.key)}
            disabled={callResultLoading}
            activeOpacity={0.7}
            accessibilityRole="button"
            accessibilityLabel={`${opt.title}. ${opt.hint}`}
            accessibilityState={{ disabled: callResultLoading }}
            style={[
              styles.resultOption,
              opt.primary && styles.resultOptionPrimary,
              callResultLoading && { opacity: 0.6 },
            ]}
          >
            <View style={{ flex: 1 }}>
              <Text style={styles.resultOptionTitle}>{opt.title}</Text>
              <Text style={styles.resultOptionHint}>{opt.hint}</Text>
            </View>
            <Ionicons name="chevron-forward" size={20} color={opt.primary ? colors.green : colors.gray500} />
          </TouchableOpacity>
        ))}

        <TouchableOpacity
          onPress={() => setShowResultScreen(false)}
          style={styles.resultClose}
          accessibilityRole="button"
        >
          <Text style={styles.resultCloseText}>Закрити</Text>
        </TouchableOpacity>
      </View>
    );
  }

  // ── Render: Actions (footer buttons) ──
  function renderOwnOrderNotice() {
    return (
      <View style={styles.ownOrderNotice}>
        <Ionicons name="information-circle-outline" size={20} color="#1D5FC4" />
        <Text style={styles.ownOrderNoticeText}>
          Це ваше замовлення. Відгукуватися на нього можуть інші водії.
        </Text>
      </View>
    );
  }

  function renderTransitActions() {
    const toPickup = order.status === 'ACCEPTED';
    return (
      <View key="transit" style={styles.transitActions}>
        <AppButton
          title={toPickup ? 'Вантаж отримано' : 'Вантаж доставлено'}
          onPress={() => (toPickup ? markReceived(order.id) : markDelivered(order))}
          style={styles.transitPrimary}
        />
        <View style={styles.transitRow}>
          {contactPhone ? (
            <AppButton
              title="Подзвонити"
              variant="secondary"
              size="small"
              fullWidth={false}
              style={styles.transitSecondary}
              accessibilityLabel="Подзвонити замовнику"
              onPress={() => Linking.openURL(`tel:${contactPhone}`)}
            />
          ) : null}
          <AppButton
            title="Маршрут"
            variant="secondary"
            size="small"
            fullWidth={false}
            style={styles.transitSecondary}
            accessibilityLabel={toPickup ? 'Маршрут до місця завантаження' : 'Маршрут до місця розвантаження'}
            onPress={() =>
              openLocationInMaps(
                toPickup
                  ? {
                      address: order.pickupLocation || order.pickupAddress || pickupAddressDisplay,
                      city: order.pickupCity,
                      lat: order.pickupLat,
                      lon: order.pickupLon,
                    }
                  : {
                      address: order.dropoffLocation || order.dropoffAddress || dropoffAddressDisplay,
                      city: order.dropoffCity,
                      lat: order.dropoffLat,
                      lon: order.dropoffLon,
                    }
              )
            }
          />
        </View>
      </View>
    );
  }

  function renderActions() {
    if (role === 'DRIVER' && isOwnOrder) return renderOwnOrderNotice();
    const buttons = [];

    if (useNewFlow && role === 'DRIVER') {
      // New response flow
      if (!myResponse && order.status === 'CREATED') {
        // Not yet responded
        // Дві дії в один ряд, щоб панель не займала пів екрана.
        buttons.push(
          <View key="respond-row" style={styles.respondRow}>
            {FEATURE_FLAGS.SECONDARY_CTA && (
              <AppButton
                title="Підтвердити відразу"
                onPress={handleRespondImmediate}
                variant="secondary"
                size="small"
                fullWidth={false}
                disabled={respondLoading}
                style={styles.respondSecondary}
                textStyle={{ fontSize: 14 }}
              />
            )}
            <AppButton
              title="Відгукнутися"
              onPress={handleRespond}
              variant="success"
              size="small"
              fullWidth={false}
              disabled={respondLoading}
              style={styles.respondPrimary}
              textStyle={{ fontSize: 16, fontWeight: '700' }}
            />
          </View>
        );
        return buttons;
      }

      if (myResponse) {
        const rs = effectiveMyResponseStatus || myResponse.status;

        if (rs === 'RESPONDED') {
          buttons.push(
            <AppButton
              key="call"
              title="Подзвонити замовнику"
              onPress={handleCall}
              variant="success"
            />
          );
          buttons.push(
            <TouchableOpacity key="already-called" onPress={() => setShowResultScreen(true)} style={{ marginTop: 4, alignItems: 'center', paddingVertical: 10 }} accessibilityRole="button">
              <Text style={{ color: colors.green, fontSize: 15, fontWeight: '600' }}>Вказати результат дзвінка</Text>
            </TouchableOpacity>
          );
          return buttons;
        }

        if (rs === 'CALL_MADE') {
          buttons.push(
            <AppButton
              key="result"
              title="Вказати результат розмови"
              onPress={() => setShowResultScreen(true)}
              variant="success"
            />
          );
          return buttons;
        }

        if (rs === 'PENDING_CONFIRM') {
          const mins = confirmTimeLeft !== null ? Math.ceil(confirmTimeLeft / 60000) : null;
          buttons.push(
            <View key="pending-info" style={styles.pendingInfoBox}>
              {/* <Text style={styles.pendingInfoIcon}>⏳</Text> */}
              <View style={{ flex: 1 }}>
                <Text style={styles.pendingInfoTitle}>Очікується рішення замовника</Text>
                {mins !== null && mins > 0 && (
                  <Text style={styles.pendingInfoTimer}>
                    Залишилось {Math.floor(mins)} хв
                  </Text>
                )}
                <Text style={styles.pendingInfoSub}>Замовник має підтвердити протягом 30 хвилин</Text>
              </View>
            </View>
          );
          buttons.push(
            <AppButton
              key="cancel-request"
              title="Скасувати запит"
              onPress={handleWithdraw}
              variant="dangerOutline"
              size="small"
            />
          );
          return buttons;
        }

        if (rs === 'COUNTER_OFFERED') {
          const { offered } = getCounterOfferPrices();
          buttons.push(
            <AppButton
              key="counter-offer-accept"
              title={offered ? `Погодитись на ${formatMoneyUah(offered)}` : 'Погодитись'}
              onPress={() => handleDriverCounterDecision('accept')}
            />
          );
          buttons.push(
            <AppButton
              key="counter-offer-propose"
              title="Запропонувати свою ціну"
              variant="secondary"
              onPress={() => openCounterOfferModal(myResponse)}
            />
          );
          buttons.push(
            <AppButton
              key="counter-offer-reject"
              title="Відмовитися від замовлення"
              variant="text"
              size="small"
              textStyle={{ color: colors.danger }}
              onPress={confirmRejectCounterOffer}
            />
          );
          return buttons;
        }

        if (rs === 'DISCUSSING') {
          const minsLeft = formatMinutesLeft(myResponse.expiresAt);
          buttons.push(
            <View key="discussing-info" style={styles.discussingInfoBox}>
              <StatusChip label="Обговорення" tone="action" />
              {minsLeft !== null && minsLeft > 0 && (
                <Text style={{ fontSize: 13, color: '#92400E', marginTop: 4 }}>
                  Залишилось {minsLeft} хв
                </Text>
              )}
              <Text style={styles.statusHint}>
                Ви можете продовжити пошук інших замовлень
              </Text>
            </View>
          );
          buttons.push(
            <AppButton
              key="recall"
              title="Подзвонити ще раз"
              onPress={handleReCall}
              variant="success"
            />
          );
          buttons.push(
            <AppButton
              key="agree-discussing"
              title="Домовились, виконаю"
              onPress={handleAgreeFromDiscussing}
              variant="secondary"
              size="small"
            />
          );
          return buttons;
        }
      }

      // Execution flow (after ACCEPTED): one big status button, then call and route
      // as equal secondary buttons, so the driver can use them one-handed.
      if (
        effectiveMyResponseStatus === 'CONFIRMED' &&
        (order.status === 'ACCEPTED' || order.status === 'IN_PROGRESS')
      ) {
        buttons.push(renderTransitActions());
      }
    } else if (!useNewFlow && role === 'DRIVER') {
      // Legacy flow
      if (!order.driverId) {
        if (!reserved) {
          buttons.push(
            <AppButton key="reserve" title="Резерв 10 хв" onPress={reserve} variant="success" />
          );
        } else {
          buttons.push(
            <AppButton key="cancel" title="Відмінити резерв" onPress={cancelReserve} variant="danger" />
          );
        }
        buttons.push(
          <AppButton key="take" title="Взяти" onPress={accept} variant="warning" />
        );
      }
      if (order.status === 'ACCEPTED') {
        buttons.push(
          <AppButton key="received" title="Вантаж отримано" onPress={() => markReceived(order.id)} />
        );
      }
      if (order.status === 'IN_PROGRESS') {
        buttons.push(
          <AppButton key="delivered" title="Вантаж доставлено" onPress={() => markDelivered(order)} />
        );
      }
    }

    if (role === 'CUSTOMER') {
      if (order.status === 'ACCEPTED' && order.driverId) {
        buttons.push(
          <AppButton
            key="driver-refusal"
            title="Відмовитися від водія"
            onPress={handleCancelConfirmedDriver}
            variant="dangerOutline"
          />
        );
      } else if (order.status === 'DELIVERED') {
        buttons.push(
          <AppButton key="confirm" title="Підтвердити доставку" onPress={() => confirmDelivery(order)} />
        );
      } else if (canCustomerMoveInProgressOrderToHistory(order, role, nowMs)) {
        buttons.push(
          <AppButton
            key="move-to-history"
            title={MOVE_TO_HISTORY_TITLE}
            onPress={() => moveOrderToHistory(order)}
            variant="secondary"
          />
        );
      } else if (order.status === 'IN_PROGRESS') {
        const waitText = getMoveToHistoryWaitText(order, role, nowMs);
        if (waitText) {
          buttons.push(
            <Text key="move-to-history-wait" style={styles.ctaHint}>{waitText}</Text>
          );
        }
      } else if (!useNewFlow && order.status === 'PENDING') {
        buttons.push(
          <View key="pending" style={styles.actionRow}>
            <AppButton title="Прийняти" onPress={confirmDriver} style={styles.smallBtn} />
            <AppButton title="Відхилити" onPress={rejectDriver} variant="danger" style={styles.smallBtn} />
          </View>
        );
      } else if (!useNewFlow && order.status === 'CREATED' && order.reservedBy) {
        buttons.push(
          <AppButton key="cancel-reserve" title="Відмінити резерв" onPress={cancelReserve} variant="danger" />
        );
      }
    }

    return buttons.length > 0 ? buttons : <View style={{ height: 24 }} />;
  }

  function renderCityDriverActions() {
    if (role === 'DRIVER' && isOwnOrder) return renderOwnOrderNotice();
    const buttons = [];

    if (!myResponse && order.status === 'CREATED') {
      buttons.push(
        <View key="city-offer-form" style={styles.cityOfferForm}>
          <TouchableOpacity
            style={styles.cityOfferToggle}
            activeOpacity={0.85}
            onPress={() => setCityOfferExpanded((prev) => !prev)}
            accessibilityRole="button"
            accessibilityState={{ expanded: cityOfferExpanded }}
          >
            <View style={{ flex: 1 }}>
              <Text style={styles.cityOfferToggleTitle}>Ваша пропозиція</Text>
              {!cityOfferExpanded && cityOfferValid ? (
                <Text style={styles.cityOfferSummaryLine}>
                  {formatMoneyUah(cityHourlyRate)}/год · мін {cityMinHours} год · {CITY_ARRIVAL_ETA_LABELS[cityArrivalEta] || ''}
                </Text>
              ) : null}
            </View>
            <Ionicons
              name={cityOfferExpanded ? 'chevron-up' : 'chevron-down'}
              size={20}
              color="#1E3A8A"
            />
          </TouchableOpacity>

          {cityOfferExpanded && (
            <>
              <Text style={styles.cityOfferLabel}>Ставка, грн/год</Text>
              <AppInput
                keyboardType="numeric"
                placeholder="Наприклад: 450"
                value={cityHourlyRate}
                onChangeText={(value) => setCityHourlyRate(value.replace(/[^\d]/g, ''))}
                style={styles.cityOfferInput}
              />
              <Text style={styles.cityOfferLabel}>Мінімум годин</Text>
              <AppInput
                keyboardType="numeric"
                placeholder="Наприклад: 2"
                value={cityMinHours}
                onChangeText={(value) => setCityMinHours(value.replace(/[^\d]/g, ''))}
                style={styles.cityOfferInput}
              />
              <Text style={styles.cityOfferLabel}>Час прибуття</Text>
              <View style={styles.cityEtaWrap}>
                {CITY_ARRIVAL_ETA_OPTIONS.map((eta) => (
                  <TouchableOpacity
                    key={eta.value}
                    style={[
                      styles.cityEtaChip,
                      cityArrivalEta === eta.value && styles.cityEtaChipActive,
                    ]}
                    onPress={() => setCityArrivalEta(eta.value)}
                    accessibilityRole="radio"
                    accessibilityState={{ selected: cityArrivalEta === eta.value }}
                  >
                    <Text
                      style={[
                        styles.cityEtaChipText,
                        cityArrivalEta === eta.value && styles.cityEtaChipTextActive,
                      ]}
                    >
                      {eta.label}
                    </Text>
                  </TouchableOpacity>
                ))}
              </View>
              {cityOfferTotalPreview !== null && (
                <Text style={styles.cityOfferTotalText}>
                  Разом від {formatMoneyUah(cityOfferTotalPreview)} · {cityMinHours} год × {formatMoneyUah(cityHourlyRate)}
                </Text>
              )}
            </>
          )}
        </View>
      );
      buttons.push(
        <AppButton
          key="city-respond"
          title="Запропонувати ціну"
          onPress={handleRespond}
          variant="success"
          disabled={respondLoading || !cityOfferValid}
        />
      );
      buttons.push(
        <Text key="city-hint" style={styles.ctaHint}>
          {cityOfferValid
            ? 'Замовник отримає вашу пропозицію і підтвердить її в застосунку'
            : 'Вкажіть ставку й мінімум годин, щоб надіслати пропозицію'}
        </Text>
      );
      return buttons;
    }

    if ((effectiveMyResponseStatus || myResponse?.status) === 'PENDING_CONFIRM') {
      const mins = confirmTimeLeft !== null ? Math.ceil(confirmTimeLeft / 60000) : null;
      buttons.push(
        <View key="pending-info-city" style={styles.pendingInfoBox}>
          <Text style={styles.pendingInfoIcon}>{responseStatusIconsSafe.PENDING_CONFIRM}</Text>
          <View style={{ flex: 1 }}>
            <Text style={styles.pendingInfoTitle}>Очікується рішення замовника</Text>
            {mins !== null && mins > 0 && (
              <Text style={styles.pendingInfoTimer}>
                Залишилось {Math.floor(mins)} хв
              </Text>
            )}
          </View>
        </View>
      );
      buttons.push(
        <AppButton
          key="cancel-request-city"
          title="Скасувати запит"
          onPress={handleWithdraw}
          variant="dangerOutline"
          size="small"
        />
      );
      return buttons;
    }

    if (
      effectiveMyResponseStatus === 'CONFIRMED' &&
      (order.status === 'ACCEPTED' || order.status === 'IN_PROGRESS')
    ) {
      buttons.push(renderTransitActions());
      return buttons;
    }

    return buttons.length > 0 ? buttons : <View style={{ height: 24 }} />;
  }

  function renderActionsV2() {
    if (useNewFlow && role === 'DRIVER' && isCityOrder) {
      return renderCityDriverActions();
    }
    return renderActions();
  }

  // ── Render: Customer response list ──
  function renderCustomerResponses() {
    if (!useNewFlow || role !== 'CUSTOMER' || !responses.length) return null;
    const hasConfirmedDriver =
      ['ACCEPTED', 'IN_PROGRESS', 'DELIVERED', 'COMPLETED'].includes(order.status) ||
      responses.some((r) => r.status === 'CONFIRMED');
    if (hasConfirmedDriver) return null;
    const activeResponses = responses.filter(
      (r) => !['DECLINED', 'EXPIRED', 'REJECTED'].includes(r.status)
    );
    if (!activeResponses.length) return null;

    // Число для порівняння: зустрічна ціна замовника, інакше ціна водія (для міських — сума за мінімум).
    const valueOf = (resp) => {
      const raw = !isCityOrder && resp.status === 'COUNTER_OFFERED' && Number(resp.customerCounterPrice) > 0
        ? resp.customerCounterPrice
        : isCityOrder ? Number(resp.hourlyRate) * Number(resp.minHours) : resp.finalPriceOffer;
      const n = Number(raw);
      return Number.isFinite(n) && n > 0 ? n : null;
    };
    const sorted = [...activeResponses].sort((a, b) => (valueOf(a) ?? Infinity) - (valueOf(b) ?? Infinity));
    const values = sorted.map(valueOf).filter((v) => v !== null);
    const cheapest = sorted.length > 1 && values.length > 1 && Math.min(...values) < Math.max(...values)
      ? Math.min(...values)
      : null;

    return (
      <View style={styles.responsesCard}>
        <View style={styles.responsesHead}>
          <Text style={styles.responsesTitle}>Пропозиції водіїв</Text>
          <View style={styles.responsesCount}><Text style={styles.responsesCountText}>{activeResponses.length}</Text></View>
        </View>
        <Text style={styles.responsesSubtitle}>
          {activeResponses.length > 1 ? 'Порівняйте пропозиції й оберіть водія' : 'Оберіть водія або запропонуйте свою ціну'}
        </Text>
        {sorted.map((resp, index) => {
          const value = valueOf(resp);
          const isCheapest = cheapest !== null && value === cheapest;
          const waiting = !isCityOrder && resp.status === 'COUNTER_OFFERED';
          const canSelect = ['RESPONDED', 'CALL_MADE', 'PENDING_CONFIRM', 'DISCUSSING'].includes(resp.status);
          const primary = index === 0 && canSelect;
          const statusText = resp.status && resp.status !== 'RESPONDED' && !waiting
            ? responseStatusLabelsCustomer[resp.status] || resp.status
            : null;
          const driverPrice = formatResponseFinalPrice(resp);
          const initials = String(resp.driverName || 'Водій')
            .split(/\s+/).filter(Boolean).slice(0, 2).map((p) => p[0]).join('').toUpperCase();

          return (
            <View key={resp.id} style={[styles.responseItem, index === 0 && styles.responseItemFirst, waiting && styles.responseItemWaiting]}>
              <View style={styles.responseDriverRow}>
                <TouchableOpacity
                  style={styles.responseDriverInfo}
                  onPress={() => resp.driver && navigation.navigate('DriverProfile', { driver: resp.driver })}
                  activeOpacity={0.7}
                  accessibilityRole="button"
                  accessibilityLabel={`Профіль водія ${resp.driverName || ''}`}
                >
                  <View style={styles.responseAvatar}><Text style={styles.responseAvatarText}>{initials}</Text></View>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.responseDriverName} numberOfLines={1}>{resp.driverName || 'Водій'}</Text>
                    <RatingSummary
                      rating={resp.driverRating}
                      ratingCount={resp.driverRatingCount ?? resp.driver?.ratingCount}
                      completedOrders={resp.driverCompletedOrders ?? resp.driver?.completedOrders}
                      style={styles.responseRatingSummary}
                    />
                    {statusText && <Text style={styles.responseStatusBadge}>{statusText}</Text>}
                  </View>
                </TouchableOpacity>
                <View style={styles.responsePriceCol}>
                  {isCityOrder ? (
                    value ? <Text style={styles.responsePrice}>від {formatMoneyUah(value)}</Text> : null
                  ) : waiting ? (
                    <>
                      {driverPrice && <Text style={styles.responsePriceOld}>{driverPrice}</Text>}
                      <Text style={styles.responsePrice}>{formatMoneyUah(resp.customerCounterPrice)}</Text>
                    </>
                  ) : (
                    <Text style={styles.responsePrice}>{driverPrice || 'Договірна'}</Text>
                  )}
                  {isCheapest && <Text style={styles.cheapestBadge}>Найдешевше</Text>}
                </View>
              </View>

              {isCityOrder && formatCityOfferSummary(resp) && (
                <Text style={styles.cityOfferSummary}>{formatCityOfferSummary(resp)}</Text>
              )}

              {waiting && (
                <View style={styles.counterPendingBox}>
                  <Ionicons name="time-outline" size={16} color="#8A5200" />
                  <Text style={styles.counterPendingText}>Ви запропонували іншу ціну. Чекаємо рішення водія.</Text>
                </View>
              )}

              {canSelect && (
                <>
                  {/* Equal-width row: secondary action on the left, "Обрати" on the right. */}
                  <View style={styles.responseActions}>
                    {isCityOrder ? (
                      <AppButton
                        title="Відхилити"
                        onPress={() => promptRejectResponse(resp)}
                        variant="dangerOutline"
                        size="small"
                        fullWidth={false}
                        style={styles.responseActionButton}
                      />
                    ) : (
                      <AppButton
                        title="Інша ціна"
                        onPress={() => openCounterOfferModal(resp)}
                        variant="secondary"
                        size="small"
                        fullWidth={false}
                        style={styles.responseActionButton}
                      />
                    )}
                    <AppButton
                      title="Обрати"
                      onPress={() => promptConfirmWithPrice(resp)}
                      variant={primary ? 'success' : 'secondary'}
                      size="small"
                      fullWidth={false}
                      style={styles.responseActionButton}
                    />
                    {resp.driverPhone && (
                      <TouchableOpacity
                        onPress={() => Linking.openURL(`tel:${resp.driverPhone}`)}
                        style={styles.responseCall}
                        accessibilityRole="button"
                        accessibilityLabel="Подзвонити водію"
                      >
                        <Ionicons name="call-outline" size={20} color={colors.green} />
                      </TouchableOpacity>
                    )}
                  </View>
                  {!isCityOrder && (
                    <TouchableOpacity
                      onPress={() => promptRejectResponse(resp)}
                      style={styles.responseRejectLink}
                      accessibilityRole="button"
                    >
                      <Text style={[styles.responseLinkText, { color: colors.danger }]}>Відхилити пропозицію</Text>
                    </TouchableOpacity>
                  )}
                </>
              )}
            </View>
          );
        })}
      </View>
    );
  }

  function renderPhotoSection(title, photos) {
    if (!Array.isArray(photos) || photos.length === 0) return null;
    return (
      <View key={title} style={styles.photoSection}>
        <Text style={styles.photoSectionTitle}>{title}</Text>
        <ScrollView horizontal style={{ marginTop: 6 }}>
          {photos.map((photoPath, index) => {
            const uri = fullPhotoUrl(photoPath);
            if (!uri) return null;
            return (
              <TouchableOpacity key={`${title}-${index}`} onPress={() => setPreviewPhotoUri(uri)}>
                <Image source={{ uri }} style={styles.photo} />
              </TouchableOpacity>
            );
          })}
        </ScrollView>
      </View>
    );
  }

  if (!order) {
    const retryOrderLoad = async () => {
      setOrderRetrying(true);
      try {
        await refreshOrderState();
      } finally {
        setOrderRetrying(false);
      }
    };
    return (
      <SafeAreaView style={styles.container}>
        <View style={styles.appBar}>
          <TouchableOpacity
            onPress={() => navigation.goBack()}
            style={styles.iconButton}
            accessibilityRole="button"
            accessibilityLabel="Назад"
          >
            <Ionicons name="arrow-back" size={24} color="#111827" />
          </TouchableOpacity>
          <Text style={styles.title}>Замовлення</Text>
          <View style={{ width: 44 }} />
        </View>
        {orderLoadError ? (
          <LoadErrorNotice
            variant="card"
            title="Не вдалося завантажити замовлення"
            message={orderLoadError}
            onRetry={retryOrderLoad}
            retrying={orderRetrying}
          />
        ) : (
          <ActivityIndicator size="large" color={colors.green} />
        )}
      </SafeAreaView>
    );
  }

  // Post-call result screen overlay
  if (showResultScreen && useNewFlow && !isCityOrder) {
    return (
      <Screen>
        <SafeAreaView style={styles.container}>
          {renderResultScreen()}
        </SafeAreaView>
      </Screen>
    );
  }

  const actions = renderActionsV2();
  // До відгуку водій спершу вказує ціну, тож поле стоїть над кнопками.
  const priceBeforeActions = role === 'DRIVER' && !isCityOrder && order.status === 'CREATED' && !myResponse;
  const openedFromDateReminder = Boolean(notificationReminderStep);
  const orderDateOutdated = isOrderDateOutdated(order);
  const showDateUpdateHint =
    role === 'CUSTOMER' &&
    order.status === 'CREATED' &&
    !order.driverId &&
    (orderDateOutdated || openedFromDateReminder);
  const dateUpdateHintText = orderDateOutdated
    ? order.freeDate
      ? 'Термін актуальності вільної дати минув. Оновіть його, щоб водії знову бачили замовлення вище у списку.'
      : 'Дата завантаження вже минула. Замовлення опускається нижче у списку пошуку, доки ви не оновите дату.'
    : order.freeDate
      ? 'Перевірте, чи вільна дата ще актуальна. Якщо потрібно, оновіть її, щоб замовлення залишалось помітним для водіїв.'
      : 'Перевірте, чи дата завантаження ще актуальна. Якщо потрібно, оновіть її, щоб замовлення залишалось вище у списку.';

  const timingOptionDetail = formatTimingOptionDetail(order);
  const customerRating = Number(order?.customer?.rating);
  const receivedRatingTitle =
    role === 'CUSTOMER'
      ? 'Водій залишив вам оцінку'
      : 'Замовник залишив вам оцінку';
  const myRatingTitle =
    role === 'CUSTOMER'
      ? 'Ваша оцінка водію'
      : 'Ваша оцінка замовнику';
  const statusView = getOrderStatusView(
    { ...order, myResponseStatus: effectiveMyResponseStatus || order.myResponseStatus },
    role,
    new Date(nowMs)
  );
  const orderFacts = buildOrderFacts(order, cargoVolumeDisplay);
  const hasStageProgress = getOrderStageIndex(order.status) > 0;
  const stageHeadline = getStageHeadline(order.status, role);
  const stageSince = formatStageSince(order);
  const assignedDriverName =
    assignedDriver?.name || assignedDriver?.driverProfile?.fullName || 'Водій';
  const assignedDriverCar = [
    assignedDriver?.driverProfile?.carMake,
    assignedDriver?.driverProfile?.carModel,
  ]
    .filter(Boolean)
    .join(' ');

  return (
    <Screen disableKeyboardAvoiding>
      <SafeAreaView style={styles.container}>

      {!useNewFlow && reserved && timeLeft !== null && (
        <View style={styles.fixedTimer}>
          <Text style={styles.timerText}>
            {String(Math.floor(timeLeft / 60000)).padStart(2, '0')}:
            {String(Math.floor((timeLeft % 60000) / 1000)).padStart(2, '0')}
          </Text>
        </View>
      )}

      <ScrollView contentContainerStyle={[styles.scrollContent, { paddingBottom: actionHeight + actionAreaBottom + 16 }]}>

      <View style={styles.appBar}>
        <TouchableOpacity onPress={() => navigation.goBack()} style={styles.iconButton} accessibilityRole="button" accessibilityLabel="Назад">
          <Ionicons name="arrow-back" size={24} color="#111827" />
        </TouchableOpacity>
        <Text style={styles.title}>Замовлення № {orderDisplayNumber(order)}</Text>
        {/* Same rule as the orders list: only a new order without a driver can be edited or deleted. */}
        {role === 'CUSTOMER' && !order.driverId && order.status === 'CREATED' ? (
          <View style={styles.appActions}>
            <TouchableOpacity onPress={edit} style={styles.iconButton} accessibilityRole="button" accessibilityLabel="Редагувати замовлення">
              <Ionicons name="pencil" size={20} color={colors.green} />
            </TouchableOpacity>
            <TouchableOpacity onPress={confirmDelete} style={styles.iconButton} accessibilityRole="button" accessibilityLabel="Видалити замовлення">
              <Ionicons name="trash" size={20} color={colors.red} />
            </TouchableOpacity>
          </View>
        ) : (
          <View style={{ width: 44 }} />
        )}
      </View>

      <View style={styles.statusCard}>
        {hasStageProgress ? (
          <>
            <View style={styles.stageHeaderRow}>
              <Text style={styles.stageHeadline}>{stageHeadline || statusView.label}</Text>
              {stageSince ? <Text style={styles.statusDate}>з {stageSince}</Text> : null}
            </View>
            <OrderStageProgress status={order.status} style={styles.stageProgress} />
          </>
        ) : (
          <View style={styles.stageHeaderRow}>
            <StatusChip label={statusView.label} tone={statusView.tone} />
            <Text style={styles.statusDate}>
              створено {formatDateTimeLocal(order.createdAt)}
            </Text>
          </View>
        )}
        {useNewFlow && role === 'CUSTOMER' && order.status === 'CREATED' && (
          <Text style={{ fontSize: 13, color: '#6B7280', marginTop: 4 }}>
            {(() => {
              const interested = responses.filter((r) => !['DECLINED', 'EXPIRED', 'REJECTED'].includes(r.status)).length;
              if (interested === 0) return 'Очікуємо відгуки водіїв';
              return interestedDriversText(interested);
            })()}
          </Text>
        )}
      </View>

      {showDateUpdateHint && (
        <View style={styles.dateUpdateHintCard}>
          <View style={styles.dateUpdateHintHeader}>
            <Ionicons name="calendar-outline" size={22} color="#B45309" />
            <Text style={styles.dateUpdateHintTitle}>Оновіть дату замовлення</Text>
          </View>
          <Text style={styles.dateUpdateHintText}>{dateUpdateHintText}</Text>
          <TouchableOpacity
            style={styles.dateUpdateHintButton}
            onPress={edit}
            activeOpacity={0.85}
          >
            <Ionicons name="create-outline" size={18} color="#FFFFFF" />
            <Text style={styles.dateUpdateHintButtonText}>Оновити дату</Text>
          </TouchableOpacity>
        </View>
      )}

      {renderCounterOfferCard()}

      {role === 'DRIVER' && order.customer && !(showContact && contactPhone) && (
        <View style={styles.driverCard}>
          <View style={styles.driverRow}>
            <AccountAvatar account={order.customer} size={36} />
            <View style={{ marginLeft: 8, flex: 1 }}>
              <Text style={{ fontWeight: '700' }}>{order.customer.name || 'Замовник'}</Text>
              <RatingSummary
                label="Рейтинг замовника"
                subject="CUSTOMER"
                rating={customerRating}
                ratingCount={order?.customer?.ratingCount ?? order?.customerRatingCount}
                completedOrders={order?.customer?.completedOrders ?? order?.customerCompletedOrders}
              />
              {false && Number.isFinite(customerRating) && customerRating > 0 && (
                <Text style={{ color: '#6B7280', marginTop: 2 }}>
                  Рейтинг замовника: {customerRating.toFixed(1)}
                </Text>
              )}
            </View>
          </View>
        </View>
      )}

      {role === 'DRIVER' && showContact && contactPhone && (
        <View style={styles.driverCard}>
          <View style={styles.driverRow}>
            <AccountAvatar account={order.customer} size={36} />
            <View style={{ marginLeft: 8, flex: 1 }}>
              <Text>{contactName || 'Замовник'}</Text>
              <RatingSummary
                label="Рейтинг замовника"
                subject="CUSTOMER"
                rating={customerRating}
                ratingCount={order?.customer?.ratingCount ?? order?.customerRatingCount}
                completedOrders={order?.customer?.completedOrders ?? order?.customerCompletedOrders}
              />
              {false && Number.isFinite(customerRating) && customerRating > 0 && (
                <Text style={{ color: '#6B7280', marginTop: 2 }}>
                  Рейтинг замовника: {customerRating.toFixed(1)}
                </Text>
              )}
            </View>
            <TouchableOpacity
              onPress={useNewFlow ? handleCall : () => Linking.openURL(`tel:${contactPhone}`)}
              hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
              accessibilityRole="button"
              accessibilityLabel="Подзвонити замовнику"
            >
              <Ionicons name="call" size={28} color={colors.green} />
            </TouchableOpacity>
          </View>
        </View>
      )}

      {role === 'CUSTOMER' && assignedDriver && (
        <View style={styles.driverCard}>
          <View style={styles.driverRow}>
            <TouchableOpacity
              style={{ marginRight: 12 }}
              onPress={openDriverProfile}
              activeOpacity={0.8}
              accessibilityLabel="Профіль водія"
            >
              <AccountAvatar account={assignedDriver} photoUri={driverPhotoUri} size={48} />
            </TouchableOpacity>
            <TouchableOpacity style={{ flex: 1 }} onPress={openDriverProfile} activeOpacity={0.8}>
              <Text style={styles.personName}>{assignedDriverName}</Text>
              <RatingSummary
                rating={assignedDriver.rating}
                ratingCount={assignedDriver.ratingCount}
                completedOrders={assignedDriver.completedOrders}
              />
              {assignedDriverCar ? (
                <Text style={styles.personMeta}>{assignedDriverCar}</Text>
              ) : null}
            </TouchableOpacity>
            {assignedDriver.phone && (
              <AppButton
                title="Дзвінок"
                variant="secondary"
                size="small"
                fullWidth={false}
                onPress={() => Linking.openURL(`tel:${assignedDriver.phone}`)}
              />
            )}
          </View>
        </View>
      )}

      <OrderRatingCard title={receivedRatingTitle} rating={order.receivedRating} />
      <OrderRatingCard title={myRatingTitle} rating={order.myRating} />

      {renderCustomerResponses()}


      <View style={styles.detailsCard}>

      <View style={styles.routeBlock}>
        <View style={styles.routePoint}>
          <View style={[styles.routeDot, styles.routeDotFrom]} />
          <View style={styles.rowText}>
            <Text style={styles.routeLabel}>Звідки</Text>
            <Text style={styles.routeValue}>{pickupAddressDisplay}</Text>
          </View>
          <TouchableOpacity
            style={styles.mapIconBtn}
            onPress={() =>
              openLocationInMaps({
                address: order.pickupLocation || order.pickupAddress || pickupAddressDisplay,
                city: order.pickupCity,
                lat: order.pickupLat,
                lon: order.pickupLon,
              })
            }
            hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
            accessibilityLabel="Відкрити адресу завантаження на мапі"
          >
            <Ionicons name="navigate-circle-outline" size={26} color={colors.green} />
          </TouchableOpacity>
        </View>
        <View style={styles.routeConnector} />
        <View style={styles.routePoint}>
          <View style={[styles.routeDot, styles.routeDotTo]} />
          <View style={styles.rowText}>
            <Text style={styles.routeLabel}>Куди</Text>
            <Text style={styles.routeValue}>{dropoffAddressDisplay}</Text>
          </View>
          <TouchableOpacity
            style={styles.mapIconBtn}
            onPress={() =>
              openLocationInMaps({
                address: order.dropoffLocation || order.dropoffAddress || dropoffAddressDisplay,
                city: order.dropoffCity,
                lat: order.dropoffLat,
                lon: order.dropoffLon,
              })
            }
            hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
            accessibilityLabel="Відкрити адресу розвантаження на мапі"
          >
            <Ionicons name="navigate-circle-outline" size={26} color={colors.orange} />
          </TouchableOpacity>
        </View>
      </View>

      <View style={styles.factsGrid}>
        {orderFacts.map((fact) => (
          <View key={fact.key} style={styles.factCell}>
            <Text style={styles.factLabel}>{fact.label}</Text>
            <Text style={styles.factValue}>{fact.value}</Text>
          </View>
        ))}
      </View>

      {timingOptionDetail ? (
        <View style={styles.infoRow}>
          <Text style={styles.infoLabel}>Подача авто</Text>
          <Text style={styles.infoValue}>{timingOptionDetail}</Text>
        </View>
      ) : order.freeDate ? (
        <View style={styles.infoRow}>
          <Text style={styles.infoLabel}>Вільна дата</Text>
          <Text style={styles.infoValue}>
            {order.freeDateUntil
              ? `Актуально до ${formatDateTimeLocal(order.freeDateUntil)}`
              : 'Дата узгоджується окремо'}
          </Text>
        </View>
      ) : (
        <>
          <View style={styles.infoRow}>
            <Text style={styles.infoLabel}>Завантаження</Text>
            <Text style={styles.infoValue}>
              {formatDate(order.loadFrom)}, {formatTime(order.loadFrom)}–{formatTime(order.loadTo)}
            </Text>
          </View>
          <View style={styles.infoRow}>
            <Text style={styles.infoLabel}>Розвантаження</Text>
            <Text style={styles.infoValue}>
              {formatDate(order.unloadFrom)}, {formatTime(order.unloadFrom)}–{formatTime(order.unloadTo)}
            </Text>
          </View>
        </>
      )}

      {FEATURE_FLAGS.SHOW_CARGO_DIMENSIONS &&
        order.cargoLength && order.cargoWidth && order.cargoHeight ? (
        <View style={styles.infoRow}>
          <Text style={styles.infoLabel}>Габарити, Д × Ш × В</Text>
          <Text style={styles.infoValue}>
            {`${order.cargoLength} × ${order.cargoWidth} × ${order.cargoHeight} м`}
          </Text>
        </View>
      ) : FEATURE_FLAGS.SHOW_CARGO_DIMENSIONS && order.dimensions ? (
        <View style={styles.infoRow}>
          <Text style={styles.infoLabel}>Габарити</Text>
          <Text style={styles.infoValue}>{order.dimensions}</Text>
        </View>
      ) : null}

      <View style={styles.infoRow}>
        <Text style={styles.infoLabel}>Допомога з вантажем</Text>
        <Text style={styles.infoValue}>{formatLoadHelp(order)}</Text>
      </View>

      {order.cargoType ? (
        <View style={styles.infoRow}>
          <Text style={styles.infoLabel}>Що веземо</Text>
          <Text style={styles.infoValue}>{order.cargoType}</Text>
        </View>
      ) : null}

      {photoSections.map((section) => renderPhotoSection(section.title, section.photos))}

      {previewPhotoUri !== null && (
        <Modal visible transparent onRequestClose={closePhotoPreview}>
          <View style={styles.modal}>
            <Image
              source={{ uri: previewPhotoUri }}
              style={styles.full}
              resizeMode="contain"
            />
            <View
              style={styles.swipeCloseLayer}
              onTouchStart={handlePhotoPreviewTouchStart}
              onTouchEnd={handlePhotoPreviewTouchEnd}
            />
            <TouchableOpacity style={styles.close} onPress={closePhotoPreview} accessibilityRole="button" accessibilityLabel="Закрити фото">
              <Ionicons name="close" size={32} color="#fff" />
            </TouchableOpacity>
          </View>
        </Modal>
      )}

      <Modal
        visible={counterOfferModalVisible}
        transparent
        animationType="fade"
        onRequestClose={closeCounterOfferModal}
      >
        <View style={styles.counterModalBackdrop}>
          <View style={styles.counterModalCard}>
            <Text style={styles.counterModalTitle}>Запропонувати іншу ціну</Text>
            {counterOfferResponse?.driverName ? (
              <Text style={styles.counterModalSubtitle}>Водій: {counterOfferResponse.driverName}</Text>
            ) : null}
            {(() => {
              const driverValue = Number(counterOfferResponse?.finalPriceOffer);
              const mine = Number(counterOfferValue);
              const diff = Number.isFinite(driverValue) && driverValue > 0 && mine > 0 ? Math.round(mine - driverValue) : 0;
              return (
                <View style={styles.counterCompareRow}>
                  {Number.isFinite(driverValue) && driverValue > 0 && (
                    <View>
                      <Text style={styles.counterCompareLabel}>Ціна водія</Text>
                      <Text style={styles.counterCompareOld}>{formatMoneyUah(driverValue)}</Text>
                    </View>
                  )}
                  <View style={{ flex: 1 }}>
                    <Text style={styles.counterCompareLabel}>Ваша ціна</Text>
                    <View style={styles.counterInputWrap}>
                      <AppInput
                        keyboardType="numeric"
                        placeholder="Сума"
                        value={counterOfferValue}
                        onChangeText={(value) => setCounterOfferValue(String(value || '').replace(/[^\d]/g, ''))}
                        style={styles.counterModalInput}
                        autoFocus
                        accessibilityLabel="Ваша ціна, грн"
                      />
                      <Text style={styles.counterInputSuffix}>грн</Text>
                    </View>
                    {diff !== 0 && (
                      <Text style={[styles.counterDiffText, { color: diff < 0 ? '#15803D' : '#A45A06' }]}>
                        {diff < 0 ? `на ${formatMoneyUah(-diff)} менше` : `на ${formatMoneyUah(diff)} більше`}
                      </Text>
                    )}
                  </View>
                </View>
              );
            })()}
            <Text style={styles.counterModalHint}>Водій отримає вашу ціну й вирішить, погодитися чи ні.</Text>
            <View style={styles.actionRow}>
              <AppButton
                title="Скасувати"
                onPress={closeCounterOfferModal}
                variant="text"
                style={styles.smallBtn}
              />
              <AppButton
                title={counterOfferLoading ? 'Надсилання...' : 'Надіслати ціну'}
                onPress={submitCounterOfferForSelected}
                disabled={counterOfferLoading}
                style={styles.smallBtn}
              />
            </View>
          </View>
        </View>
      </Modal>

      </View>

      {formattedHistory.length > 0 && (
        <StatusTimeline history={formattedHistory} />
      )}

      </ScrollView>

      <View
        style={[styles.actionAreaWrapper, { bottom: actionAreaBottom }]}
      >
        <View style={[styles.actionArea, { paddingBottom: actionAreaPaddingBottom }]} onLayout={(e) => setActionHeight(e.nativeEvent.layout.height)}>

      {!useNewFlow && role === 'DRIVER' && showContact && contactPhone && (
        <View style={styles.driverCard}>
          <View style={styles.driverRow}>
            <Ionicons name="person-circle" size={36} color={colors.green} />
            <View style={{ marginLeft: 8, flex: 1 }}>
              <Text>{contactName || 'Замовник'}</Text>
            </View>
            <TouchableOpacity
              onPress={() => Linking.openURL(`tel:${contactPhone}`)}
              hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
              accessibilityRole="button"
              accessibilityLabel="Подзвонити"
            >
              <Ionicons name="call" size={28} color={colors.green} />
            </TouchableOpacity>
          </View>
        </View>
      )}

      {!priceBeforeActions && actions}

      {role === 'DRIVER' && !isCityOrder && effectiveMyResponseStatus !== 'COUNTER_OFFERED' && (
        <View style={[styles.finalPriceSection, priceBeforeActions && styles.finalPriceSectionFirst]}>
          {order.status === 'CREATED' && !myResponse && order.agreedPrice ? (
            <View style={styles.priceRow}>
              <AppText style={styles.priceRowLabel}>Ваша ціна</AppText>
              <TouchableOpacity
                activeOpacity={1}
                onPress={() => priceInputRef.current?.focus()}
                style={styles.priceInputWrap}
              >
                <AppInput
                  ref={priceInputRef}
                  style={styles.priceInput}
                  keyboardType="numeric"
                  returnKeyType="done"
                  placeholder="Вкажіть суму"
                  value={finalPrice}
                  onChangeText={(t) => setFinalPrice(t.replace(/[^\d]/g, ''))}
                  accessibilityLabel="Ваша ціна, грн"
                />
                <AppText style={styles.priceSuffix}>грн</AppText>
              </TouchableOpacity>
            </View>
          ) : (
            <View style={styles.priceRow}>
              <AppText style={styles.priceRowLabel}>
                {order.status === 'CREATED' && !myResponse ? 'Ціна замовника' : 'Фінальна ціна'}
              </AppText>
              <View style={{ flex: 1, alignItems: 'flex-end' }}>
                <AppText style={styles.priceValue}>
                  {myResponse?.finalPriceOffer
                    ? formatMoneyUah(myResponse.finalPriceOffer)
                    : order.finalPrice
                    ? formatMoneyUah(order.finalPrice)
                    : order.price
                    ? formatMoneyUah(order.price)
                    : "-"}
                </AppText>
              </View>
            </View>
          )}
          {order.status === 'CREATED' && !myResponse && !order.agreedPrice && (
            <AppText style={styles.priceNote}>{'Ціна встановлена замовником, змінити її не можна'}</AppText>
          )}
        </View>
      )}

      {priceBeforeActions && actions}
        </View>
      </View>

      {statusSheet}
      <DriverCompletionCelebration
        visible={Boolean(completionCelebration)}
        earnings={completionCelebration?.earnings}
        onClose={() => {
          const rateOrder = completionCelebration?.rateOrder;
          setCompletionCelebration(null);
          if (rateOrder) openRateUser(rateOrder, 'CUSTOMER');
        }}
      />

      </SafeAreaView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, padding: 16, paddingTop: 24 },
  iconButton: { padding: 10 },
  title: { fontSize: 18, fontWeight: '600', color: '#111827', textAlign: 'center' },
  rowText: { flex: 1 },
  routeBlock: { marginBottom: 4 },
  routePoint: { flexDirection: 'row', alignItems: 'center' },
  routeDot: {
    width: 12,
    height: 12,
    borderRadius: 6,
    borderWidth: 3,
    marginRight: 12,
    backgroundColor: '#fff',
  },
  routeDotFrom: { borderColor: colors.green },
  routeDotTo: { borderColor: colors.orange },
  routeConnector: { width: 2, height: 14, marginLeft: 5, backgroundColor: '#E5E7EB' },
  routeLabel: { fontSize: 13, color: '#6B7280' },
  routeValue: { fontSize: 16, lineHeight: 21, color: '#111827', fontWeight: '600' },
  factsGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    marginTop: 12,
    paddingTop: 12,
    borderTopWidth: 1,
    borderTopColor: '#F1F5F9',
  },
  factCell: { width: '50%', paddingRight: 8, marginBottom: 12 },
  factLabel: { fontSize: 13, color: '#6B7280' },
  factValue: { fontSize: 16, fontWeight: '700', color: '#111827', marginTop: 2 },
  infoRow: { paddingTop: 10, borderTopWidth: 1, borderTopColor: '#F1F5F9', marginTop: 2, marginBottom: 8 },
  infoLabel: { fontSize: 13, color: '#6B7280' },
  infoValue: { fontSize: 15, color: '#111827', marginTop: 2 },
  personName: { fontSize: 16, fontWeight: '700', color: '#111827' },
  personMeta: { fontSize: 13, color: '#6B7280', marginTop: 2 },
  ratingSummaryRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    marginTop: 2,
  },
  ratingSummaryLabel: {
    color: '#6B7280',
    marginRight: 4,
  },
  ratingSummaryText: {
    marginLeft: 3,
    color: '#6B7280',
    fontWeight: '700',
  },
  responseRatingSummary: {
    marginTop: 2,
  },
  orderRatingCard: {
    backgroundColor: '#fff',
    borderRadius: 14,
    padding: 16,
    marginTop: 12,
    marginHorizontal: 10,
    borderWidth: 1,
    borderColor: '#E5E7EB',
    shadowColor: '#000',
    shadowOpacity: 0.04,
    shadowOffset: { width: 0, height: 2 },
    shadowRadius: 4,
    elevation: 1,
  },
  orderRatingHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  orderRatingTitle: {
    flex: 1,
    color: colors.gray900,
    fontSize: 15,
    fontWeight: '800',
  },
  orderRatingStars: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  orderRatingValue: {
    marginLeft: 6,
    color: colors.gray900,
    fontSize: 14,
    fontWeight: '800',
  },
  orderRatingComment: {
    marginTop: 10,
    color: '#4B5563',
    fontSize: 14,
    lineHeight: 20,
  },
  mapIconBtn: { padding: 6 },
  detailsCard: {
    backgroundColor: '#fff',
    borderRadius: 16,
    padding: 16,
    marginBottom: 12,
    marginLeft: 10,
    marginRight: 10,
    shadowColor: '#000',
    shadowOpacity: 0.05,
    shadowOffset: { width: 0, height: 2 },
    shadowRadius: 4,
    elevation: 2,
  },
  photo: { width: 120, height: 120, marginRight: 8, marginLeft: 10 },
  photoSection: {
    marginTop: 8,
    marginBottom: 8,
  },
  photoSectionTitle: {
    fontSize: 15,
    fontWeight: '700',
    color: '#111827',
    marginLeft: 10,
  },
  modal: { flex: 1, backgroundColor: 'black', justifyContent: 'center', alignItems: 'center' },
  full: { width: '100%', height: '100%' },
  swipeCloseLayer: {
    ...StyleSheet.absoluteFillObject,
    zIndex: 1,
  },
  close: { position: 'absolute', top: 40, right: 20, zIndex: 2 },
  driverCard: {
    backgroundColor: '#fff',
    borderRadius: 16,
    padding: 16,
    marginBottom: 12,
    marginLeft: 10,
    marginRight: 10,
    shadowColor: '#000',
    shadowOpacity: 0.05,
    shadowOffset: { width: 0, height: 2 },
    shadowRadius: 4,
    elevation: 2,
  },
  driverRow: { flexDirection: 'row', alignItems: 'center' },
  timer: { textAlign: 'right', fontSize: 16, color: colors.orange },
  fixedTimer: {
    position: 'absolute',
    top: 40,
    right: 16,
    backgroundColor: '#fff',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 4,
    elevation: 3,
    zIndex: 2,
  },
  timerText: { fontSize: 16, color: colors.orange, fontWeight: 'bold' },
  nameText: { marginLeft: 4, fontSize: 16 },
  appBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 16,
    marginLeft: 10,
    marginRight: 10,
  },
  appActions: { flexDirection: 'row' },
  statusCard: {
    backgroundColor: '#fff',
    borderRadius: 16,
    padding: 16,
    marginBottom: 12,
    marginLeft: 10,
    marginRight: 10,
    shadowColor: '#000',
    shadowOpacity: 0.05,
    shadowOffset: { width: 0, height: 2 },
    shadowRadius: 4,
    elevation: 2,
  },
  statusDate: { fontSize: 13, color: '#6B7280' },
  stageHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    gap: 8,
  },
  stageHeadline: { flexShrink: 1, fontSize: 18, fontWeight: '800', color: '#111827' },
  stageProgress: { marginTop: 14 },
  statusHint: { fontSize: 14, color: '#4B5563', marginTop: 8 },
  dateUpdateHintCard: {
    backgroundColor: '#FFFBEB',
    borderWidth: 1,
    borderColor: '#FCD34D',
    borderRadius: 14,
    padding: 14,
    marginHorizontal: 10,
    marginBottom: 14,
  },
  dateUpdateHintHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 8,
  },
  dateUpdateHintTitle: {
    marginLeft: 8,
    color: '#92400E',
    fontSize: 16,
    fontWeight: '800',
  },
  dateUpdateHintText: {
    color: '#78350F',
    fontSize: 14,
    lineHeight: 20,
    marginBottom: 12,
  },
  dateUpdateHintButton: {
    minHeight: 44,
    borderRadius: 10,
    backgroundColor: colors.orange,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 12,
  },
  dateUpdateHintButtonText: {
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: '800',
    marginLeft: 8,
  },
  scrollContent: { paddingBottom: 24 },
  actionRow: { flexDirection: 'row', justifyContent: 'space-between' },
  smallBtn: { flex: 1, marginHorizontal: 4 },
  actionAreaWrapper: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
  },
  actionArea: {
    paddingHorizontal: 16,
    paddingTop: 10,
    backgroundColor: '#fff',
    borderTopWidth: 1,
    borderTopColor: '#E5E7EB',
  },
  finalPriceSection: {
    marginTop: 8,
  },
  finalPriceSectionFirst: { marginTop: 0, marginBottom: 8 },
  priceRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  priceRowLabel: { fontSize: 15, fontWeight: '700', color: colors.text },
  priceInputWrap: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    height: 44,
    paddingRight: 12,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 10,
    backgroundColor: '#fff',
  },
  priceInput: {
    flex: 1,
    height: 44,
    marginVertical: 0,
    borderWidth: 0,
    backgroundColor: 'transparent',
    fontSize: 16,
    fontWeight: '600',
  },
  priceSuffix: { fontSize: 15, color: colors.textSecondary },
  priceValue: { fontSize: 17, fontWeight: '800', color: colors.text },
  priceNote: { fontSize: 12, color: colors.textSecondary, marginTop: 2 },
  respondRow: { flexDirection: 'row', gap: 8 },
  respondSecondary: { flex: 1, height: 48, marginVertical: 0, paddingHorizontal: 6 },
  respondPrimary: { flex: 1, height: 48, marginVertical: 0 },
  // New response flow styles
  responseBadge: {
    backgroundColor: '#ECFDF5',
    borderRadius: 12,
    paddingVertical: 10,
    paddingHorizontal: 16,
    marginHorizontal: 10,
    marginBottom: 12,
    alignItems: 'center',
  },
  responseBadgeText: { fontSize: 15, fontWeight: '600', color: '#065F46' },
  ctaHint: {
    fontSize: 13,
    color: '#6B7280',
    textAlign: 'center',
    marginTop: 4,
  },
  cityOfferForm: {
    backgroundColor: '#EFF6FF',
    borderWidth: 1,
    borderColor: '#BFDBFE',
    borderRadius: 12,
    padding: 12,
    marginBottom: 8,
  },
  cityOfferToggle: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  cityOfferToggleTitle: {
    fontSize: 15,
    color: '#1E3A8A',
    fontWeight: '700',
  },
  cityOfferSummaryLine: { fontSize: 14, color: '#374151', marginTop: 2 },
  cityOfferLabel: {
    fontSize: 13,
    color: '#1E3A8A',
    fontWeight: '600',
    marginTop: 6,
  },
  cityOfferInput: {
    marginTop: 6,
    marginBottom: 0,
    height: 50,
  },
  cityEtaWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    marginTop: 8,
  },
  cityEtaChip: {
    borderRadius: 999,
    borderWidth: 1,
    borderColor: '#BFDBFE',
    paddingVertical: 6,
    paddingHorizontal: 10,
    marginRight: 8,
    marginBottom: 8,
    backgroundColor: '#FFFFFF',
  },
  cityEtaChipActive: {
    backgroundColor: '#DBEAFE',
    borderColor: '#60A5FA',
  },
  cityEtaChipText: {
    color: '#1E3A8A',
    fontSize: 12,
    fontWeight: '500',
  },
  cityEtaChipTextActive: {
    color: '#1D4ED8',
    fontWeight: '700',
  },
  cityOfferTotalText: {
    marginTop: 6,
    fontSize: 14,
    color: '#1D4ED8',
    fontWeight: '700',
  },
  counterCard: {
    backgroundColor: '#FDEFCF',
    borderColor: '#F5C25B',
    borderWidth: 1,
    borderRadius: 16,
    padding: 16,
    marginHorizontal: 10,
    marginBottom: 12,
  },
  counterCardTitle: { fontSize: 16, fontWeight: '700', color: '#111827' },
  counterPricesRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-end',
    marginTop: 12,
  },
  counterPriceLabel: { fontSize: 13, color: '#6B5A2E' },
  counterOwnPrice: {
    fontSize: 16,
    color: '#4B5563',
    textDecorationLine: 'line-through',
    marginTop: 2,
  },
  counterOfferedCol: { alignItems: 'flex-end' },
  counterOfferedPrice: { fontSize: 24, fontWeight: '800', color: '#111827', marginTop: 2 },
  counterDiff: { fontSize: 14, color: '#6B5A2E', marginTop: 8 },
  pendingInfoBox: {
    flexDirection: 'row',
    backgroundColor: '#FEF3C7',
    borderRadius: 12,
    padding: 16,
    marginBottom: 12,
    alignItems: 'flex-start',
  },
  pendingInfoIcon: { fontSize: 24, marginRight: 12 },
  pendingInfoTitle: { fontSize: 15, fontWeight: '700', color: '#92400E' },
  pendingInfoTimer: { fontSize: 22, fontWeight: '800', color: '#B45309', marginTop: 4 },
  pendingInfoSub: { fontSize: 12, color: '#92400E', marginTop: 4 },
  discussingInfoBox: {
    backgroundColor: '#FEF9C3',
    borderRadius: 12,
    padding: 16,
    marginBottom: 12,
  },
  // Result screen styles
  resultOverlay: {
    flex: 1,
    padding: 24,
    justifyContent: 'center',
  },
  resultTitle: {
    fontSize: 22,
    fontWeight: '800',
    color: '#111827',
    marginBottom: 12,
  },
  resultCard: {
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 12,
    padding: 16,
    marginBottom: 16,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  resultRouteText: { flex: 1, fontSize: 17, fontWeight: '700', color: '#111827' },
  resultPriceText: { fontSize: 17, fontWeight: '800', color: '#111827', textAlign: 'right' },
  resultOption: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 12,
    paddingVertical: 14,
    paddingHorizontal: 16,
    marginBottom: 10,
    minHeight: 64,
  },
  resultOptionPrimary: {
    borderColor: colors.green,
    borderWidth: 1.5,
    backgroundColor: '#E2F4E8',
  },
  resultOptionTitle: { fontSize: 16, fontWeight: '700', color: '#111827' },
  resultOptionHint: { fontSize: 13, color: '#4B5563', marginTop: 2 },
  resultClose: { marginTop: 8, paddingVertical: 12, alignItems: 'center' },
  resultCloseText: { fontSize: 15, fontWeight: '600', color: '#4B5563' },
  // Customer responses
  responsesCard: {
    backgroundColor: '#fff',
    borderRadius: 16,
    padding: 20,
    marginTop: 8,
    marginBottom: 16,
    marginLeft: 10,
    marginRight: 10,
    shadowColor: '#000',
    shadowOpacity: 0.05,
    shadowOffset: { width: 0, height: 2 },
    shadowRadius: 4,
    elevation: 2,
  },
  responsesHead: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  responsesTitle: { fontSize: 17, fontWeight: '800', color: '#111827' },
  responsesCount: {
    minWidth: 24,
    height: 24,
    paddingHorizontal: 7,
    borderRadius: 12,
    backgroundColor: '#E2F4E8',
    alignItems: 'center',
    justifyContent: 'center',
  },
  responsesCountText: { fontSize: 13, fontWeight: '800', color: '#0F8C46' },
  responsesSubtitle: { fontSize: 13, color: '#4B5563', marginTop: 2, marginBottom: 4 },
  cityOfferSummary: {
    marginTop: 4,
    fontSize: 12,
    color: '#1D4ED8',
    fontWeight: '600',
  },
  cityResponseActions: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    marginTop: 8,
  },
  cityResponseActionBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    marginLeft: 8,
  },
  cityResponseActionConfirm: {
    backgroundColor: '#ECFDF5',
    borderColor: '#86EFAC',
  },
  cityResponseActionReject: {
    backgroundColor: '#FEF2F2',
    borderColor: '#FECACA',
  },
  responseItem: {
    borderTopWidth: 1,
    borderTopColor: '#E5E7EB',
    paddingTop: 14,
    marginTop: 12,
  },
  responseItemFirst: { borderTopWidth: 0, marginTop: 8, paddingTop: 4 },
  responseItemWaiting: {},
  responseDriverRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 10 },
  responseDriverInfo: { flexDirection: 'row', alignItems: 'flex-start', flex: 1, gap: 10 },
  responseAvatar: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: '#E2F4E8',
    alignItems: 'center',
    justifyContent: 'center',
  },
  responseAvatarText: { fontSize: 14, fontWeight: '800', color: '#0F8C46' },
  responseDriverName: { fontSize: 15, fontWeight: '700', color: '#111827' },
  responseStatusBadge: {
    alignSelf: 'flex-start',
    marginTop: 4,
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 999,
    overflow: 'hidden',
    backgroundColor: '#FDEFCF',
    color: '#8A5200',
    fontSize: 12,
    fontWeight: '700',
  },
  responsePriceCol: { alignItems: 'flex-end', maxWidth: 130 },
  responsePrice: { fontSize: 17, fontWeight: '800', color: '#111827', textAlign: 'right' },
  responsePriceOld: { fontSize: 13, color: '#6B7280', textDecorationLine: 'line-through' },
  cheapestBadge: {
    marginTop: 4,
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 999,
    overflow: 'hidden',
    backgroundColor: '#E2F4E8',
    color: '#15803D',
    fontSize: 12,
    fontWeight: '700',
  },
  responseActions: { flexDirection: 'row', alignItems: 'center', marginTop: 12, gap: 8 },
  transitActions: { gap: 8 },
  ownOrderNotice: {
    flexDirection: 'row',
    gap: 8,
    alignItems: 'flex-start',
    backgroundColor: '#E1ECFB',
    borderRadius: 12,
    padding: 12,
  },
  ownOrderNoticeText: { flex: 1, fontSize: 14, lineHeight: 20, color: '#1D3F7A' },
  transitPrimary: { marginVertical: 0 },
  transitRow: { flexDirection: 'row', gap: 8 },
  transitSecondary: { flex: 1, marginVertical: 0 },
  responseActionButton: { flex: 1, marginVertical: 0 },
  responseRejectLink: { alignSelf: 'center', paddingHorizontal: 12, paddingVertical: 10, marginTop: 2 },
  responseLinkText: { fontSize: 14, fontWeight: '600', color: '#4B5563' },
  responseCall: {
    width: 44,
    height: 44,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#BFE5CB',
    alignItems: 'center',
    justifyContent: 'center',
  },
  counterPendingBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginTop: 10,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 10,
    backgroundColor: '#FFF8EC',
    borderWidth: 1,
    borderColor: '#F2DFB0',
  },
  responseOfferText: {
    marginTop: 4,
    fontSize: 13,
    color: '#166534',
    fontWeight: '700',
  },
  counterOfferButton: {
    minHeight: 44,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: colors.green,
    backgroundColor: '#F0FDF4',
    marginTop: 10,
    marginBottom: 4,
    paddingHorizontal: 12,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
  },
  counterOfferButtonText: {
    marginLeft: 8,
    color: colors.green,
    fontSize: 14,
    fontWeight: '700',
    textAlign: 'center',
  },
  counterPendingText: {
    flex: 1,
    fontSize: 13,
    color: '#8A5200',
    fontWeight: '600',
  },
  counterModalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.35)',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 20,
  },
  counterModalCard: {
    width: '100%',
    maxWidth: 420,
    backgroundColor: '#fff',
    borderRadius: 14,
    padding: 16,
  },
  counterModalTitle: {
    fontSize: 18,
    fontWeight: '800',
    color: '#111827',
  },
  counterModalSubtitle: { fontSize: 13, color: '#4B5563', marginTop: 2 },
  counterCompareRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 16, marginTop: 14 },
  counterCompareLabel: { fontSize: 12, fontWeight: '700', color: '#6B7280', marginBottom: 4 },
  counterCompareOld: {
    fontSize: 16,
    color: '#6B7280',
    textDecorationLine: 'line-through',
    lineHeight: 44,
  },
  counterInputWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    height: 44,
    paddingRight: 12,
    borderWidth: 1.5,
    borderColor: colors.green,
    borderRadius: 10,
    backgroundColor: '#fff',
  },
  counterInputSuffix: { fontSize: 15, color: '#6B7280' },
  counterDiffText: { marginTop: 4, fontSize: 13, fontWeight: '700' },
  counterModalHint: { marginTop: 12, marginBottom: 8, fontSize: 13, color: '#6B7280' },
  counterModalInput: {
    flex: 1,
    height: 44,
    marginVertical: 0,
    borderWidth: 0,
    backgroundColor: 'transparent',
    fontSize: 16,
    fontWeight: '700',
  },
});








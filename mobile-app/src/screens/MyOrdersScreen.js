import React, { useEffect, useState, useRef, useLayoutEffect } from "react";
import {
  View,
  Text,
  TouchableOpacity,
  StyleSheet,
  Pressable,
  SafeAreaView,
  ScrollView,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { KeyboardAwareFlatList } from "react-native-keyboard-aware-scroll-view";
import { colors } from "../components/Colors";
import AppButton from "../components/AppButton";
import { customerFinishWaitText, formatMoneyUah, interestedDriversText, orderDisplayNumber } from "../format";
import { apiFetch, HOST_URL } from "../api";
import { useAuth } from "../AuthContext";
import OrderCardSkeleton from "../components/OrderCardSkeleton";
import LoadErrorNotice from "../components/LoadErrorNotice";
import { loadErrorMessage } from "../loadError";
import { errorDialog } from "../errorDialog";
import { useToast } from "../components/Toast";
import { markOrderUpdatesSeen, reconcileOrderUpdates } from "../orderUpdates";
import { subscribeOrderChanges } from "../orderChangeEvents";
import { openLocationInMaps } from "../maps";
import DriverCompletionCelebration, {
  getOrderCompletionEarnings,
} from "../components/DriverCompletionCelebration";
import HeaderActions from "../components/HeaderActions";
import { confirmDialog, infoDialog } from "../components/ConfirmDialog";
import { useStatusConfirmSheet } from "../components/StatusConfirmSheet";
import { patchOrderStatus } from "../orderStatusUpdate";
import {
  confirmDeliveryDialog,
  deleteOrderDialog,
  moveToHistoryDialog,
} from "../orderDialogs";
import StatusChip from "../components/StatusChip";
import { getOrderStatusView } from "../orderStatus";

const CUSTOMER_IN_PROGRESS_HISTORY_DELAY_MS = 3 * 24 * 60 * 60 * 1000;
const MOVE_TO_HISTORY_TITLE = "Завершити замовлення";

export default function MyOrdersScreen({ navigation, route }) {
  const { token, role } = useAuth();
  const { sheet: statusSheet, requestStatusChange } = useStatusConfirmSheet({ token });
  const toast = useToast();
  const [orders, setOrders] = useState([]);
  const [loading, setLoading] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [loadError, setLoadError] = useState("");
  const wsRef = useRef(null);
  const [filter, setFilter] = useState("active");
  const [tabsViewportWidth, setTabsViewportWidth] = useState(0);
  const [tabsContentWidth, setTabsContentWidth] = useState(0);
  const [tabsScrollX, setTabsScrollX] = useState(0);
  const [unreadUpdatesByOrder, setUnreadUpdatesByOrder] = useState({});
  const [nowMs, setNowMs] = useState(Date.now());
  const [completionCelebration, setCompletionCelebration] = useState(null);
  const lastPresetFilterRequestRef = useRef(null);

  useLayoutEffect(() => {
    navigation.setOptions({
      headerRight: () => <HeaderActions />,
    });
  }, [navigation]);

  async function load() {
    try {
      setLoading(true);
      const url = role ? `/orders/my?role=${role}` : "/orders/my";
      const data = await apiFetch(url, {
        headers: { Authorization: `Bearer ${token}` },
      });
      setOrders(data);
      setLoadError("");
      setLoading(false);
    } catch (err) {
      console.log(err);
      setLoadError(loadErrorMessage(err, "Не вдалося завантажити замовлення. Спробуйте ще раз."));
      setLoading(false);
    }
  }

  async function refresh() {
    setRefreshing(true);
    await load();
    setRefreshing(false);
  }

  useEffect(() => {
    load();
    const unsubscribe = navigation.addListener("focus", load);
    return unsubscribe;
  }, [role, navigation]);

  useEffect(() => {
    if (!token) return undefined;
    return subscribeOrderChanges(() => {
      load();
    });
  }, [token, role]);

  useEffect(() => {
    const timer = setInterval(() => setNowMs(Date.now()), 60 * 1000);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    connectWs();
    return () => {
      if (wsRef.current) wsRef.current.close();
    };
  }, [token]);

  useEffect(() => {
    const presetFilter = route?.params?.presetFilter;
    const presetRequestId = route?.params?.presetFilterRequestId;
    if (!presetFilter) {
      return;
    }
    if (presetRequestId && lastPresetFilterRequestRef.current === presetRequestId) {
      return;
    }
    lastPresetFilterRequestRef.current = presetRequestId ?? `${presetFilter}-${Date.now()}`;
    setFilter(presetFilter);
    if (typeof navigation?.setParams === "function") {
      navigation.setParams({
        presetFilter: undefined,
        presetFilterRequestId: undefined,
      });
    }
  }, [route?.params?.presetFilter, route?.params?.presetFilterRequestId, navigation]);

  useEffect(() => {
    let mounted = true;

    async function syncUnreadUpdates() {
      if (!role || !token) {
        if (mounted) setUnreadUpdatesByOrder({});
        return;
      }
      try {
        const { unreadByOrder } = await reconcileOrderUpdates(role, token, orders);
        if (mounted) setUnreadUpdatesByOrder(unreadByOrder || {});
      } catch (err) {
        console.log("sync unread updates error", err);
      }
    }

    syncUnreadUpdates();
    return () => {
      mounted = false;
    };
  }, [orders, role, token]);

  function connectWs() {
    if (!token) return;
    if (wsRef.current) wsRef.current.close();
    const url = `${HOST_URL.replace(/^http/, "ws")}/api/orders/stream`;
    const ws = new WebSocket(url, null, {
      headers: { Authorization: `Bearer ${token}` },
    });
    wsRef.current = ws;
    ws.onmessage = () => load();
    ws.onerror = (e) => console.log("ws error", e.message);
  }


  function confirmAction(options) {
    return confirmDialog(options);
  }

  async function updateStatus(id, status) {
    try {
      const updated = await patchOrderStatus({ id, status, token });
      load();
      return updated;
    } catch (err) {
      console.log(err);
      infoDialog({
        title: "Не вдалося оновити статус",
        message: loadErrorMessage(err, "Спробуйте ще раз."),
        tone: "error",
      });
      return null;
    }
  }

  // One bottom sheet: confirm + optional photos; photos survive a failed upload.
  async function markReceived(order) {
    const updated = await requestStatusChange(order, "IN_PROGRESS");
    if (updated) load();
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
      targetRole === "CUSTOMER"
        ? orderLike?.customer
        : orderLike?.driver || orderLike?.candidateDriver || orderLike?.reservedDriver;
    const toUserId =
      targetRole === "CUSTOMER"
        ? orderLike?.customerId || target?.id
        : orderLike?.driverId || target?.id;
    if (!orderLike?.id || !toUserId) return;
    navigation.navigate("RateUser", {
      orderId: orderLike.id,
      orderNumber: orderDisplayNumber(orderLike),
      toUserId,
      targetName: target?.name,
      targetRole,
    });
  }

  async function markDelivered(order) {
    const updated = await requestStatusChange(order, "DELIVERED");
    if (updated) {
      load();
      // Rating opens after the driver closes the celebration, not underneath it.
      showCompletionCelebration(updated);
    }
  }

  async function confirmDelivery(orderOrId) {
    const id = typeof orderOrId === "object" ? orderOrId?.id : orderOrId;
    if (await confirmAction(confirmDeliveryDialog(typeof orderOrId === "object" ? orderOrId : id))) {
      const updated = await updateStatus(id, "COMPLETED");
      if (updated) {
        openRateUser(updated || orderOrId, "DRIVER");
      }
    }
  }

  async function moveOrderToHistory(orderOrId) {
    const id = typeof orderOrId === "object" ? orderOrId?.id : orderOrId;
    if (await confirmAction(moveToHistoryDialog(typeof orderOrId === "object" ? orderOrId : id))) {
      const updated = await updateStatus(id, "COMPLETED");
      if (updated) {
        openRateUser(updated || orderOrId, "DRIVER");
      }
    }
  }

  function editOrder(order) {
    navigation.navigate("EditOrder", { order });
  }

  async function confirmDelete(order) {
    if (await confirmDialog(deleteOrderDialog(order))) remove(order.id);
  }

  async function remove(id) {
    try {
      await apiFetch(`/orders/${id}`, {
        method: "DELETE",
        headers: { Authorization: `Bearer ${token}` },
      });
      toast.show("Замовлення видалено");
      load();
    } catch (err) {
      errorDialog("Не вдалося видалити замовлення", err);
    }
  }

  function openOrderDetail(item) {
    if (!item) return;
    const orderId = String(item.id);
    setUnreadUpdatesByOrder((prev) => ({
      ...prev,
      [orderId]: { status: false, photo: false },
    }));
    markOrderUpdatesSeen(role, token, item).catch((err) =>
      console.log("mark updates seen from list error", err)
    );
    navigation.navigate("OrderDetail", { order: item, token });
  }

  function openPickupInMaps(item, query, city) {
    openLocationInMaps({
      address: query || item.pickupAddress,
      city,
      lat: item.pickupLat,
      lon: item.pickupLon,
    });
  }

  function openDropoffInMaps(item, query, city) {
    openLocationInMaps({
      address: query || item.dropoffAddress,
      city,
      lat: item.dropoffLat,
      lon: item.dropoffLon,
    });
  }

  function renderItem({ item }) {
    const pickupCity =
      item.pickupCity ||
      ((item.pickupLocation || "").split(",")[1] || "").trim();
    const dropoffCity =
      item.dropoffCity ||
      ((item.dropoffLocation || "").split(",")[1] || "").trim();
    const pickupAddress =
      item.pickupAddress ||
      ((item.pickupLocation || "").split(",")[0] || "").trim();
    const dropoffAddress =
      item.dropoffAddress ||
      ((item.dropoffLocation || "").split(",")[0] || "").trim();
    const pickupQuery =
      item.pickupLocation ||
      [pickupAddress, pickupCity].filter(Boolean).join(", ");
    const dropoffQuery =
      item.dropoffLocation ||
      [dropoffAddress, dropoffCity].filter(Boolean).join(", ");
    const now = new Date(nowMs);
    const unreadUpdate = unreadUpdatesByOrder[String(item.id)] || {};
    const showStatusChangedBadge = filter === "active" && Boolean(unreadUpdate.status);
    const showNewPhotoBadge = filter === "active" && Boolean(unreadUpdate.photo);
    const canMoveToHistory = canCustomerMoveInProgressOrderToHistory(item, nowMs);
    const moveToHistoryWaitText = getMoveToHistoryWaitText(item, nowMs);
    const statusView = getOrderStatusView(item, role, now);
    const priceView = formatOrderPriceView(item);
    const metaText = buildOrderMetaText(item);
    return (
      <TouchableOpacity
        onPress={() => openOrderDetail(item)}
        activeOpacity={0.8}
      >
        <View style={styles.card}>
          <View style={styles.cardTop}>
            <View style={styles.cardTopLeft}>
              <StatusChip label={statusView.label} tone={statusView.tone} />
              {showStatusChangedBadge && (
                <Text style={styles.updateMark} accessibilityLabel="Статус оновився">
                  ● Оновлено
                </Text>
              )}
              {showNewPhotoBadge && (
                <Text style={styles.updateMark} accessibilityLabel="Додано нове фото">
                  ● Нове фото
                </Text>
              )}
            </View>
            <View style={styles.idActions}>
              <Text style={styles.itemNumber}>№ {orderDisplayNumber(item)}</Text>
              {role === "CUSTOMER" && item.status === "CREATED" && (
                <>
                  <TouchableOpacity
                    onPress={() => editOrder(item)}
                    style={styles.iconBtn}
                    hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                    accessibilityLabel="Редагувати замовлення"
                  >
                    <Ionicons name="pencil" size={20} color={colors.green} />
                  </TouchableOpacity>
                  <TouchableOpacity
                    onPress={() => confirmDelete(item)}
                    style={styles.iconBtn}
                    hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                    accessibilityLabel="Видалити замовлення"
                  >
                    <Ionicons name="trash-outline" size={20} color={colors.danger} />
                  </TouchableOpacity>
                </>
              )}
            </View>
          </View>

          <View style={styles.routeHeader}>
            <Text style={styles.routeTitle}>
              {pickupCity || "—"} → {dropoffCity || "—"}
            </Text>
            <Text style={[styles.priceValue, priceView.hint && styles.priceHint]}>
              {priceView.text}
            </Text>
          </View>

          <View style={styles.routeList}>
            <TouchableOpacity
              style={styles.routePoint}
              activeOpacity={0.7}
              disabled={!pickupQuery}
              onPress={() => openPickupInMaps(item, pickupQuery, pickupCity)}
              accessibilityLabel="Відкрити адресу завантаження на мапі"
            >
              <View style={[styles.routeDot, styles.routeDotFrom]} />
              <Text style={styles.routeAddress} numberOfLines={2}>
                {pickupAddress || pickupCity || "Адресу не вказано"}
              </Text>
              {pickupQuery ? (
                <Ionicons
                  name="navigate-circle-outline"
                  size={22}
                  color={colors.green}
                  style={styles.routeMapIcon}
                />
              ) : null}
            </TouchableOpacity>
            <View style={styles.routeConnector} />
            <TouchableOpacity
              style={styles.routePoint}
              activeOpacity={0.7}
              disabled={!dropoffQuery}
              onPress={() => openDropoffInMaps(item, dropoffQuery, dropoffCity)}
              accessibilityLabel="Відкрити адресу розвантаження на мапі"
            >
              <View style={[styles.routeDot, styles.routeDotTo]} />
              <Text style={styles.routeAddress} numberOfLines={2}>
                {dropoffAddress || dropoffCity || "Адресу не вказано"}
              </Text>
              {dropoffQuery ? (
                <Ionicons
                  name="navigate-circle-outline"
                  size={22}
                  color={colors.orange}
                  style={styles.routeMapIcon}
                />
              ) : null}
            </TouchableOpacity>
          </View>

          {metaText ? <Text style={styles.metaLine}>{metaText}</Text> : null}

          {role === "CUSTOMER" && item.status === "CREATED" && item.responseCount > 0 && (
            <View style={styles.responsesBlock}>
              <View style={styles.responseCountChip}>
                <Ionicons name="people-outline" size={16} color="#065F46" />
                <Text style={styles.responseCountText}>
                  {interestedDriversText(item.responseCount)}
                </Text>
              </View>
              <AppButton
                title={`Переглянути пропозиції (${item.responseCount})`}
                onPress={() => openOrderDetail(item)}
                size="small"
                style={styles.actionTop}
              />
            </View>
          )}

          {role === "DRIVER" && ["ACCEPTED", "IN_PROGRESS"].includes(item.status) && (
            <View style={styles.actionRow}>
              <AppButton
                title={item.status === "ACCEPTED" ? "Вантаж отримано" : "Вантаж доставлено"}
                onPress={() =>
                  item.status === "ACCEPTED" ? markReceived(item) : markDelivered(item)
                }
                fullWidth={false}
                style={styles.primaryAction}
              />
              <AppButton
                title="Маршрут"
                variant="secondary"
                fullWidth={false}
                accessibilityLabel={
                  item.status === "ACCEPTED"
                    ? "Маршрут до місця завантаження"
                    : "Маршрут до місця розвантаження"
                }
                onPress={() =>
                  item.status === "ACCEPTED"
                    ? openPickupInMaps(item, pickupQuery, pickupCity)
                    : openDropoffInMaps(item, dropoffQuery, dropoffCity)
                }
              />
            </View>
          )}
          {role === "CUSTOMER" && item.status === "DELIVERED" && (
            <AppButton
              title="Підтвердити доставку"
              onPress={() => confirmDelivery(item)}
              style={styles.actionTop}
            />
          )}
          {canMoveToHistory && (
            <AppButton
              title={MOVE_TO_HISTORY_TITLE}
              onPress={() => moveOrderToHistory(item)}
              variant="secondary"
              style={styles.actionTop}
            />
          )}
          {!canMoveToHistory && moveToHistoryWaitText && (
            <Text style={styles.moveToHistoryHint}>{moveToHistoryWaitText}</Text>
          )}
        </View>
      </TouchableOpacity>
    );
  }

  const driverHasActiveResponse = (o) =>
    o.myResponseStatus &&
    ["RESPONDED", "CALL_MADE", "PENDING_CONFIRM", "DISCUSSING", "COUNTER_OFFERED"].includes(
      o.myResponseStatus
    );

  function parseOrderHistory(order) {
    if (Array.isArray(order?.history)) return order.history;
    if (typeof order?.history === "string") {
      try {
        const parsed = JSON.parse(order.history);
        return Array.isArray(parsed) ? parsed : [];
      } catch {
        return [];
      }
    }
    return [];
  }

  function getStatusTimeMs(order, statuses) {
    const statusSet = new Set(Array.isArray(statuses) ? statuses : [statuses]);
    const history = parseOrderHistory(order);
    for (let i = history.length - 1; i >= 0; i -= 1) {
      const entry = history[i];
      if (!entry || !statusSet.has(entry.status) || !entry.at) continue;
      const ms = new Date(entry.at).getTime();
      if (Number.isFinite(ms) && ms > 0) return ms;
    }
    return 0;
  }

  function canCustomerMoveInProgressOrderToHistory(order, currentTimeMs = Date.now()) {
    if (role !== "CUSTOMER" || order?.status !== "IN_PROGRESS") return false;
    const inProgressAtMs =
      getStatusTimeMs(order, "IN_PROGRESS") ||
      new Date(order?.updatedAt || 0).getTime() ||
      0;
    if (!Number.isFinite(inProgressAtMs) || inProgressAtMs <= 0) return false;
    return currentTimeMs - inProgressAtMs >= CUSTOMER_IN_PROGRESS_HISTORY_DELAY_MS;
  }

  function getMoveToHistoryWaitText(order, currentTimeMs = Date.now()) {
    if (role !== "CUSTOMER" || order?.status !== "IN_PROGRESS") return "";
    const inProgressAtMs =
      getStatusTimeMs(order, "IN_PROGRESS") ||
      new Date(order?.updatedAt || 0).getTime() ||
      0;
    if (!Number.isFinite(inProgressAtMs) || inProgressAtMs <= 0) return "";
    const remainingMs = CUSTOMER_IN_PROGRESS_HISTORY_DELAY_MS - (currentTimeMs - inProgressAtMs);
    if (remainingMs <= 0) return "";
    return customerFinishWaitText(remainingMs, currentTimeMs - inProgressAtMs);
  }

  function getSortTimeMs(order, currentFilter) {
    if (currentFilter === "active") {
      const byAcceptedStatus = getStatusTimeMs(order, "ACCEPTED");
      if (byAcceptedStatus > 0) return byAcceptedStatus;
      const byCurrentStatus = getStatusTimeMs(order, order.status);
      if (byCurrentStatus > 0) return byCurrentStatus;
      return new Date(order.updatedAt || order.createdAt || 0).getTime() || 0;
    }
    if (currentFilter === "history") {
      const byFinishStatus = getStatusTimeMs(order, ["COMPLETED", "CANCELLED"]);
      if (byFinishStatus > 0) return byFinishStatus;
      return new Date(order.updatedAt || order.createdAt || 0).getTime() || 0;
    }
    return new Date(order.createdAt || order.updatedAt || 0).getTime() || 0;
  }

  const filtered = orders
    .filter((o) => {
      const reservedActive =
        o.reservedBy && o.reservedUntil && new Date(o.reservedUntil) > new Date();
      const hasActiveResponses = o.responseCount > 0;
      if (filter === "active") {
        if (role === "DRIVER") {
          return ["ACCEPTED", "IN_PROGRESS", "DELIVERED"].includes(o.status);
        }
        return (
          ["ACCEPTED", "IN_PROGRESS", "PENDING", "PENDING_CONFIRM", "DELIVERED"].includes(o.status) ||
          reservedActive ||
          (o.status === "CREATED" && hasActiveResponses)
        );
      }
      if (filter === "posted") {
        if (role === "DRIVER") {
          return (
            reservedActive ||
            driverHasActiveResponse(o) ||
            o.status === "PENDING" ||
            o.status === "PENDING_CONFIRM" ||
            o.status === "DISCUSSING" ||
            o.status === "COUNTER_OFFERED"
          );
        }
        return o.status === "CREATED" && !o.reservedBy && !hasActiveResponses;
      }
      return ["COMPLETED"].includes(o.status) || o.status === "CANCELLED";
    })
    .sort((a, b) => {
      const aTime = getSortTimeMs(a, filter);
      const bTime = getSortTimeMs(b, filter);
      if (aTime !== bTime) return bTime - aTime;

      const aId = Number(a.id);
      const bId = Number(b.id);
      const safeAId = Number.isFinite(aId) ? aId : 0;
      const safeBId = Number.isFinite(bId) ? bId : 0;
      return safeBId - safeAId;
    });

  const activeCount = orders.filter((o) => {
    const reservedActive =
      o.reservedBy && o.reservedUntil && new Date(o.reservedUntil) > new Date();
    const hasActiveResponses = o.responseCount > 0;
    if (role === "DRIVER") {
      return ["ACCEPTED", "IN_PROGRESS", "DELIVERED"].includes(o.status);
    }
    return (
      ["ACCEPTED", "IN_PROGRESS", "PENDING", "PENDING_CONFIRM", "DELIVERED"].includes(o.status) ||
      reservedActive ||
      (o.status === "CREATED" && hasActiveResponses)
    );
  }).length;

  const postedCount = orders.filter((o) => {
    const reservedActive =
      o.reservedBy && o.reservedUntil && new Date(o.reservedUntil) > new Date();
    const hasActiveResponses = o.responseCount > 0;
    if (role === "DRIVER") {
      return (
        reservedActive ||
        driverHasActiveResponse(o) ||
        o.status === "PENDING" ||
        o.status === "PENDING_CONFIRM" ||
        o.status === "DISCUSSING" ||
        o.status === "COUNTER_OFFERED"
      );
    }
    return o.status === "CREATED" && !o.reservedBy && !hasActiveResponses;
  }).length;

  // Once per role, after the first load: a customer with nothing in progress lands on
  // "Створено". Later taps on "В роботі" must stay there and show its empty state.
  const autoTabRoleRef = useRef(null);
  useEffect(() => {
    if (loading || orders.length === 0 || autoTabRoleRef.current === role) return;
    autoTabRoleRef.current = role;
    if (role === "CUSTOMER" && filter === "active" && activeCount === 0 && postedCount > 0) {
      setFilter("posted");
    }
  }, [role, loading, orders.length, filter, activeCount, postedCount]);

  const showTabsScrollTrack = tabsContentWidth > tabsViewportWidth + 1;
  const tabsThumbWidth = showTabsScrollTrack
    ? Math.max((tabsViewportWidth / tabsContentWidth) * tabsViewportWidth, 44)
    : 0;
  const maxTabsThumbOffset = Math.max(tabsViewportWidth - tabsThumbWidth, 0);
  const maxTabsScrollOffset = Math.max(tabsContentWidth - tabsViewportWidth, 0);
  const clampedTabsScrollX = Math.min(Math.max(tabsScrollX, 0), maxTabsScrollOffset);
  const tabsThumbOffset =
    maxTabsScrollOffset > 0
      ? (clampedTabsScrollX / maxTabsScrollOffset) * maxTabsThumbOffset
      : 0;

  function renderFilterLabel(label, count, isActive) {
    return (
      <View style={styles.filterLabelRow}>
        <Text style={[styles.filterText, isActive && styles.activeFilterText]}>
          {label}
        </Text>
        {count > 0 && (
          <View style={[styles.filterBadge, isActive && styles.activeFilterBadge]}>
            <Text
              style={[
                styles.filterBadgeText,
                isActive && styles.activeFilterBadgeText,
              ]}
            >
              {count}
            </Text>
          </View>
        )}
      </View>
    );
  }

  function renderEmpty() {
    if (loadError || loading) return null;
    const isDriver = role === "DRIVER";
    const content = {
      active: isDriver
        ? { icon: "car-outline", title: "Немає замовлень у роботі", text: "Знайдіть замовлення на мапі й відгукніться на нього." }
        : { icon: "cube-outline", title: "Немає замовлень у роботі", text: "Тут з'являться замовлення, для яких ви обрали водія." },
      posted: isDriver
        ? { icon: "time-outline", title: "Немає відгуків", text: "Тут будуть замовлення, на які ви відгукнулися, поки замовник не підтвердить." }
        : { icon: "document-text-outline", title: "Немає створених замовлень", text: "Створіть замовлення, і водії запропонують вам ціну." },
      history: { icon: "archive-outline", title: "Історія порожня", text: "Тут будуть виконані та скасовані замовлення." },
    }[filter] || null;
    if (!content) return null;
    const action =
      filter === "history"
        ? null
        : isDriver
          ? { title: "Шукати замовлення", onPress: () => navigation.navigate("All") }
          : { title: "Створити замовлення", onPress: () => navigation.navigate("Create") };
    return (
      <View style={styles.emptyState}>
        <View style={styles.emptyIcon}>
          <Ionicons name={content.icon} size={30} color={colors.primary} />
        </View>
        <Text style={styles.emptyTitle}>{content.title}</Text>
        <Text style={styles.emptyText}>{content.text}</Text>
        {action && (
          <AppButton
            title={action.title}
            onPress={action.onPress}
            fullWidth={false}
            style={styles.emptyAction}
          />
        )}
      </View>
    );
  }

  if (loading && orders.length === 0) {
    return (
      <SafeAreaView style={styles.container}>
        {[...Array(5)].map((_, i) => (
          <OrderCardSkeleton key={i} />
        ))}
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.container}>
      <View style={styles.filtersWrap}>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        style={styles.filtersScroll}
        contentContainerStyle={styles.filters}
        onLayout={(e) => setTabsViewportWidth(e.nativeEvent.layout.width)}
        onContentSizeChange={(width) => setTabsContentWidth(width)}
        onScroll={(e) => setTabsScrollX(e.nativeEvent.contentOffset.x)}
        scrollEventThrottle={16}
      >
        <Pressable
          style={[styles.filterBtn, filter === "active" && styles.activeFilter]}
          onPress={() => setFilter("active")}
        >
          {renderFilterLabel("В роботі", activeCount, filter === "active")}
        </Pressable>
        <Pressable
          style={[styles.filterBtn, filter === "posted" && styles.activeFilter]}
          onPress={() => setFilter("posted")}
        >
          {renderFilterLabel(
            role === "DRIVER" ? "На підтвердженні" : "Створено",
            postedCount,
            filter === "posted"
          )}
        </Pressable>
        <Pressable
          style={[
            styles.filterBtn,
            filter === "history" && styles.activeFilter,
          ]}
          onPress={() => setFilter("history")}
        >
          {renderFilterLabel("Історія", 0, filter === "history")}
        </Pressable>
      </ScrollView>
      {showTabsScrollTrack && (
        <View style={styles.tabsScrollTrack}>
          <View
            style={[
              styles.tabsScrollThumb,
              { width: tabsThumbWidth, transform: [{ translateX: tabsThumbOffset }] },
            ]}
          />
        </View>
      )}
      </View>
      <LoadErrorNotice message={loadError} onRetry={refresh} retrying={refreshing || loading} />
      <KeyboardAwareFlatList
        data={filtered}
        renderItem={renderItem}
        keyExtractor={(o) => o.id.toString()}
        ListEmptyComponent={renderEmpty}
        onRefresh={refresh}
        refreshing={refreshing}
        contentContainerStyle={{ paddingBottom: 80 }}
        keyboardShouldPersistTaps="handled"
        extraScrollHeight={120}
        enableOnAndroid
      />
      {statusSheet}
      <DriverCompletionCelebration
        visible={Boolean(completionCelebration)}
        earnings={completionCelebration?.earnings}
        onClose={() => {
          const rateOrder = completionCelebration?.rateOrder;
          setCompletionCelebration(null);
          if (rateOrder) openRateUser(rateOrder, "CUSTOMER");
        }}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, paddingHorizontal: 12 },
  emptyState: { alignItems: "center", paddingHorizontal: 24, paddingTop: 56 },
  emptyIcon: {
    width: 64,
    height: 64,
    borderRadius: 32,
    backgroundColor: colors.primary100,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 14,
  },
  emptyTitle: { fontSize: 18, fontWeight: "700", color: colors.text, textAlign: "center" },
  emptyText: {
    fontSize: 14,
    lineHeight: 20,
    color: colors.textSecondary,
    textAlign: "center",
    marginTop: 6,
    maxWidth: 300,
  },
  emptyAction: { marginTop: 18, paddingHorizontal: 28 },
  card: {
    backgroundColor: "#fff",
    borderRadius: 16,
    paddingTop: 16,
    paddingBottom: 16,
    paddingHorizontal: 16,
    marginHorizontal: 12,
    marginVertical: 6,
    shadowColor: "#000",
    shadowOpacity: 0.05,
    shadowOffset: { width: 0, height: 2 },
    shadowRadius: 4,
    elevation: 2,
  },
  cardTop: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    gap: 8,
  },
  cardTopLeft: {
    flexDirection: "row",
    alignItems: "center",
    flexWrap: "wrap",
    gap: 8,
    flexShrink: 1,
  },
  updateMark: { fontSize: 12, fontWeight: "600", color: "#1D5FC4" },
  idActions: { flexDirection: "row", alignItems: "center" },
  iconBtn: { marginLeft: 16 },
  itemNumber: { fontSize: 13, fontWeight: "500", color: "#6B7280" },
  routeHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "flex-start",
    gap: 12,
    marginTop: 12,
  },
  routeTitle: {
    flex: 1,
    fontSize: 19,
    lineHeight: 24,
    fontWeight: "800",
    color: "#111827",
  },
  priceValue: {
    fontSize: 19,
    lineHeight: 24,
    fontWeight: "800",
    color: "#111827",
    textAlign: "right",
    fontVariant: ["tabular-nums"],
  },
  priceHint: {
    maxWidth: 120,
    fontSize: 13,
    lineHeight: 18,
    fontWeight: "600",
    color: "#6B7280",
  },
  routeList: { marginTop: 10 },
  routePoint: { flexDirection: "row", alignItems: "center", minHeight: 32 },
  routeDot: {
    width: 10,
    height: 10,
    borderRadius: 5,
    borderWidth: 2.5,
    marginRight: 10,
    backgroundColor: "#fff",
  },
  routeDotFrom: { borderColor: colors.green },
  routeDotTo: { borderColor: colors.orange },
  routeConnector: {
    width: 2,
    height: 6,
    marginLeft: 4,
    backgroundColor: "#E5E7EB",
  },
  routeAddress: { flex: 1, fontSize: 15, color: "#374151" },
  routeMapIcon: { marginLeft: 8 },
  metaLine: { marginTop: 8, fontSize: 13, color: "#6B7280" },
  actionRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    marginTop: 12,
  },
  primaryAction: { flex: 1 },
  actionTop: { marginTop: 12 },
  filtersWrap: {
    marginTop: 12,
    marginBottom: 8,
  },
  filtersScroll: {
    marginBottom: 2,
  },
  filters: {
    flexDirection: "row",
    gap: 8,
    paddingHorizontal: 12,
    paddingBottom: 6,
  },
  tabsScrollTrack: {
    height: 4,
    marginHorizontal: 12,
    borderRadius: 2,
    backgroundColor: "#D1D5DB",
    overflow: "hidden",
  },
  tabsScrollThumb: {
    height: "100%",
    borderRadius: 2,
    backgroundColor: "#9CA3AF",
  },
  filterBtn: {
    height: 44,
    paddingHorizontal: 24,
    borderRadius: 22,
    borderWidth: 1,
    borderColor: "#E5E7EB",
    justifyContent: "center",
    alignItems: "center",
    flexShrink: 0,
  },
  activeFilter: { backgroundColor: colors.green },
  activeFilterText: { color: "#fff" },
  filterText: { fontSize: 16, fontWeight: "600", color: "#111827" },
  filterLabelRow: { flexDirection: "row", alignItems: "center", gap: 6 },
  filterBadge: {
    minWidth: 22,
    height: 22,
    borderRadius: 11,
    paddingHorizontal: 7,
    backgroundColor: "#FEF2F2",
    borderWidth: 1,
    borderColor: "#FCA5A5",
    alignItems: "center",
    justifyContent: "center",
  },
  filterBadgeText: { color: "#B91C1C", fontSize: 12, fontWeight: "800" },
  activeFilterBadge: {
    backgroundColor: "rgba(255,255,255,0.18)",
    borderColor: "rgba(255,255,255,0.45)",
  },
  activeFilterBadgeText: { color: "#fff" },
  responsesBlock: { marginTop: 4 },
  responseCountChip: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "#ECFDF5",
    borderRadius: 8,
    paddingVertical: 6,
    paddingHorizontal: 10,
    marginTop: 8,
  },
  responseCountText: {
    marginLeft: 6,
    fontSize: 13,
    fontWeight: "600",
    color: "#065F46",
  },
  moveToHistoryHint: {
    marginTop: 10,
    fontSize: 13,
    color: "#6B7280",
    textAlign: "center",
  },
});

function formatDateLocal(value) {
  if (!value) return '';
  const d = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(d.getTime())) return '';
  const pad = (n) => (n < 10 ? `0${n}` : n);
  return `${pad(d.getDate())}.${pad(d.getMonth() + 1)}`;
}

function formatLoadDateLocal(order) {
  if (!order) return '';
  if (order.timingOption === 'ASAP') {
    return '\u042f\u043a\u043d\u0430\u0439\u0448\u0432\u0438\u0434\u0448\u0435';
  }
  if (order.timingOption === 'WITHIN_1_HOUR') {
    return '\u0414\u043e 1 \u0433\u043e\u0434';
  }
  if (order.freeDate) {
    const until = formatDateLocal(order.freeDateUntil);
    return until ? `Вільна до ${until}` : 'Вільна дата';
  }
  return formatDateLocal(order.loadFrom) || '-';
}
function shouldShowAgreedPriceOnly(order) {
  const price = Number(order?.price);
  return Boolean(order?.agreedPrice) && (!Number.isFinite(price) || price <= 0);
}

function shouldShowDriverProposedPrice(order) {
  return (
    Boolean(order?.isIntraCity) &&
    !["ACCEPTED", "IN_PROGRESS", "DELIVERED", "COMPLETED"].includes(order?.status)
  );
}


function formatOrderPriceView(order) {
  const price = Number(order?.price);
  if (shouldShowDriverProposedPrice(order)) {
    return { text: "Ціну пропонує водій", hint: true };
  }
  if (shouldShowAgreedPriceOnly(order) || (!Number.isFinite(price) && order?.agreedPrice)) {
    return { text: "Договірна", hint: true };
  }
  if (!Number.isFinite(price)) return { text: "—", hint: true };
  return { text: formatMoneyUah(price), hint: false };
}

function formatMeasure(value) {
  const num = Number(String(value ?? "").replace(",", "."));
  if (!Number.isFinite(num) || num <= 0) return "";
  return String(Math.round(num * 100) / 100).replace(".", ",");
}

function buildOrderMetaText(order) {
  const parts = [];
  const timing = formatLoadDateLocal(order);
  if (timing && timing !== "-") parts.push(timing);
  const distance = Number(order?.distance);
  if (Number.isFinite(distance) && distance > 0) {
    parts.push(`≈ ${distance < 10 ? formatMeasure(distance) : Math.round(distance)} км`);
  }
  const weight = formatMeasure(order?.cargoWeight);
  if (weight) parts.push(`${weight} кг`);
  const volume = formatMeasure(order?.cargoVolume);
  if (volume) parts.push(`${volume} м³`);
  if (order?.payment === "card") parts.push("картка");
  else if (order?.payment === "cash") parts.push("готівка");
  if (order?.agreedPrice && Number(order?.price) > 0) parts.push("ціна договірна");
  return parts.join(" · ");
}

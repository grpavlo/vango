import React from "react";
import { View, Text, StyleSheet, TouchableOpacity } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { colors, statusTones } from "./Colors";
import { completedOrdersText, formatMoneyUah, formatRating, getCompletedCount, getRealRating, formatDecimal, pluralUk } from "../format";

function formatDate(date) {
  if (!date) return "";
  const d = date instanceof Date ? date : new Date(date);
  const pad = (n) => (n < 10 ? `0${n}` : n);
  return `${pad(d.getDate())}.${pad(d.getMonth() + 1)}`;
}

function isOrderDateOutdated(order) {
  if (String(order?.timingOption || "").trim().toUpperCase() === "ASAP") return false;

  const backendOutdated = parseBooleanLike(order?.isDateOutdated);
  if (backendOutdated === true) return true;

  const staleDays = Number(order?.staleDays);
  if (Number.isFinite(staleDays) && staleDays > 0) return true;

  const staleSinceFromBackend = parseOrderDate(order?.staleSince);
  if (staleSinceFromBackend && new Date() >= staleSinceFromBackend) return true;

  const ref =
    order?.unloadTo ||
    order?.freeDateUntil ||
    order?.loadTo ||
    order?.loadFrom;
  if (!ref) return false;

  const baseDate = parseOrderDate(ref);
  if (!baseDate) return false;

  const staleSince = new Date(baseDate);
  staleSince.setHours(0, 0, 0, 0);
  staleSince.setDate(staleSince.getDate() + 1);

  return new Date() >= staleSince;
}

function parseBooleanLike(value) {
  if (typeof value === "boolean") return value;
  if (typeof value === "number") return value === 1;
  if (typeof value === "string") {
    const normalized = value.trim().toLowerCase();
    if (normalized === "true" || normalized === "1") return true;
    if (normalized === "false" || normalized === "0") return false;
  }
  return null;
}

function parseOrderDate(value) {
  if (!value) return null;
  if (value instanceof Date) {
    return Number.isNaN(value.getTime()) ? null : new Date(value.getTime());
  }
  if (typeof value === "number") {
    const parsedNumberDate = new Date(value);
    return Number.isNaN(parsedNumberDate.getTime()) ? null : parsedNumberDate;
  }
  if (typeof value !== "string") return null;

  const raw = value.trim().replace(",", " ");
  if (!raw) return null;

  if (/^\d{10,13}$/.test(raw)) {
    const ts = Number(raw);
    const parsedTsDate = new Date(raw.length === 10 ? ts * 1000 : ts);
    if (!Number.isNaN(parsedTsDate.getTime())) return parsedTsDate;
  }

  const ddMmYyyyMatch = raw.match(
    /^(\d{1,2})[.\-/](\d{1,2})(?:[.\-/](\d{2,4}))?(?:\s+(\d{1,2})(?::(\d{1,2}))?(?::(\d{1,2}))?)?$/
  );
  if (ddMmYyyyMatch) {
    const day = Number(ddMmYyyyMatch[1]);
    const month = Number(ddMmYyyyMatch[2]);
    const now = new Date();
    let year = ddMmYyyyMatch[3] ? Number(ddMmYyyyMatch[3]) : now.getFullYear();
    if (year < 100) year += 2000;
    const hours = ddMmYyyyMatch[4] ? Number(ddMmYyyyMatch[4]) : 0;
    const minutes = ddMmYyyyMatch[5] ? Number(ddMmYyyyMatch[5]) : 0;
    const seconds = ddMmYyyyMatch[6] ? Number(ddMmYyyyMatch[6]) : 0;
    const parsedDate = new Date(year, month - 1, day, hours, minutes, seconds);
    if (
      parsedDate.getFullYear() === year &&
      parsedDate.getMonth() === month - 1 &&
      parsedDate.getDate() === day &&
      parsedDate.getHours() === hours &&
      parsedDate.getMinutes() === minutes
    ) {
      return parsedDate;
    }
  }

  const isoLikeDateMatch = raw.match(
    /^(\d{4})-(\d{1,2})-(\d{1,2})(?:[T\s](\d{1,2})(?::(\d{1,2}))?(?::(\d{1,2}))?)?/
  );
  if (isoLikeDateMatch) {
    const year = Number(isoLikeDateMatch[1]);
    const month = Number(isoLikeDateMatch[2]);
    const day = Number(isoLikeDateMatch[3]);
    const hours = isoLikeDateMatch[4] ? Number(isoLikeDateMatch[4]) : 0;
    const minutes = isoLikeDateMatch[5] ? Number(isoLikeDateMatch[5]) : 0;
    const seconds = isoLikeDateMatch[6] ? Number(isoLikeDateMatch[6]) : 0;
    const parsedDate = new Date(year, month - 1, day, hours, minutes, seconds);
    if (
      parsedDate.getFullYear() === year &&
      parsedDate.getMonth() === month - 1 &&
      parsedDate.getDate() === day
    ) {
      return parsedDate;
    }
  }

  const dateOnlyFromTextMatch = raw.match(
    /(\d{1,2}[.\-/]\d{1,2}(?:[.\-/]\d{2,4})?)/
  );
  if (dateOnlyFromTextMatch) {
    return parseOrderDate(dateOnlyFromTextMatch[1]);
  }

  const parsed = new Date(raw);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

function parseMeasureNumber(value) {
  if (typeof value === "string") {
    const normalized = value.trim().replace(",", ".").replace(/\s+/g, "");
    return Number(normalized);
  }
  return Number(value);
}

function formatMeasureValue(value) {
  const num = parseMeasureNumber(value);
  if (!Number.isFinite(num)) return "";
  // Decimal comma, like distances: «1,5 м³».
  return formatDecimal(num, 2);
}

function formatOrderPrice(order) {
  const price = Number(order?.price);
  if (!Number.isFinite(price) || price <= 0) {
    return { value: order?.agreedPrice ? "Договірна" : "—", note: null };
  }
  return {
    value: formatMoneyUah(price),
    note: order?.agreedPrice ? "можна торгуватись" : null,
  };
}

function distanceKm(from, lat, lon) {
  const lat1 = Number(from?.latitude);
  const lon1 = Number(from?.longitude);
  const lat2 = Number(lat);
  const lon2 = Number(lon);
  if (![lat1, lon1, lat2, lon2].every(Number.isFinite)) return null;
  const toRad = (v) => (v * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
  return 6371 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

function formatKm(km) {
  if (!Number.isFinite(km)) return null;
  if (km < 1) return "< 1 км";
  return `${km < 10 ? km.toFixed(1).replace(".", ",") : Math.round(km)} км`;
}

function formatTimingOptionLabel(order) {
  switch (order?.timingOption) {
    case "ASAP":
      return "Якнайшвидше";
    case "WITHIN_1_HOUR":
      return "Подача до 1 год";
    default:
      return null;
  }
}

export default function OrderCard({
  order,
  onPress,
  highlighted,
  showResponseCount = true,
  driverLocation,
}) {
  const pickupCity =
    order.pickupCity ||
    ((order.pickupLocation || "").split(",")[1] || "").trim() ||
    order.pickupLocation;
  const dropoffCity =
    order.dropoffCity ||
    ((order.dropoffLocation || "").split(",")[1] || "").trim() ||
    order.dropoffLocation;

  const isDateOutdated = isOrderDateOutdated(order);
  const isIntraCityOrder = Boolean(order?.isIntraCity);
  const cargoVolume = parseMeasureNumber(order?.cargoVolume);
  const cargoWeight = parseMeasureNumber(order?.cargoWeight);
  const orderDisplayNumber = order?.orderNumber || order?.id;
  const price = formatOrderPrice(order);

  const customerRating = getRealRating(
    order?.customerRating ?? order?.customer?.rating,
    order?.customerRatingCount ?? order?.customer?.ratingCount
  );
  const customerCompletedOrders = getCompletedCount(
    order?.customerCompletedOrders ?? order?.customer?.completedOrders
  );

  const timingOptionLabel = formatTimingOptionLabel(order);
  const dateLabel = timingOptionLabel
    ? timingOptionLabel
    : order.freeDate
    ? order.freeDateUntil
      ? `Вільна дата до ${formatDate(order.freeDateUntil)}`
      : "Вільна дата"
    : order.loadFrom
    ? `Завантаження ${formatDate(order.loadFrom)}`
    : null;

  const routeKm = Number(order?.distance);
  const toPickupKm = formatKm(distanceKm(driverLocation, order.pickupLat, order.pickupLon));

  const meta = [
    dateLabel,
    Number.isFinite(routeKm) && routeKm > 0 ? `${formatKm(routeKm)} дорогою` : null,
    Number.isFinite(cargoWeight) && cargoWeight > 0 ? `${formatMeasureValue(cargoWeight)} кг` : null,
    Number.isFinite(cargoVolume) && cargoVolume > 0 ? `${formatMeasureValue(cargoVolume)} м³` : null,
  ].filter(Boolean);

  const extras = [
    { key: "pay", icon: order.payment === "card" ? "card-outline" : "cash-outline", text: order.payment === "card" ? "Картка" : "Готівка" },
    order.loadHelp && { key: "load", icon: "arrow-down-circle-outline", text: "Допомога із завантаженням" },
    order.unloadHelp && { key: "unload", icon: "arrow-up-circle-outline", text: "Допомога з розвантаженням" },
  ].filter(Boolean);

  const typeChip = isDateOutdated
    ? { text: "Дата минула", tone: statusTones.neutral }
    : isIntraCityOrder
    ? { text: "Місцеве", tone: statusTones.progress }
    : { text: "Міжміське", tone: { bg: "#FDE9DA", fg: "#C2410C" } };

  const muted = isDateOutdated && styles.mutedText;

  return (
    <TouchableOpacity
      onPress={onPress}
      activeOpacity={0.8}
      accessibilityRole="button"
      style={[
        styles.card,
        isDateOutdated && styles.cardOutdated,
        highlighted && styles.highlighted,
      ]}
    >
      <View style={styles.topRow}>
        <View style={[styles.chip, { backgroundColor: typeChip.tone.bg }]}>
          <View style={[styles.chipDot, { backgroundColor: typeChip.tone.fg }]} />
          <Text style={[styles.chipText, { color: typeChip.tone.fg }]}>{typeChip.text}</Text>
        </View>
        {orderDisplayNumber ? (
          <Text style={styles.orderNumber}>{"\u2116"} {orderDisplayNumber}</Text>
        ) : null}
      </View>

      <View style={styles.routeRow}>
        <Text style={[styles.route, muted]} numberOfLines={2}>
          {pickupCity} → {dropoffCity}
        </Text>
        <View style={styles.priceCol}>
          {isIntraCityOrder ? (
            <Text style={[styles.priceHint, muted]}>Ціну пропонуєте ви</Text>
          ) : (
            <>
              <Text style={[styles.price, muted]}>{price.value}</Text>
              {price.note && <Text style={styles.priceHint}>{price.note}</Text>}
            </>
          )}
        </View>
      </View>

      {meta.length > 0 && (
        <Text style={[styles.meta, muted]}>{meta.join(" · ")}</Text>
      )}

      {toPickupKm && (
        <View style={styles.toPickupRow}>
          <Ionicons name="navigate-outline" size={15} color={isDateOutdated ? colors.gray500 : colors.green} />
          <Text style={[styles.toPickupText, muted]}>{toPickupKm} до завантаження</Text>
        </View>
      )}

      <View style={styles.extrasRow}>
        {extras.map((e) => (
          <View key={e.key} style={styles.extra}>
            <Ionicons name={e.icon} size={14} color={colors.textSecondary} />
            <Text style={styles.extraText}>{e.text}</Text>
          </View>
        ))}
      </View>

      <View style={styles.footerRow}>
        <View style={styles.customerRow}>
          {customerRating ? (
            <>
              <Text style={styles.footerText}>Замовник</Text>
              <Ionicons name="star" size={14} color="#F59E0B" style={{ marginLeft: 6 }} />
              <Text style={styles.footerStrong}>{formatRating(customerRating)}</Text>
              <Text style={styles.footerText}>
                {" "}· {completedOrdersText(customerCompletedOrders, "CUSTOMER")}
              </Text>
            </>
          ) : (
            <Text style={styles.footerText}>Новий замовник</Text>
          )}
        </View>
        {showResponseCount && order.responseCount > 0 && (
          <View style={styles.customerRow}>
            <Ionicons name="people-outline" size={14} color={colors.textSecondary} />
            <Text style={[styles.footerText, { marginLeft: 4 }]}>
              {order.responseCount}{" "}
              {pluralUk(order.responseCount, ["водій обговорює", "водії обговорюють", "водіїв обговорюють"])}
            </Text>
          </View>
        )}
      </View>
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: "#fff",
    marginHorizontal: 12,
    marginVertical: 6,
    padding: 14,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: colors.border,
    gap: 8,
  },
  cardOutdated: { backgroundColor: "#F3F4F6" },
  highlighted: { borderWidth: 2, borderColor: colors.orange },
  topRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  chip: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 9,
    paddingVertical: 3,
    borderRadius: 999,
  },
  chipDot: { width: 6, height: 6, borderRadius: 3, marginRight: 5 },
  chipText: { fontSize: 12, fontWeight: "600" },
  orderNumber: { fontSize: 13, color: colors.textSecondary },
  routeRow: { flexDirection: "row", alignItems: "flex-start", gap: 12 },
  route: { flex: 1, fontSize: 17, fontWeight: "800", color: colors.gray900 },
  priceCol: { alignItems: "flex-end", maxWidth: 140 },
  price: { fontSize: 17, fontWeight: "800", color: colors.gray900 },
  priceHint: { fontSize: 12, color: colors.textSecondary, textAlign: "right" },
  meta: { fontSize: 13, color: colors.textSecondary },
  toPickupRow: { flexDirection: "row", alignItems: "center", gap: 4 },
  toPickupText: { fontSize: 13, fontWeight: "600", color: colors.green },
  mutedText: { color: colors.gray600 },
  extrasRow: { flexDirection: "row", flexWrap: "wrap", gap: 6 },
  extra: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 8,
    backgroundColor: colors.gray100,
  },
  extraText: { fontSize: 12, color: colors.textSecondary },
  footerRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    justifyContent: "space-between",
    alignItems: "center",
    gap: 6,
    paddingTop: 8,
    borderTopWidth: 1,
    borderTopColor: colors.border,
  },
  customerRow: { flexDirection: "row", alignItems: "center" },
  footerText: { fontSize: 12, color: colors.textSecondary },
  footerStrong: { fontSize: 12, fontWeight: "700", color: colors.text, marginLeft: 3 },
});

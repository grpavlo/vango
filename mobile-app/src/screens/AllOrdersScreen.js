import React, { useEffect, useState, useRef, useMemo } from "react";
import {
  View,
  FlatList,
  StyleSheet,
  Modal,
  SafeAreaView,
  ScrollView,
  Platform,
  TouchableOpacity,
  Dimensions,
  TextInput,
} from "react-native";
import { Host } from "react-native-portalize";
import { Marker, Circle, Polygon } from "react-native-maps";
import { Ionicons } from "@expo/vector-icons";
import AppMap from "../components/AppMap";
import AsyncStorage from "../personalStorage";
import * as Location from "expo-location";
import { useAuth } from "../AuthContext";
import { apiFetch, HOST_URL } from "../api";
import AppText from "../components/AppText";
import AddressSearchInput from "../components/AddressSearchInput";
import AppButton from "../components/AppButton";
import DateRangeInput from "../components/DateRangeInput";
import OrderCard from "../components/OrderCard";
import OrderCardSkeleton from "../components/OrderCardSkeleton";
import BottomSheet from "../components/BottomSheet";
import { colors } from "../components/Colors";
import { GOOGLE_PLACES_API_KEY } from "../config";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useToast } from "../components/Toast";
import { subscribeOrderChanges } from "../orderChangeEvents";
import LoadErrorNotice from "../components/LoadErrorNotice";
import { loadErrorMessage } from "../loadError";

// iOS cannot present the filter modal while the onboarding modal is still fading out.
const OPEN_FILTERS_DELAY_MS = Platform.OS === "ios" ? 450 : 0;

// Same grey as expired orders on the portal (driver-portal.tsx OUTDATED_COLOR).
const OUTDATED_MARKER_GREY = "#85898f";

export default function AllOrdersScreen({ navigation, route }) {
  const AUTO_REFRESH_INTERVAL_MS = 20000;
  const insets = useSafeAreaInsets();
  const { token } = useAuth();
  const toast = useToast();

  const [dateFrom, setDateFrom] = useState(() => new Date());
  const [dateTo, setDateTo] = useState(() => new Date());
  const [pickupCity, setPickupCity] = useState("");
  const [pickupPoint, setPickupPoint] = useState(null);
  const [dropoffCity, setDropoffCity] = useState("");
  const [dropoffPoint, setDropoffPoint] = useState(null);
  const [orders, setOrders] = useState([]);
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState("");
  const [filtersVisible, setFiltersVisible] = useState(false);
  // Summary of the filter that is actually applied to the list (not the draft in the modal).
  const [appliedFilterLabel, setAppliedFilterLabel] = useState("");
  const [refreshing, setRefreshing] = useState(false);
  const [radius, setRadius] = useState("30");
  const [location, setLocation] = useState(null);
  const wsRef = useRef(null);
  const wsShouldReconnectRef = useRef(true);
  const wsReconnectTimerRef = useRef(null);
  const autoRefreshTimerRef = useRef(null);
  const driverRoleReadyRef = useRef(false);
  const isScreenFocusedRef = useRef(
    typeof navigation?.isFocused === "function" ? navigation.isFocused() : false
  );
  const autoRefreshInFlightRef = useRef(false);
  const [detected, setDetected] = useState(false);
  const sheetRef = useRef(null);
  const listRef = useRef(null);
  const mapRef = useRef(null);
  const [highlightedId, setHighlightedId] = useState(null);
  const highlightTimer = useRef(null);
  const filtersRef = useRef(null);
  const fetchIdRef = useRef(0);
  const fetchOrdersRef = useRef(null);
  const [savedSearches, setSavedSearches] = useState([]);
  const [savedSearchesLoading, setSavedSearchesLoading] = useState(false);
  const [savingSearch, setSavingSearch] = useState(false);
  const [deletingSearchId, setDeletingSearchId] = useState(null);
  const [savedSearchesModalVisible, setSavedSearchesModalVisible] = useState(false);

  const CORRIDOR_HALF_WIDTH_KM = 50; 
  const originPoint = pickupPoint
    ? {
        latitude: parseFloat(pickupPoint.lat),
        longitude: parseFloat(pickupPoint.lon),
      }
    : location;
  const dropoffPointRad = dropoffPoint
    ? {
        latitude: parseFloat(dropoffPoint.lat),
        longitude: parseFloat(dropoffPoint.lon),
      }
    : null;

  const radiusKm = Number.parseFloat(radius || "0");
  const hasFiniteCoordinate = (value) =>
    value !== null &&
    value !== undefined &&
    value !== "" &&
    Number.isFinite(Number(value));
  const hasOrigin =
    !!originPoint &&
    Number.isFinite(originPoint.latitude) &&
    Number.isFinite(originPoint.longitude);
  const hasDropoff =
    !!dropoffPointRad &&
    Number.isFinite(dropoffPointRad.latitude) &&
    Number.isFinite(dropoffPointRad.longitude);
  const hasRadius = Number.isFinite(radiusKm) && radiusKm > 0;
  const canUsePickupRadius = hasRadius && hasOrigin;
  const canUseDropoffRadius = hasRadius && hasDropoff;
  const hasCorridor = hasOrigin && hasDropoff;
  const shouldUseRadiusQuery = canUsePickupRadius && !hasCorridor;
  const corridorDistanceKm =
    hasOrigin && hasDropoff
      ? haversine(
          originPoint.latitude,
          originPoint.longitude,
          dropoffPointRad.latitude,
          dropoffPointRad.longitude
        )
      : null;
  const shouldShowCorridorPolygon =
    hasOrigin &&
    hasDropoff &&
    Number.isFinite(corridorDistanceKm) &&
    corridorDistanceKm >= 40;

 
  const pickupCityFilter = (pickupPoint?.city || pickupCity || "").trim();
  const dropoffCityFilter = (dropoffPoint?.city || dropoffCity || "").trim();

  
  const sameCityFilter =
    pickupCityFilter &&
    dropoffCityFilter &&
    pickupCityFilter.toLowerCase() === dropoffCityFilter.toLowerCase();

  const shouldFilterByPickupCity =
    !!pickupCityFilter && !shouldUseRadiusQuery && !hasCorridor;
  const shouldFilterByDropoffCity =
    !!dropoffCityFilter && !shouldUseRadiusQuery && !hasCorridor;

  const corridorCorners = useMemo(() => {
    if (!hasOrigin || !hasDropoff) return null;
    const A = {
      lat: Number(originPoint.latitude),
      lon: Number(originPoint.longitude),
    };
    const B = { lat: Number(dropoffPointRad.latitude), lon: Number(dropoffPointRad.longitude) };
    try {
      const corners = rectCornersFromAB(A, B, CORRIDOR_HALF_WIDTH_KM).map(
        (p) => ({
          latitude: Number(p.lat),
          longitude: Number(p.lon),
        })
      );
      // РјР°С” Р±СѓС‚Рё РјС–РЅС–РјСѓРј 4 С‚РѕС‡РєРё + РїРѕРІС‚РѕСЂ РїРµСЂС€РѕС— (5)
      if (
        corners.some(
          (c) => Number.isNaN(c.latitude) || Number.isNaN(c.longitude)
        )
      )
        return null;
      return corners;
    } catch (e) {
      console.log("rectCornersFromAB error:", e);
      return null;
    }
  }, [hasOrigin, hasDropoff, originPoint, dropoffPointRad]);

  useEffect(() => {
    let mounted = true;
    async function detectCity() {
      try {
        const { status } = await Location.requestForegroundPermissionsAsync();
        if (status === "granted") {
          const loc = await Location.getCurrentPositionAsync({});
          if (!mounted) return;
          const locObj = {
            latitude: loc.coords.latitude,
            longitude: loc.coords.longitude,
          };
          setLocation(locObj);
          await AsyncStorage.setItem("location", JSON.stringify(locObj));
          const res = await fetch(
            `https://nominatim.openstreetmap.org/reverse?lat=${loc.coords.latitude}&lon=${loc.coords.longitude}&format=json&addressdetails=1`,
            { headers: { "User-Agent": "vango-app" } }
          );
          const data = await res.json();
          if (!mounted) return;
          const addr = data.address || {};
          const city =
            addr.city || addr.town || addr.village || addr.state || "";
          setPickupCity(city);
          setPickupPoint(null);
          if (city) await AsyncStorage.setItem("pickupCity", city);
        }
      } catch {}
      setDetected(true);
    }

    async function init() {
      try {
        const storedCity = await AsyncStorage.getItem("pickupCity");
        const locStr = await AsyncStorage.getItem("location");
        if (storedCity) {
          setPickupCity(storedCity);
          setPickupPoint(null);
        }
        if (locStr) setLocation(JSON.parse(locStr));
        if (storedCity || locStr) {
          setDetected(true);
          return;
        }
      } catch {}
      detectCity();
    }

    init();
    return () => { mounted = false; };
  }, []);

  fetchOrdersRef.current = fetchOrders;

  // `openFilters` (driver onboarding) opens the filter once; the param is reset
  // so returning to the tab does not reopen it.
  const openFiltersRequested = route?.params?.openFilters === true;
  const openFiltersTimerRef = useRef(null);
  useEffect(() => () => clearTimeout(openFiltersTimerRef.current), []);
  useEffect(() => {
    if (!openFiltersRequested) return;
    navigation.setParams({ openFilters: undefined });
    clearTimeout(openFiltersTimerRef.current);
    openFiltersTimerRef.current = setTimeout(
      () => setFiltersVisible(true),
      OPEN_FILTERS_DELAY_MS
    );
  }, [openFiltersRequested, navigation]);

  useEffect(() => {
    if (!detected) return;
    fetchOrders();
  }, [detected, pickupPoint, dropoffPoint]);

  useEffect(() => {
    const onFocus = () => {
      isScreenFocusedRef.current = true;
      if (fetchOrdersRef.current) fetchOrdersRef.current();
      loadSavedSearches();
    };
    const onBlur = () => {
      isScreenFocusedRef.current = false;
    };

    const unsubFocus = navigation.addListener("focus", onFocus);
    const unsubBlur = navigation.addListener("blur", onBlur);
    if (typeof navigation?.isFocused === "function" && navigation.isFocused()) {
      onFocus();
    }
    return () => {
      unsubFocus();
      unsubBlur();
    };
  }, [navigation]);

  useEffect(() => {
    if (!token) return undefined;
    return subscribeOrderChanges(() => {
      if (fetchOrdersRef.current) fetchOrdersRef.current();
    });
  }, [token]);

  useEffect(() => {
    if (!token) return;
    loadSavedSearches();
  }, [token]);

  useEffect(() => {
    if (!detected) return;
    wsShouldReconnectRef.current = true;
    connectWs();
    return () => {
      wsShouldReconnectRef.current = false;
      if (wsReconnectTimerRef.current) {
        clearTimeout(wsReconnectTimerRef.current);
        wsReconnectTimerRef.current = null;
      }
      if (wsRef.current) wsRef.current.close();
      if (highlightTimer.current) clearTimeout(highlightTimer.current);
    };
  }, [detected, token, location, pickupPoint, dropoffPoint]);

  useEffect(() => {
    if (!detected || !token) return;

    const runAutoRefresh = async () => {
      if (!isScreenFocusedRef.current) return;
      if (autoRefreshInFlightRef.current) return;
      autoRefreshInFlightRef.current = true;
      try {
        if (fetchOrdersRef.current) {
          await fetchOrdersRef.current();
        }
      } catch (err) {
        console.log("auto refresh error", err);
      } finally {
        autoRefreshInFlightRef.current = false;
      }
    };

    autoRefreshTimerRef.current = setInterval(
      runAutoRefresh,
      AUTO_REFRESH_INTERVAL_MS
    );
    return () => {
      if (autoRefreshTimerRef.current) {
        clearInterval(autoRefreshTimerRef.current);
        autoRefreshTimerRef.current = null;
      }
    };
  }, [detected, token, AUTO_REFRESH_INTERVAL_MS]);

  useEffect(() => {
    filtersRef.current = { passesFilters, hasCorridor };
  });

  function buildSavedSearchPayload() {
    const currentPickupCity = (pickupPoint?.city || pickupCity || "").trim();
    const currentDropoffCity = (dropoffPoint?.city || dropoffCity || "").trim();
    if (!currentPickupCity) {
      toast.show("Вкажіть місто завантаження");
      return null;
    }
    if (!hasOrigin) {
      toast.show("Не вдалося визначити центр пошуку");
      return null;
    }
    if (!hasRadius) {
      toast.show("Вкажіть радіус пошуку");
      return null;
    }

    return {
      pickupCity: currentPickupCity,
      dropoffCity: currentDropoffCity || null,
      lat: Number(originPoint.latitude),
      lon: Number(originPoint.longitude),
      dropoffLat: dropoffPoint ? Number(dropoffPoint.lat) : null,
      dropoffLon: dropoffPoint ? Number(dropoffPoint.lon) : null,
      radius: radiusKm,
    };
  }

  async function ensureDriverRoleForSavedSearches() {
    if (driverRoleReadyRef.current || !token) return;
    const me = await apiFetch("/auth/me", {
      headers: { Authorization: `Bearer ${token}` },
    });
    const serverRole = String(me?.role || "").trim().toUpperCase();
    if (serverRole === "CUSTOMER") {
      await apiFetch("/auth/role", {
        method: "PUT",
        headers: { Authorization: `Bearer ${token}` },
        body: JSON.stringify({ role: "BOTH" }),
      });
    }
    driverRoleReadyRef.current = true;
  }

  async function loadSavedSearches() {
    try {
      setSavedSearchesLoading(true);
      await ensureDriverRoleForSavedSearches();
      const data = await apiFetch("/saved-searches", {
        headers: { Authorization: `Bearer ${token}` },
      });
      setSavedSearches(Array.isArray(data) ? data : []);
    } catch (err) {
      console.log("loadSavedSearches error", err);
    } finally {
      setSavedSearchesLoading(false);
    }
  }

  async function saveCurrentSearch() {
    const payload = buildSavedSearchPayload();
    if (!payload) return;

    try {
      setSavingSearch(true);
      await ensureDriverRoleForSavedSearches();
      await apiFetch("/saved-searches", {
        method: "POST",
        headers: { Authorization: `Bearer ${token}` },
        body: JSON.stringify(payload),
      });
      await loadSavedSearches();
      toast.show("Критерій пошуку збережено");
    } catch (err) {
      toast.show(err.message || "Не вдалося зберегти критерій");
    } finally {
      setSavingSearch(false);
    }
  }

  async function removeSavedSearch(id) {
    try {
      setDeletingSearchId(id);
      await ensureDriverRoleForSavedSearches();
      await apiFetch(`/saved-searches/${id}`, {
        method: "DELETE",
        headers: { Authorization: `Bearer ${token}` },
      });
      setSavedSearches((prev) => prev.filter((item) => item.id !== id));
      toast.show("Критерій видалено");
    } catch (err) {
      toast.show(err.message || "Не вдалося видалити критерій");
    } finally {
      setDeletingSearchId(null);
    }
  }

  function applySavedSearch(savedSearch) {
    const nextPoint = {
      city: savedSearch.pickupCity,
      lat: Number(savedSearch.lat),
      lon: Number(savedSearch.lon),
    };
    const hasSavedDropoffCity = !!String(savedSearch.dropoffCity || "").trim();
    const hasSavedDropoffPoint =
      hasFiniteCoordinate(savedSearch.dropoffLat) &&
      hasFiniteCoordinate(savedSearch.dropoffLon);
    const nextDropoffPoint = hasSavedDropoffPoint
      ? {
          city: savedSearch.dropoffCity || "",
          lat: Number(savedSearch.dropoffLat),
          lon: Number(savedSearch.dropoffLon),
        }
      : null;

    setPickupCity(savedSearch.pickupCity || "");
    setPickupPoint(nextPoint);
    setDropoffCity(hasSavedDropoffCity ? savedSearch.dropoffCity : "");
    setDropoffPoint(nextDropoffPoint);
    setRadius(String(Math.round(Number(savedSearch.radius))));
    setSavedSearchesModalVisible(false);
    setFiltersVisible(false);
    toast.show("Критерій застосовано");
  }

  async function fetchOrders(overrideRadiusQuery = null) {
    // skip navigation focus event objects
    if (overrideRadiusQuery && typeof overrideRadiusQuery === 'object' && overrideRadiusQuery.type === 'focus') {
      overrideRadiusQuery = null;
    }
    const currentFetchId = ++fetchIdRef.current;
    const useRadiusOverride =
      overrideRadiusQuery &&
      overrideRadiusQuery.lat != null &&
      overrideRadiusQuery.lon != null &&
      overrideRadiusQuery.radius != null;
    try {
      setLoading(true);
      const params = new URLSearchParams();
      if (dateFrom && dateTo) {
        params.append("dateFrom", formatDateFull(dateFrom));
        params.append("dateTo", formatDateFull(dateTo));
      }
      const hasOriginForRadius = !useRadiusOverride && originPoint && hasRadius;
      const hasDropoffForRadius = !useRadiusOverride && dropoffPointRad && hasRadius;
      const useRadiusOnBackend = !hasCorridor && (hasOriginForRadius || hasDropoffForRadius);

      if (useRadiusOverride) {
        params.append("lat", overrideRadiusQuery.lat.toString());
        params.append("lon", overrideRadiusQuery.lon.toString());
        params.append("radius", overrideRadiusQuery.radius.toString());
      } else {
        if (useRadiusOnBackend) {
          if (hasOriginForRadius) {
            params.append("lat", originPoint.latitude.toString());
            params.append("lon", originPoint.longitude.toString());
            params.append("radius", radiusKm.toString());
          }
          if (hasDropoffForRadius) {
            params.append("dropoffLat", dropoffPointRad.latitude.toString());
            params.append("dropoffLon", dropoffPointRad.longitude.toString());
            params.append("dropoffRadius", radiusKm.toString());
          }
        }
        if (!useRadiusOnBackend && !hasCorridor) {
          if (sameCityFilter && pickupCityFilter) {
            params.append("pickupCity", pickupCityFilter);
            params.append("dropoffCity", dropoffCityFilter);
          } else {
            if (shouldFilterByPickupCity && pickupCityFilter) {
              params.append("pickupCity", pickupCityFilter);
            }
            if (shouldFilterByDropoffCity && dropoffCityFilter) {
              params.append("dropoffCity", dropoffCityFilter);
            }
          }
        }
      }
      // const origin = pickupPoint
      //   ? {
      //       latitude: parseFloat(pickupPoint.lat),
      //       longitude: parseFloat(pickupPoint.lon),
      //     }
      //   : location;

      // const useRadius =
      //   !(pickupPoint && dropoffPoint) &&
      //   radius &&
      //   origin &&
      //   !isNaN(parseFloat(radius));
      // if (!useRadius && pickupCity)
      //   params.append("pickupCity", pickupPoint?.city || pickupCity);
      // if (useRadius) {
      //   params.append("lat", origin.latitude);
      //   params.append("lon", origin.longitude);
      //   params.append("radius", parseFloat(radius));
      // }
      const query = params.toString();
      const data = await apiFetch(`/orders${query ? `?${query}` : ""}`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      let list = data.available;

      const effectiveHasCorridor = useRadiusOverride ? false : !!(originPoint && dropoffPoint);
      const effectiveOrigin = useRadiusOverride
        ? { latitude: overrideRadiusQuery.lat, longitude: overrideRadiusQuery.lon }
        : originPoint;
      const effectiveRadiusKm = useRadiusOverride
        ? parseFloat(overrideRadiusQuery.radius)
        : radiusKm;
      const effectiveCanUsePickupR = useRadiusOverride || canUsePickupRadius;
      const effectiveCanUseDropoffR = useRadiusOverride ? false : canUseDropoffRadius;

      const hasCorridor = effectiveHasCorridor;
      const A = hasCorridor
        ? {
            lat: Number(originPoint.latitude),
            lon: Number(originPoint.longitude),
          }
        : null;
      const B = hasCorridor
        ? { lat: Number(dropoffPoint.lat), lon: Number(dropoffPoint.lon) }
        : null;
      const D = CORRIDOR_HALF_WIDTH_KM;

      const rKm = effectiveRadiusKm;
      const canUsePickupR = effectiveCanUsePickupR;
      const canUseDropoffR = effectiveCanUseDropoffR;

      if (currentFetchId !== fetchIdRef.current) return;

      list = list.filter((o) => {
        if (useRadiusOverride) {
          const P1 =
            o.pickupLat && o.pickupLon
              ? { lat: Number(o.pickupLat), lon: Number(o.pickupLon) }
              : null;
          return P1 && inRadiusKm(P1, effectiveOrigin, rKm);
        }
        if (useRadiusOnBackend) {
          return true;
        }
        // РЇРєС‰Рѕ РјС–СЃС‚Рѕ Р·Р°РІР°РЅС‚Р°Р¶РµРЅРЅСЏ С‚Р° СЂРѕР·РІР°РЅС‚Р°Р¶РµРЅРЅСЏ РѕРґРЅР°РєРѕРІС– РІ С„С–Р»СЊС‚СЂС–
        // (РЅР°РїСЂРёРєР»Р°Рґ, РљРёС—РІвЂ“РљРёС—РІ) С– РЅРµРјР°С” РєРѕСЂРёРґРѕСЂСѓ / СЂР°РґС–СѓСЃР°:
        // РїРѕРєР°Р·СѓС”РјРѕ РўР†Р›Р¬РљР Р·Р°РјРѕРІР»РµРЅРЅСЏ, РґРµ РѕР±РёРґРІР° РјС–СЃС‚Р° СЃРїС–РІРїР°РґР°СЋС‚СЊ
        if (sameCityFilter && !shouldUseRadiusQuery && !hasCorridor) {
          const city = pickupCityFilter.toLowerCase();
          const orderPickup = (o.pickupCity || "").toLowerCase();
          const orderDropoff = (o.dropoffCity || "").toLowerCase();
          return orderPickup.includes(city) && orderDropoff.includes(city);
        }

        const P1 =
          o.pickupLat && o.pickupLon
            ? { lat: Number(o.pickupLat), lon: Number(o.pickupLon) }
            : null;
        const P2 =
          o.dropoffLat && o.dropoffLon
            ? { lat: Number(o.dropoffLat), lon: Number(o.dropoffLon) }
            : null;

        const inCorridor = hasCorridor && P1 && isInsideCorridor(P1, A, B, D);

        const inPickupRadius =
          canUsePickupR && P1 && inRadiusKm(P1, originPoint, rKm);

        const inDropoffRadius =
          canUseDropoffR && P2 && inRadiusKm(P2, dropoffPointRad, rKm);

        // Р’РёРїР°РґРѕРє Р· РєРѕСЂРёРґРѕСЂРѕРј: РїРѕРєР°Р·СѓС”РјРѕ Р·Р°РјРѕРІР»РµРЅРЅСЏ РІ СЂР°РґС–СѓСЃС– РІС–Рґ С‚РѕС‡РѕРє РђР‘Рћ РІ РєРѕСЂРёРґРѕСЂС–
        if (hasCorridor) {
          let matchesPickupCity = true;
          if (pickupCityFilter) {
            const pc = pickupCityFilter.toLowerCase();
            const orderPickup = (o.pickupCity || "").toLowerCase();
            matchesPickupCity = orderPickup.includes(pc);
          }
          return matchesPickupCity || inCorridor || inPickupRadius || inDropoffRadius;
        }

        // РЇРєС‰Рѕ РЅРµРјР°С” РєРѕСЂРёРґРѕСЂСѓ, Р°Р»Рµ С” СЂР°РґС–СѓСЃ(Рё) вЂ“ РїСЂР°С†СЋС”РјРѕ РїРѕ СЂР°РґС–СѓСЃСѓ
        if (canUsePickupR || canUseDropoffR) {
          return inPickupRadius || inDropoffRadius;
        }

        // Р‘РµР· РіРµРѕРјРµС‚СЂС–С— вЂ“ Р·Р°Р»РёС€Р°С”РјРѕ Р·Р°РјРѕРІР»РµРЅРЅСЏ
        return true;
      });

      if (currentFetchId !== fetchIdRef.current) return;
      setOrders(list);
      setLoadError("");

      // if (!(pickupPoint && dropoffPoint) && radius && origin) {
      //   const r = parseFloat(radius);
      //   if (!isNaN(r) && r > 0) {
      //     list = list.filter((o) => {
      //       if (!o.pickupLat || !o.pickupLon) return false;
      //       const dist = haversine(
      //         origin.latitude,
      //         origin.longitude,
      //         o.pickupLat,
      //         o.pickupLon
      //       );
      //       return dist <= r;
      //     });
      //   }
      // }
      // ... РїС–СЃР»СЏ setOrders(list) вЂ” Р—РђРњР†РќР РЅР°:
      // if (originPoint && dropoffPoint) {
      //   const A = {
      //     lat: parseFloat(originPoint.latitude),
      //     lon: parseFloat(originPoint.longitude),
      //   };
      //   const B = {
      //     lat: parseFloat(dropoffPoint.lat),
      //     lon: parseFloat(dropoffPoint.lon),
      //   };
      //   const D = CORRIDOR_HALF_WIDTH_KM; // РєРј РІС–РґСЃС‚СѓРї РІС–Рґ РїСЂСЏРјРѕС—

      //   list = list.filter((o) => {
      //     if (!o.pickupLat || !o.pickupLon || !o.dropoffLat || !o.dropoffLon)
      //       return false;
      //     const P1 = { lat: Number(o.pickupLat), lon: Number(o.pickupLon) };
      //     const P2 = { lat: Number(o.dropoffLat), lon: Number(o.dropoffLon) };
      //     return isInsideCorridor(P1, A, B, D) || isInsideCorridor(P2, A, B, D);
      //   });
      // }
      // setOrders(list);

      setLoading(false);
    } catch (err) {
      console.log(err);
      if (currentFetchId === fetchIdRef.current) {
        setLoadError(loadErrorMessage(err, "Не вдалося завантажити замовлення. Спробуйте ще раз."));
      }
      setLoading(false);
    }
  }

  function inRadiusKm(point, center, rKm) {
    if (!point || !center) return false;
    return (
      haversine(center.latitude, center.longitude, point.lat, point.lon) <= rKm
    );
  }

  function isActiveFreeDate(order) {
    if (!order?.freeDate) return false;
    if (!order.freeDateUntil) return true;
    const expiresAt = parseOrderDate(order.freeDateUntil);
    if (!expiresAt) return false;
    expiresAt.setHours(23, 59, 59, 999);
    return !Number.isNaN(expiresAt.getTime()) && expiresAt >= new Date();
  }

  function isDateOutdated(order) {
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

  function passesFilters(o) {
    if (o.deleted) return false;
    if (o.status !== "CREATED") return false;
    const activeFreeDate = isActiveFreeDate(o);
    const outdated = isDateOutdated(o);
    if (o.freeDate && !activeFreeDate && !outdated) return false;
    if (!activeFreeDate && !outdated && dateFrom && dateTo) {
      const orderDay = parseOrderDate(o.loadFrom);
      if (!orderDay) return false;
      orderDay.setHours(0, 0, 0, 0);
      const fromDay = new Date(dateFrom);
      fromDay.setHours(0, 0, 0, 0);
      const toDay = new Date(dateTo);
      toDay.setHours(0, 0, 0, 0);
      if (orderDay < fromDay || orderDay > toDay) return false;
    }

    // РЇРєС‰Рѕ РјС–СЃС‚Рѕ Р·Р°РІР°РЅС‚Р°Р¶РµРЅРЅСЏ С‚Р° СЂРѕР·РІР°РЅС‚Р°Р¶РµРЅРЅСЏ РѕРґРЅР°РєРѕРІС– РІ С„С–Р»СЊС‚СЂС–
    // (РЅР°РїСЂРёРєР»Р°Рґ, РљРёС—РІвЂ“РљРёС—РІ) С– РЅРµРјР°С” РєРѕСЂРёРґРѕСЂСѓ / СЂР°РґС–СѓСЃР°:
    // РїРѕРєР°Р·СѓС”РјРѕ РўР†Р›Р¬РљР Р·Р°РјРѕРІР»РµРЅРЅСЏ, РґРµ РѕР±РёРґРІР° РјС–СЃС‚Р° СЃРїС–РІРїР°РґР°СЋС‚СЊ
    if (sameCityFilter && !shouldUseRadiusQuery && !hasCorridor) {
      const city = pickupCityFilter.toLowerCase();
      const orderPickup = (o.pickupCity || "").toLowerCase();
      const orderDropoff = (o.dropoffCity || "").toLowerCase();
      return orderPickup.includes(city) && orderDropoff.includes(city);
    }

    const rKm = radiusKm;
    const canUsePickupR = canUsePickupRadius;
    const canUseDropoffR = canUseDropoffRadius;

    if (shouldFilterByPickupCity) {
      const pc = pickupCityFilter.toLowerCase();
      if (pc) {
        const orderPickup = (o.pickupCity || "").toLowerCase();
        if (!orderPickup.includes(pc)) return false;
      }
    }

    if (shouldFilterByDropoffCity) {
      const dc = dropoffCityFilter.toLowerCase();
      if (dc) {
        const orderDropoff = (o.dropoffCity || "").toLowerCase();
        if (!orderDropoff.includes(dc)) return false;
      }
    }

    const P1 =
      o.pickupLat && o.pickupLon
        ? { lat: Number(o.pickupLat), lon: Number(o.pickupLon) }
        : null;
    const P2 =
      o.dropoffLat && o.dropoffLon
        ? { lat: Number(o.dropoffLat), lon: Number(o.dropoffLon) }
        : null;

    const A = hasCorridor
      ? {
          lat: Number(originPoint.latitude),
          lon: Number(originPoint.longitude),
        }
      : null;
    const B = hasCorridor
      ? { lat: Number(dropoffPoint.lat), lon: Number(dropoffPoint.lon) }
      : null;
    const D = CORRIDOR_HALF_WIDTH_KM;

    const inCorridor =
      hasCorridor && P1 && isInsideCorridor(P1, A, B, D);

    const inPickupRadius =
      canUsePickupR && P1 && inRadiusKm(P1, originPoint, rKm);

    const inDropoffRadius =
      canUseDropoffR && P2 && inRadiusKm(P2, dropoffPointRad, rKm);

    // Р’РёРїР°РґРѕРє Р· РєРѕСЂРёРґРѕСЂРѕРј: РїРѕРєР°Р·СѓС”РјРѕ Р·Р°РјРѕРІР»РµРЅРЅСЏ РІ СЂР°РґС–СѓСЃС– РІС–Рґ С‚РѕС‡РѕРє РђР‘Рћ РІ РєРѕСЂРёРґРѕСЂС–
    if (hasCorridor) {
      let matchesPickupCity = true;
      if (pickupCityFilter) {
        const pc = pickupCityFilter.toLowerCase();
        const orderPickup = (o.pickupCity || "").toLowerCase();
        matchesPickupCity = orderPickup.includes(pc);
      }
      return matchesPickupCity || inCorridor || inPickupRadius || inDropoffRadius;
    }

    // РЇРєС‰Рѕ РЅРµРјР°С” РєРѕСЂРёРґРѕСЂСѓ, Р°Р»Рµ С” СЂР°РґС–СѓСЃ(Рё) вЂ“ РїСЂР°С†СЋС”РјРѕ РїРѕ СЂР°РґС–СѓСЃСѓ
    if (canUsePickupR || canUseDropoffR) {
      return inPickupRadius || inDropoffRadius;
    }

    // Р‘РµР· РіРµРѕРјРµС‚СЂС–С— вЂ“ Р·Р°Р»РёС€Р°С”РјРѕ Р·Р°РјРѕРІР»РµРЅРЅСЏ
    return true;
  }

  function connectWs() {
    if (!token) return;
    if (wsReconnectTimerRef.current) {
      clearTimeout(wsReconnectTimerRef.current);
      wsReconnectTimerRef.current = null;
    }
    if (wsRef.current) wsRef.current.close();
    const params = new URLSearchParams();
    if (dateFrom && dateTo) {
      params.append("dateFrom", formatDateFull(dateFrom));
      params.append("dateTo", formatDateFull(dateTo));
    }
    // РЇРєС‰Рѕ РјС–СЃС‚Рѕ Р·Р°РІР°РЅС‚Р°Р¶РµРЅРЅСЏ С‚Р° СЂРѕР·РІР°РЅС‚Р°Р¶РµРЅРЅСЏ РѕРґРЅР°РєРѕРІС– - РґРѕРґР°С”РјРѕ РѕР±РёРґРІР° РїР°СЂР°РјРµС‚СЂРё
    if (sameCityFilter && pickupCityFilter && !shouldUseRadiusQuery && !hasCorridor) {
      params.append("pickupCity", pickupCityFilter);
      params.append("dropoffCity", dropoffCityFilter);
    } else {
      // РЇРєС‰Рѕ РјС–СЃС‚Р° СЂС–Р·РЅС– Р°Р±Рѕ РЅРµ Р·Р°РґР°РЅС– - РґРѕРґР°С”РјРѕ РѕРєСЂРµРјРѕ
      if (shouldFilterByPickupCity && pickupCityFilter) {
        params.append("pickupCity", pickupCityFilter);
      }
      if (shouldFilterByDropoffCity && dropoffCityFilter) {
        params.append("dropoffCity", dropoffCityFilter);
      }
    }
    if (shouldUseRadiusQuery && originPoint) {
      params.append("lat", originPoint.latitude.toString());
      params.append("lon", originPoint.longitude.toString());
      params.append("radius", radiusKm.toString());
    }
    // const useRadius =
    //   !(pickupPoint && dropoffPoint) &&
    //   radius &&
    //   origin &&
    //   !isNaN(parseFloat(radius));
    // if (!useRadius && pickupCity)
    //   params.append("pickupCity", pickupPoint?.city || pickupCity);
    // if (useRadius) {
    //   params.append("lat", origin.latitude);
    //   params.append("lon", origin.longitude);
    //   params.append("radius", parseFloat(radius));
    // }
    const url = `${HOST_URL.replace(
      /^http/,
      "ws"
    )}/api/orders/stream?${params.toString()}`;
    const ws = new WebSocket(url, null, {
      headers: { Authorization: `Bearer ${token}` },
    });
    wsRef.current = ws;
    ws.onmessage = (ev) => {
      if (wsRef.current !== ws) return;
      try {
        const order = JSON.parse(ev.data);
        const { passesFilters: passes, hasCorridor: inCorridor } = filtersRef.current || {};
        setOrders((prev) => {
          if (order.deleted) {
            return prev.filter((o) => o.id !== order.id);
          }
          if (inCorridor) {
            if (order.status !== "CREATED" && prev.some((o) => o.id === order.id)) {
              return prev.filter((o) => o.id !== order.id);
            }
            return prev;
          }
          const idx = prev.findIndex((o) => o.id === order.id);
          if (passes && !passes(order)) {
            if (idx >= 0 && order.status !== "CREATED") {
              return prev.filter((o) => o.id !== order.id);
            }
            return prev;
          }
          if (idx >= 0) {
            const copy = [...prev];
            copy[idx] = order;
            return copy;
          }
          return [order, ...prev];
        });
      } catch (e) {
        console.log("ws message error", e);
      }
    };
    ws.onclose = () => {
      if (wsRef.current !== ws) return;
      if (!wsShouldReconnectRef.current || !token) return;
      wsReconnectTimerRef.current = setTimeout(() => {
        connectWs();
      }, 1500);
    };
    ws.onerror = (e) => {
      if (wsRef.current !== ws) return;
      console.log("ws error", e.message);
    };
  }

  function clearFilters() {
    const now = new Date();
    setDateFrom(now);
    setDateTo(now);
    setPickupCity("");
    setPickupPoint(null);
    setDropoffCity("");
    setDropoffPoint(null);
    setRadius("30");
  }

  const isSameDay = (d) => {
    const v = d instanceof Date ? d : new Date(d);
    const now = new Date();
    return Number.isFinite(v.getTime()) && v.toDateString() === now.toDateString();
  };
  const hasActiveFilters =
    Boolean(pickupCity || dropoffCity) ||
    String(radius) !== "30" ||
    !isSameDay(dateFrom) ||
    !isSameDay(dateTo);

  function buildFilterLabel() {
    if (!hasActiveFilters) return "";
    const from = (pickupPoint?.city || pickupCity || "").trim();
    const to = (dropoffPoint?.city || dropoffCity || "").trim();
    const parts = [];
    if (from || to) parts.push(to ? `${from || "Будь-звідки"} → ${to}` : from);
    if (from || to || String(radius) !== "30") parts.push(`${radius} км`);
    if (!isSameDay(dateFrom) || !isSameDay(dateTo)) {
      const a = formatDateFull(dateFrom instanceof Date ? dateFrom : new Date(dateFrom)).slice(0, 5);
      const b = formatDateFull(dateTo instanceof Date ? dateTo : new Date(dateTo)).slice(0, 5);
      parts.push(a === b ? a : `${a}–${b}`);
    }
    return parts.join(" · ");
  }

  async function refresh() {
    setRefreshing(true);
    await fetchOrders();
    setRefreshing(false);
  }

  function renderItem({ item }) {
    return (
      <OrderCard
        order={item}
        highlighted={item.id === highlightedId}
        driverLocation={location}
        onPress={() =>
          navigation.navigate("OrderDetail", { order: item, token })
        }
      />
    );
  }

  function onMarkerPress(id) {
    const index = orders.findIndex((o) => o.id === id);
    if (index >= 0 && listRef.current) {
      listRef.current.scrollToIndex({ index, animated: true });
    }
    setHighlightedId(id);
    if (highlightTimer.current) clearTimeout(highlightTimer.current);
    highlightTimer.current = setTimeout(() => setHighlightedId(null), 3000);
    sheetRef.current?.expand();
  }

  useEffect(() => {
    if (!mapRef.current) return;
    const origin = pickupPoint
      ? {
          latitude: parseFloat(pickupPoint.lat),
          longitude: parseFloat(pickupPoint.lon),
        }
      : location;

    let coords = orders
      .filter((o) => o.pickupLat && o.pickupLon)
      .map((o) => ({ latitude: o.pickupLat, longitude: o.pickupLon }));

    if (origin && radius) {
      const r = parseFloat(radius);
      if (!isNaN(r) && r > 0) {
        const latDelta = r / 111;
        const lonDelta =
          r / (111 * Math.cos((origin.latitude * Math.PI) / 180));
        coords = coords.concat([
          {
            latitude: origin.latitude + latDelta,
            longitude: origin.longitude + lonDelta,
          },
          {
            latitude: origin.latitude + latDelta,
            longitude: origin.longitude - lonDelta,
          },
          {
            latitude: origin.latitude - latDelta,
            longitude: origin.longitude + lonDelta,
          },
          {
            latitude: origin.latitude - latDelta,
            longitude: origin.longitude - lonDelta,
          },
        ]);
      }
    }
    if (hasDropoff && radius) {
      const r = parseFloat(radius);
      if (!isNaN(r) && r > 0) {
        const latDelta = r / 111;
        const lonDelta =
          r / (111 * Math.cos((dropoffPointRad.latitude * Math.PI) / 180));
        coords = coords.concat([
          {
            latitude: dropoffPointRad.latitude + latDelta,
            longitude: dropoffPointRad.longitude + lonDelta,
          },
          {
            latitude: dropoffPointRad.latitude + latDelta,
            longitude: dropoffPointRad.longitude - lonDelta,
          },
          {
            latitude: dropoffPointRad.latitude - latDelta,
            longitude: dropoffPointRad.longitude + lonDelta,
          },
          {
            latitude: dropoffPointRad.latitude - latDelta,
            longitude: dropoffPointRad.longitude - lonDelta,
          },
        ]);
      }
    }

    if (coords.length) {
      if (hasCorridor) {
        const A = {
          lat: parseFloat(originPoint.latitude),
          lon: parseFloat(originPoint.longitude),
        };
        const B = {
          lat: parseFloat(dropoffPointRad.latitude),
          lon: parseFloat(dropoffPointRad.longitude),
        };
        const corners = rectCornersFromAB(A, B, 100).map((p) => ({
          latitude: p.lat,
          longitude: p.lon,
        }));
        coords = coords.concat(corners);
      }
      if (shouldShowCorridorPolygon && corridorCorners) coords = coords.concat(corridorCorners);
      mapRef.current.fitToCoordinates(coords, {
        edgePadding: { top: 80, right: 80, bottom: 80, left: 80 },
        animated: true,
      });
    }
  }, [orders, radius, pickupPoint, dropoffPoint, location, hasDropoff, hasCorridor, shouldShowCorridorPolygon]);

  const region = originPoint
    ? {
        latitude: originPoint.latitude,
        longitude: originPoint.longitude,
        latitudeDelta: 0.2,
        longitudeDelta: 0.2,
      }
    : {
        latitude: 50.45,
        longitude: 30.523,
        latitudeDelta: 0.2,
        longitudeDelta: 0.2,
      };

  return (
    <View style={{ flex: 1 }}>
      <AppMap
        ref={mapRef}
        style={{ flex: 1 }}
        initialRegion={region}
        showsUserLocation
        onLocationCentered={(coords) => {
          setLocation(coords);
          setPickupPoint(null);
          setDropoffPoint(null);
          setPickupCity("");
          setDropoffCity("");
          setRadius("30");
          setAppliedFilterLabel("");
          fetchOrders({
            lat: coords.latitude,
            lon: coords.longitude,
            radius: "30",
          });
        }}
      >
        {hasOrigin && hasRadius && (
          <Circle
            center={{
              latitude: originPoint.latitude,
              longitude: originPoint.longitude,
            }}
            radius={radiusKm * 1000}
            fillColor="rgba(22,163,74,0.15)"
            strokeColor="rgba(22,163,74,0.4)"
          />
        )}

        {hasDropoff && hasRadius && (
          <Circle
            center={{
              latitude: dropoffPointRad.latitude,
              longitude: dropoffPointRad.longitude,
            }}
            radius={radiusKm * 1000}
            fillColor="rgba(234,88,12,0.12)"
            strokeColor="rgba(234,88,12,0.4)"
          />
        )}
        {/* {originPoint && !(originPoint && dropoffPoint) && (
         
        )} */}
        {orders.map((o) => {
          if (!o.pickupLat || !o.pickupLon) return null;
          const coordinate = {
            latitude: Number(o.pickupLat),
            longitude: Number(o.pickupLon),
          };
          // Android pinColor keeps only the hue, so a grey pin would render blue
          // (like "Місцеве"). Expired orders get their own grey marker instead.
          if (isDateOutdated(o)) {
            return (
              <Marker
                key={o.id}
                coordinate={coordinate}
                anchor={{ x: 0.5, y: 0.5 }}
                tracksViewChanges={false}
                onPress={() => onMarkerPress(o.id)}
                accessibilityLabel="Замовлення з минулою датою"
              >
                <View style={styles.outdatedMarker}>
                  <Ionicons name="time-outline" size={14} color="#fff" />
                </View>
              </Marker>
            );
          }
          return (
            <Marker
              key={o.id}
              coordinate={coordinate}
              pinColor={o?.isIntraCity ? "#1D5FC4" /* як чип «Місцеве» */ : colors.orange /* як чип «Міжміське» */}
              onPress={() => onMarkerPress(o.id)}
            />
          );
        })}

        {shouldShowCorridorPolygon && (
          <Polygon
            coordinates={rectCornersFromAB(
              { lat: originPoint.latitude, lon: originPoint.longitude },
              {
                lat: parseFloat(dropoffPoint.lat),
                lon: parseFloat(dropoffPoint.lon),
              },
              CORRIDOR_HALF_WIDTH_KM
            ).map((p) => ({ latitude: p.lat, longitude: p.lon }))}
            strokeColor="rgba(0,0,0,0.8)"
            fillColor="rgba(95, 95, 95, 0.15)"
            strokeWidth={2}
          />
        )}
        {/* {corridorCorners && (
          <>
             4 РєСѓС‚Рё С„С–РѕР»РµС‚РѕРІРёРјРё РїС–РЅРєР°РјРё вЂ” СЏРєС‰Рѕ С—С… РІРёРґРЅРѕ, РіРµРѕРјРµС‚СЂС–СЏ РѕРє 
            {corridorCorners.slice(0, 4).map((c, i) => (
              <Marker key={`cr-${i}`} coordinate={c} pinColor="purple" />
            ))}

             СЃР°Рј РїРѕР»С–РіРѕРЅ 
            <Polygon
              coordinates={corridorCorners}
              strokeColor="rgba(0,0,0,0.9)"
              strokeWidth={2}
              fillColor="rgba(0,0,0,0.18)"
              zIndex={10}
            />
          </>
        )} */}
      </AppMap>
      <BottomSheet ref={sheetRef}>
        <View style={{ paddingHorizontal: 12, flex: 1 }}>
          {/* Secondary-weight button: shows the applied conditions so the driver
              can tell the list is filtered. */}
          <TouchableOpacity
            onPress={() => setFiltersVisible(true)}
            style={[styles.filterToggle, appliedFilterLabel && styles.filterToggleActive]}
            activeOpacity={0.8}
            accessibilityRole="button"
            accessibilityLabel={appliedFilterLabel ? `Фільтр: ${appliedFilterLabel}. Змінити` : "Налаштувати фільтр"}
          >
            <Ionicons name="options-outline" size={20} color={colors.green} />
            <AppText style={styles.filterToggleText} numberOfLines={1}>
              {appliedFilterLabel || "Фільтр"}
            </AppText>
            {appliedFilterLabel ? <Ionicons name="pencil" size={16} color={colors.green} /> : null}
          </TouchableOpacity>
          <LoadErrorNotice message={loadError} onRetry={refresh} retrying={refreshing || loading} />
          <Modal
            visible={filtersVisible}
            animationType="slide"
            transparent
            onRequestClose={() => {
              setSavedSearchesModalVisible(false);
              setFiltersVisible(false);
            }}
          >
            <Host>
              <View style={styles.modalRoot}>
                <View style={[styles.modalOverlay, { top: -insets.top }]}>
                  <TouchableOpacity
                  style={StyleSheet.absoluteFill}
                  activeOpacity={1}
                  onPress={() => {
                    setSavedSearchesModalVisible(false);
                    setFiltersVisible(false);
                  }}
                />
                <View style={[styles.modalPanel, styles.filterPanel]}>
                  <SafeAreaView style={styles.filterShrink}>
                    <View style={styles.filterShrink}>
                    <View style={styles.filterHeader}>
                      <AppText style={styles.filterTitle} accessibilityRole="header">
                        Фільтр
                      </AppText>
                      <View style={styles.filterHeaderRight}>
                        <TouchableOpacity
                          onPress={clearFilters}
                          disabled={!hasActiveFilters}
                          style={[styles.filterClearBtn, !hasActiveFilters && styles.filterClearBtnIdle]}
                          accessibilityRole="button"
                          accessibilityLabel="Очистити фільтр"
                          accessibilityState={{ disabled: !hasActiveFilters }}
                        >
                          <Ionicons name="refresh" size={16} color={hasActiveFilters ? colors.green : "#FFFFFF"} />
                          <AppText style={[styles.filterClearText, !hasActiveFilters && styles.filterClearTextIdle]}>
                            Очистити
                          </AppText>
                        </TouchableOpacity>
                        <TouchableOpacity
                          onPress={() => {
                            setSavedSearchesModalVisible(false);
                            setFiltersVisible(false);
                          }}
                          style={styles.filterCloseBtn}
                          accessibilityRole="button"
                          accessibilityLabel="Закрити фільтр"
                        >
                          <Ionicons name="close" size={24} color="#FFFFFF" />
                        </TouchableOpacity>
                      </View>
                    </View>
                    <ScrollView
                      style={styles.filtersScroll}
                      bounces={false}
                      contentContainerStyle={styles.filters}
                      showsVerticalScrollIndicator={false}
                      keyboardShouldPersistTaps="handled"
                    >
                <FilterSectionLabel icon="calendar" tone="blue" title="Дата завантаження" />
                <DateRangeInput
                  valueFrom={dateFrom}
                  valueTo={dateTo}
                  onChange={(from, to) => {
                    setDateFrom(from);
                    setDateTo(to);
                  }}
                  placeholder="З ... по ..."
                  style={styles.input}
                />
                <FilterSectionLabel icon="navigate" tone="green" title="Маршрут" style={styles.sectionGap} />
                <View style={styles.routeRow}>
                <View style={[styles.routeDot, { borderColor: colors.green }]} />
                <View style={styles.routeInput}>
                <AddressSearchInput
                  placeholder="Місце завантаження"
                  value={pickupCity}
                  onChangeText={(t) => {
                    setPickupCity(t);
                    if (!t) setPickupPoint(null);
                  }}
                  onSelect={setPickupPoint}
                  navigation={navigation}
                  onOpenMap={() => setFiltersVisible(false)}
                  onCloseMap={() => setFiltersVisible(true)}
                  lat={pickupPoint?.lat}
                  lon={pickupPoint?.lon}
                  currentLocation={location}
                  provider="google"
                  googleApiKey={GOOGLE_PLACES_API_KEY}
                />
                </View>
                </View>
                <View style={styles.routeRow}>
                <View style={[styles.routeDot, { borderColor: ROUTE_TO_COLOR }]} />
                <View style={styles.routeInput}>
                <AddressSearchInput
                  placeholder="Місце розвантаження"
                  value={dropoffCity}
                  onChangeText={(t) => {
                    setDropoffCity(t);
                    if (!t) setDropoffPoint(null);
                  }}
                  onSelect={setDropoffPoint}
                  navigation={navigation}
                  onOpenMap={() => setFiltersVisible(false)}
                  onCloseMap={() => setFiltersVisible(true)}
                  lat={dropoffPoint?.lat}
                  lon={dropoffPoint?.lon}
                  currentLocation={location}
                  // РіРѕР»РѕРІРЅРµ:
                  provider="google"
                  googleApiKey={GOOGLE_PLACES_API_KEY}
                />

                </View>
                </View>
                <FilterSectionLabel
                  icon="locate"
                  tone="orange"
                  title="Радіус пошуку"
                  hint="навколо обраних місць"
                  style={styles.sectionGap}
                />
                <View style={styles.radiusRow}>
                  <TouchableOpacity
                    style={styles.stepBtn}
                    onPress={() =>
                      setRadius((r) =>
                        Math.max(0, (parseFloat(r) || 0) - 10).toString()
                      )
                    }
                    accessibilityRole="button"
                    accessibilityLabel="Зменшити радіус на 10 км"
                  >
                    <Ionicons name="remove" size={24} color={colors.primary} />
                  </TouchableOpacity>
                  <View style={styles.radiusValueWrap}>
                    <TextInput
                      value={radius.toString()}
                      onChangeText={(t) => setRadius(t.replace(/[^0-9]/g, ""))}
                      keyboardType="number-pad"
                      maxLength={4}
                      style={styles.radiusValue}
                      accessibilityLabel="Радіус пошуку, км"
                    />
                    <AppText style={styles.radiusUnit}>км</AppText>
                  </View>
                  <TouchableOpacity
                    style={styles.stepBtn}
                    onPress={() =>
                      setRadius((r) => ((parseFloat(r) || 0) + 10).toString())
                    }
                    accessibilityRole="button"
                    accessibilityLabel="Збільшити радіус на 10 км"
                  >
                    <Ionicons name="add" size={24} color={colors.primary} />
                  </TouchableOpacity>
                </View>
                <View style={styles.radiusChips}>
                  {RADIUS_PRESETS.map((km) => {
                    const active = Number(radius) === km;
                    return (
                      <TouchableOpacity
                        key={km}
                        onPress={() => setRadius(String(km))}
                        style={[styles.radiusChip, active && styles.radiusChipActive]}
                        accessibilityRole="button"
                        accessibilityState={{ selected: active }}
                      >
                        <AppText style={[styles.radiusChipText, active && styles.radiusChipTextActive]}>
                          {km} км
                        </AppText>
                      </TouchableOpacity>
                    );
                  })}
                </View>

                <View style={[styles.savedSearchSection, styles.sectionGap]}>
                  <TouchableOpacity
                    style={styles.savedSearchHeader}
                    activeOpacity={0.8}
                    onPress={() => setSavedSearchesModalVisible(true)}
                    accessibilityRole="button"
                  >
                    <View style={styles.savedSearchIcon}>
                      <Ionicons name="heart" size={18} color={colors.primary} />
                    </View>
                    <View style={styles.savedSearchHeaderTextWrap}>
                      <AppText style={styles.savedSearchTitle}>Збережені пошуки</AppText>
                      <AppText style={styles.savedSearchSummary}>
                        {savedSearches.length > 0
                          ? `${savedSearches.length} · сповіщення про нові замовлення`
                          : "Сповіщення про нові замовлення за критеріями"}
                      </AppText>
                    </View>
                    <Ionicons name="chevron-forward" size={20} color={colors.gray500} />
                  </TouchableOpacity>
                  <View style={styles.savedSearchDivider} />
                  <TouchableOpacity
                    style={styles.saveSearchLink}
                    onPress={saveCurrentSearch}
                    disabled={savingSearch}
                    accessibilityRole="button"
                  >
                    <View style={[styles.savedSearchIcon, styles.saveSearchIcon]}>
                      <Ionicons name="add" size={20} color={colors.primary} />
                    </View>
                    <AppText style={styles.saveSearchLinkText}>
                      {savingSearch ? "Збереження..." : "Зберегти цей пошук"}
                    </AppText>
                  </TouchableOpacity>
                </View>
                    </ScrollView>
                    <View style={[styles.filterFooter, { paddingBottom: Platform.OS === "ios" ? Math.max(insets.bottom, 12) : 12 }]}>
                      <AppButton
                        title="Показати замовлення"
                        onPress={() => {
                          fetchOrders();
                          setAppliedFilterLabel(buildFilterLabel());
                          connectWs();
                          setSavedSearchesModalVisible(false);
                          setFiltersVisible(false);
                        }}
                        style={{ marginVertical: 0 }}
                      />
                    </View>
                    </View>
                  </SafeAreaView>
                </View>
                </View>
              </View>
            </Host>
          </Modal>
          <Modal
            visible={savedSearchesModalVisible}
            animationType="slide"
            transparent
            onRequestClose={() => setSavedSearchesModalVisible(false)}
          >
            <View style={styles.modalRoot}>
              <View style={[styles.modalOverlay, { top: -insets.top }]}>
                <TouchableOpacity
                  style={StyleSheet.absoluteFill}
                  activeOpacity={1}
                  onPress={() => setSavedSearchesModalVisible(false)}
                />
                <View style={styles.modalPanel}>
                  <SafeAreaView style={styles.modalContent}>
                    <View style={styles.savedSearchModalHeader}>
                      <AppText style={styles.savedSearchModalTitle}>
                        Збережені критерії пошуку
                      </AppText>
                      <TouchableOpacity
                        style={styles.savedSearchModalClose}
                        onPress={() => setSavedSearchesModalVisible(false)}
                      >
                        <Ionicons name="close" size={20} color={colors.text} />
                      </TouchableOpacity>
                    </View>
                    <ScrollView
                      contentContainerStyle={styles.savedSearchList}
                      showsVerticalScrollIndicator={false}
                    >
                      {savedSearchesLoading ? (
                        <AppText style={styles.savedSearchHint}>
                          Завантаження...
                        </AppText>
                      ) : savedSearches.length === 0 ? (
                        <AppText style={styles.savedSearchHint}>
                          Тут з'являться критерії пошуку для сповіщень про нові замовлення.
                        </AppText>
                      ) : (
                        savedSearches.map((item) => (
                          <View key={item.id} style={styles.savedSearchCard}>
                            <View style={styles.savedSearchTextWrap}>
                              <AppText style={styles.savedSearchCardTitle}>
                                {item.pickupCity} - {item.dropoffCity || "будь-яке місце"}
                              </AppText>
                              <AppText style={styles.savedSearchCardMeta}>
                                Радіус: {Math.round(Number(item.radius) || 0)} км
                              </AppText>
                            </View>
                            <View style={styles.savedSearchButtons}>
                              <TouchableOpacity
                                style={styles.savedSearchApplyBtn}
                                onPress={() => applySavedSearch(item)}
                              >
                                <AppText style={styles.savedSearchApplyText}>
                                  Застосувати
                                </AppText>
                              </TouchableOpacity>
                              <TouchableOpacity
                                style={styles.savedSearchDeleteBtn}
                                disabled={deletingSearchId === item.id}
                                onPress={() => removeSavedSearch(item.id)}
                              >
                                <AppText style={styles.savedSearchDeleteText}>
                                  {deletingSearchId === item.id ? "..." : "Видалити"}
                                </AppText>
                              </TouchableOpacity>
                            </View>
                          </View>
                        ))
                      )}
                    </ScrollView>
                  </SafeAreaView>
                </View>
              </View>
            </View>
          </Modal>
          <FlatList
            ref={listRef}
            data={orders}
            renderItem={renderItem}
            keyExtractor={(o) => o.id.toString()}
            onRefresh={refresh}
            refreshing={refreshing}
            ListEmptyComponent={
              loading ? (
                <View style={styles.empty}>
                  {Array.from({ length: 5 }).map((_, i) => (
                    <OrderCardSkeleton key={i} />
                  ))}
                </View>
              ) : loadError ? null : (
                <View style={styles.emptyState}>
                  <View style={styles.emptyIcon}>
                    <Ionicons name="search-outline" size={28} color={colors.green} />
                  </View>
                  <AppText style={styles.emptyTitle}>
                    {appliedFilterLabel ? "Поки немає замовлень за вашим фільтром" : "Поки немає замовлень поруч"}
                  </AppText>
                  <AppText style={styles.emptyText}>
                    {pickupCity || pickupPoint
                      ? "Збережіть пошук — ми надішлемо сповіщення, щойно з'явиться відповідне замовлення."
                      : "Вкажіть місто й напрямок у фільтрі. Пошук можна зберегти, щоб отримувати сповіщення про нові замовлення."}
                  </AppText>
                  {pickupCity || pickupPoint ? (
                    <>
                      <AppButton
                        title={savingSearch ? "Збереження..." : "Зберегти пошук"}
                        onPress={saveCurrentSearch}
                        disabled={savingSearch}
                        size="small"
                        style={styles.emptyButton}
                      />
                      <AppButton
                        title="Змінити фільтр"
                        variant="text"
                        size="small"
                        onPress={() => setFiltersVisible(true)}
                        style={styles.emptyButton}
                      />
                    </>
                  ) : (
                    <AppButton
                      title="Налаштувати фільтр"
                      size="small"
                      onPress={() => setFiltersVisible(true)}
                      style={styles.emptyButton}
                    />
                  )}
                </View>
              )
            }
            contentContainerStyle={styles.listContent}
          />
        </View>
      </BottomSheet>
    </View>
  );
}

function formatDateFull(d) {
  if (!d) return "";
  const pad = (n) => (n < 10 ? `0${n}` : n);
  return `${pad(d.getDate())}.${pad(d.getMonth() + 1)}.${d.getFullYear()}`;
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

const ROUTE_TO_COLOR = "#E2671A";
const RADIUS_PRESETS = [10, 30, 50, 100];
const SECTION_TONES = {
  blue: { bg: "#E1ECFB", fg: "#1D5FC4" },
  green: { bg: "#DCFCE7", fg: "#15803D" },
  orange: { bg: "#FDE9DA", fg: "#C2410C" },
};

function FilterSectionLabel({ icon, tone, title, hint, style }) {
  const t = SECTION_TONES[tone] || SECTION_TONES.green;
  return (
    <View style={[styles.sectionLabelRow, style]}>
      <View style={[styles.sectionIcon, { backgroundColor: t.bg }]}>
        <Ionicons name={icon} size={16} color={t.fg} />
      </View>
      <AppText style={styles.sectionLabel} accessibilityRole="header">{title}</AppText>
      {!!hint && <AppText style={styles.radiusHint}>{hint}</AppText>}
    </View>
  );
}

const styles = StyleSheet.create({
  filterPanel: { height: undefined, maxHeight: "94%" },
  filterShrink: { flexShrink: 1 },
  filtersScroll: { flexGrow: 0, flexShrink: 1, backgroundColor: "#F1F6F2" },
  filters: {
    paddingHorizontal: 16,
    paddingTop: 12,
    paddingBottom: 16,
  },
  filterHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingLeft: 16,
    paddingRight: 6,
    paddingTop: 8,
    paddingBottom: 8,
    backgroundColor: colors.green,
  },
  filterTitle: { fontSize: 20, fontWeight: "800", color: "#FFFFFF" },
  filterHeaderRight: { flexDirection: "row", alignItems: "center" },
  filterClearBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    height: 34,
    paddingHorizontal: 14,
    borderRadius: 17,
    backgroundColor: "#FFFFFF",
    marginRight: 4,
  },
  filterClearBtnIdle: {
    backgroundColor: "transparent",
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.5)",
    opacity: 0.75,
  },
  filterClearText: { fontSize: 14, fontWeight: "700", color: colors.green },
  filterClearTextIdle: { color: "#FFFFFF" },
  filterCloseBtn: {
    width: 44,
    height: 44,
    alignItems: "center",
    justifyContent: "center",
  },
  sectionLabelRow: { flexDirection: "row", alignItems: "center", marginBottom: 6 },
  sectionIcon: {
    width: 28,
    height: 28,
    borderRadius: 8,
    alignItems: "center",
    justifyContent: "center",
    marginRight: 8,
  },
  sectionLabel: {
    fontSize: 15,
    fontWeight: "700",
    color: colors.text,
  },
  routeRow: { flexDirection: "row", alignItems: "center" },
  routeDot: {
    width: 14,
    height: 14,
    borderRadius: 7,
    borderWidth: 3,
    backgroundColor: "#FFFFFF",
    marginRight: 8,
  },
  routeInput: { flex: 1 },
  radiusChips: { flexDirection: "row", gap: 8, marginTop: 8 },
  radiusChip: {
    flex: 1,
    height: 34,
    borderRadius: 17,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
    alignItems: "center",
    justifyContent: "center",
  },
  radiusChipActive: { backgroundColor: colors.green, borderColor: colors.green },
  radiusChipText: { fontSize: 14, fontWeight: "600", color: colors.text },
  radiusChipTextActive: { color: "#FFFFFF" },
  sectionGap: { marginTop: 12 },
  radiusHint: { fontSize: 13, color: colors.textSecondary, marginLeft: 6 },
  stepBtn: {
    width: 52,
    height: 44,
    borderRadius: 12,
    borderWidth: 1.5,
    borderColor: colors.primary,
    backgroundColor: colors.primary100,
    alignItems: "center",
    justifyContent: "center",
  },
  radiusValueWrap: {
    flex: 1,
    height: 44,
    marginHorizontal: 8,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
  },
  radiusValue: {
    minWidth: 36,
    fontSize: 18,
    fontWeight: "700",
    color: colors.text,
    textAlign: "right",
    paddingVertical: 0,
  },
  radiusUnit: { fontSize: 16, color: colors.textSecondary, marginLeft: 4 },
  savedSearchDivider: { height: 1, backgroundColor: "#BFE5CB", marginVertical: 8 },
  saveSearchLink: { flexDirection: "row", alignItems: "center", minHeight: 40 },
  saveSearchLinkText: { fontSize: 15, fontWeight: "600", color: colors.primary },
  filterFooter: {
    paddingHorizontal: 16,
    paddingTop: 10,
    borderTopWidth: 1,
    borderTopColor: colors.border,
    backgroundColor: colors.surface,
  },
  input: {
    marginVertical: 2,
    width: "100%",
  },
  outdatedMarker: {
    width: 26,
    height: 26,
    borderRadius: 13,
    backgroundColor: OUTDATED_MARKER_GREY,
    borderWidth: 2,
    borderColor: "#fff",
    alignItems: "center",
    justifyContent: "center",
  },
  filterToggle: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    minHeight: 48,
    marginVertical: 8,
    paddingHorizontal: 14,
    borderRadius: 12,
    borderWidth: 1.5,
    borderColor: colors.green,
    backgroundColor: "#fff",
  },
  filterToggleActive: { backgroundColor: colors.primary100 },
  filterToggleText: { flex: 1, fontSize: 15, fontWeight: "600", color: colors.green },
  emptyState: { alignItems: "center", paddingHorizontal: 16, paddingVertical: 24 },
  emptyIcon: {
    width: 56,
    height: 56,
    borderRadius: 28,
    backgroundColor: colors.primary100,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 12,
  },
  emptyTitle: { fontSize: 17, fontWeight: "700", color: colors.text, textAlign: "center" },
  emptyText: { fontSize: 14, lineHeight: 20, color: colors.textSecondary, textAlign: "center", marginTop: 6, marginBottom: 12 },
  emptyButton: { alignSelf: "stretch" },
  radiusRow: {
    flexDirection: "row",
    alignItems: "center",
  },
  savedSearchSection: {
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: "#BFE5CB",
    backgroundColor: "#EAF7EE",
    shadowColor: "#000",
    shadowOpacity: 0.05,
    shadowRadius: 6,
    shadowOffset: { width: 0, height: 2 },
    elevation: 1,
  },
  savedSearchIcon: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: "#FFFFFF",
    alignItems: "center",
    justifyContent: "center",
    marginRight: 12,
  },
  saveSearchIcon: { backgroundColor: "#FFFFFF", borderWidth: 1.5, borderColor: colors.primary, borderStyle: "dashed" },
  savedSearchHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  savedSearchHeaderTextWrap: {
    flex: 1,
    paddingRight: 12,
  },
  savedSearchTitle: {
    fontSize: 15,
    fontWeight: "700",
    color: colors.text,
  },
  savedSearchSummary: {
    marginTop: 2,
    fontSize: 13,
    color: colors.textSecondary,
  },
  savedSearchArrow: {
    fontSize: 16,
    color: colors.textSecondary,
    fontWeight: "600",
  },
  savedSearchModalHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 12,
    paddingTop: 8,
  },
  savedSearchModalTitle: {
    fontSize: 18,
    fontWeight: "600",
    color: colors.text,
  },
  savedSearchModalClose: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: "center",
    justifyContent: "center",
  },
  savedSearchHint: {
    marginTop: 8,
    color: colors.textSecondary,
  },
  savedSearchList: {
    padding: 12,
    paddingBottom: 20,
  },
  savedSearchCard: {
    marginTop: 8,
    padding: 10,
    borderRadius: 14,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
  },
  savedSearchTextWrap: {
    marginBottom: 8,
  },
  savedSearchCardTitle: {
    fontWeight: "600",
    color: colors.text,
  },
  savedSearchCardMeta: {
    marginTop: 2,
    color: colors.textSecondary,
  },
  savedSearchButtons: {
    flexDirection: "row",
  },
  savedSearchApplyBtn: {
    flex: 1,
    marginRight: 6,
    paddingVertical: 10,
    borderRadius: 12,
    backgroundColor: colors.primary100,
    alignItems: "center",
  },
  savedSearchApplyText: {
    color: colors.primary,
    fontWeight: "600",
  },
  savedSearchDeleteBtn: {
    flex: 1,
    marginLeft: 6,
    paddingVertical: 10,
    borderRadius: 12,
    backgroundColor: "#FEE2E2",
    alignItems: "center",
  },
  savedSearchDeleteText: {
    color: colors.red,
    fontWeight: "600",
  },
  modalRoot: {
    flex: 1,
    width: Dimensions.get("window").width,
    height: Dimensions.get("window").height,
    backgroundColor: "transparent",
    overflow: "visible",
  },
  modalOverlay: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: "rgba(0,0,0,0.5)",
    justifyContent: "flex-end",
  },
  modalPanel: {
    backgroundColor: "#fff",
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    height: "90%",
    overflow: "hidden",
  },
  modalContent: {
    flex: 1,
  },
  modalBody: {
    flex: 1,
  },
  empty: { paddingVertical: 8 },
  listContent: { paddingBottom: 260 },
});

function haversine(lat1, lon1, lat2, lon2) {
  const toRad = (v) => (v * Math.PI) / 180;
  const R = 6371; // km
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) *
      Math.cos(toRad(lat2)) *
      Math.sin(dLon / 2) *
      Math.sin(dLon / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return R * c;
}
function toXY(lat, lon, lat0) {
  // РїРѕРІРµСЂС‚Р°С” РєРѕРѕСЂРґРёРЅР°С‚Рё РІ РєС–Р»РѕРјРµС‚СЂР°С… Сѓ Р»РѕРєР°Р»СЊРЅС–Р№ РїР»РѕС‰РёРЅС–
  const kLat = 111.0;
  const kLon = 111.0 * Math.cos((lat0 * Math.PI) / 180);
  return { x: lon * kLon, y: lat * kLat };
}

function toLatLon(x, y, lat0) {
  const kLat = 111.0;
  const kLon = 111.0 * Math.cos((lat0 * Math.PI) / 180);
  return { lat: y / kLat, lon: x / kLon };
}

// РљСѓС‚Рё РїСЂСЏРјРѕРєСѓС‚РЅРёРєР° Р· РІС–РґСЃС‚СѓРїРѕРј dKm РІС–Рґ РїСЂСЏРјРѕС— Aв†’B
function rectCornersFromAB(A, B, dKm = 50) {
  const lat0 = (A.lat + B.lat) / 2;
  const a = toXY(A.lat, A.lon, lat0);
  const b = toXY(B.lat, B.lon, lat0);
  const vx = b.x - a.x,
    vy = b.y - a.y;
  const L = Math.hypot(vx, vy) || 1;
  const nx = -vy / L,
    ny = vx / L; // РѕРґРёРЅРёС‡РЅРёР№ РїРµСЂРїРµРЅРґРёРєСѓР»СЏСЂ
  const c1 = { x: a.x + nx * dKm, y: a.y + ny * dKm };
  const c2 = { x: a.x - nx * dKm, y: a.y - ny * dKm };
  const c3 = { x: b.x - nx * dKm, y: b.y - ny * dKm };
  const c4 = { x: b.x + nx * dKm, y: b.y + ny * dKm };
  // РЅР°Р·Р°Рґ Сѓ lat/lon
  const p1 = toLatLon(c1.x, c1.y, lat0);
  const p2 = toLatLon(c2.x, c2.y, lat0);
  const p3 = toLatLon(c3.x, c3.y, lat0);
  const p4 = toLatLon(c4.x, c4.y, lat0);
  return [p1, p2, p3, p4, p1]; // Р·Р°РјРєРЅРµРЅР° Р»С–РЅС–СЏ РґР»СЏ Polygon
}

// РџРµСЂРµРІС–СЂРєР°: С‡Рё Р»РµР¶РёС‚СЊ С‚РѕС‡РєР° P СѓСЃРµСЂРµРґРёРЅС– РїСЂСЏРјРѕРєСѓС‚РЅРёРєР° РІР·РґРѕРІР¶ Aв†’B Р· РЅР°РїС–РІС€РёСЂРёРЅРѕСЋ dKm
function isInsideCorridor(P, A, B, dKm = 50) {
  const lat0 = (A.lat + B.lat) / 2;
  const a = toXY(A.lat, A.lon, lat0);
  const b = toXY(B.lat, B.lon, lat0);
  const p = toXY(P.lat, P.lon, lat0);
  const vx = b.x - a.x,
    vy = b.y - a.y;
  const L = Math.hypot(vx, vy) || 1;
  const ux = vx / L,
    uy = vy / L; // РІР·РґРѕРІР¶
  const nx = -uy,
    ny = ux; // РїРѕРїРµСЂРµРє
  // РєРѕРѕСЂРґРёРЅР°С‚Рё С‚РѕС‡РєРё Сѓ Р±Р°Р·РёСЃС– (u,n)
  const t = (p.x - a.x) * ux + (p.y - a.y) * uy; // РІР·РґРѕРІР¶ 0..L
  const s = (p.x - a.x) * nx + (p.y - a.y) * ny; // РїРѕРїРµСЂРµРє -d..d
  return t >= 0 && t <= L && Math.abs(s) <= dKm;
}





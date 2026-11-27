import React, { useCallback, useEffect, useLayoutEffect, useState } from "react";
import { View, Image, StyleSheet, ScrollView, Alert } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useFocusEffect } from "@react-navigation/native";
import AppButton from "../components/AppButton";
import { useAuth } from "../AuthContext";
import RoleSwitch from "../components/RoleSwitch";
import AppText from "../components/AppText";
import { apiFetch, HOST_URL } from "../api";
import ListItem from "../components/ListItem";
import { colors } from "../components/Colors";
import ProfileCardSkeleton from "../components/ProfileCardSkeleton";
import HeaderActions from "../components/HeaderActions";
import appConfig from "../../app.json";
import LoadErrorNotice from "../components/LoadErrorNotice";
import { loadErrorMessage } from "../loadError";

const appVersion = appConfig?.expo?.version;

function CargoBoxesIcon({ color = colors.primary500 }) {
  return (
    <View style={styles.cargoIconWrap}>
      <Ionicons name="cube" size={17} color={color} style={styles.cargoIconBackLeft} />
      <Ionicons name="cube" size={17} color={color} style={styles.cargoIconBackRight} />
      <Ionicons name="cube" size={21} color={color} style={styles.cargoIconFront} />
    </View>
  );
}

export default function SettingsScreen({ navigation }) {
  const { logout, role, selectRole, token } = useAuth();
  const [user, setUser] = useState(null);
  const [loadingProfile, setLoadingProfile] = useState(true);
  const [profileError, setProfileError] = useState("");
  const [reloadKey, setReloadKey] = useState(0);

  useLayoutEffect(() => {
    navigation.setOptions({
      headerRight: () => <HeaderActions />,
    });
  }, [navigation]);

  useEffect(() => {
    async function load() {
      if (!token) return;
      try {
        setLoadingProfile(true);
        const [me, driverProfile] = await Promise.all([
          apiFetch("/auth/me", { headers: { Authorization: `Bearer ${token}` } }),
          apiFetch("/driver-profile/me", { headers: { Authorization: `Bearer ${token}` } }).catch(() => null),
        ]);
        if (driverProfile?.selfiePhoto && !me?.selfiePhoto) {
          me.selfiePhoto = driverProfile.selfiePhoto;
        }
        setUser(me);
        setProfileError("");
      } catch (err) {
        setProfileError(loadErrorMessage(err, "Не вдалося завантажити профіль. Спробуйте ще раз."));
      } finally {
        setLoadingProfile(false);
      }
    }
    load();
  }, [token, reloadKey]);

  useFocusEffect(
    useCallback(() => {
      let isActive = true;

      async function loadOnFocus() {
        if (!token) return;
        try {
          setLoadingProfile(true);
          const [me, driverProfile] = await Promise.all([
            apiFetch("/auth/me", { headers: { Authorization: `Bearer ${token}` } }),
            apiFetch("/driver-profile/me", { headers: { Authorization: `Bearer ${token}` } }).catch(() => null),
          ]);
          if (!isActive) return;
          if (driverProfile?.selfiePhoto && !me?.selfiePhoto) {
            me.selfiePhoto = driverProfile.selfiePhoto;
          }
          setUser(me);
          setProfileError("");
        } catch (err) {
          if (isActive) setProfileError(loadErrorMessage(err, "Не вдалося завантажити профіль. Спробуйте ще раз."));
        } finally {
          if (isActive) setLoadingProfile(false);
        }
      }

      loadOnFocus();
      return () => {
        isActive = false;
      };
    }, [token])
  );

  async function handleChange(r) {
    if (r !== role) {
      setLoadingProfile(true);
      try {
        await selectRole(r, false);
        const [me, driverProfile] = await Promise.all([
          apiFetch("/auth/me", { headers: { Authorization: `Bearer ${token}` } }),
          apiFetch("/driver-profile/me", { headers: { Authorization: `Bearer ${token}` } }).catch(() => null),
        ]);
        if (driverProfile?.selfiePhoto && !me?.selfiePhoto) {
          me.selfiePhoto = driverProfile.selfiePhoto;
        }
        setUser(me);
        setProfileError("");
      } catch (error) {
        Alert.alert('Не вдалося змінити роль', error.message || 'Спробуйте ще раз');
      } finally {
        setLoadingProfile(false);
      }
    }
  }

  const initials = user?.name
    ?.split(" ")
    .map((n) => n[0])
    .slice(0, 2)
    .join("");

  // Показуємо лише ім'я: пріоритет user.firstName → другий елемент з "Прізвище Ім'я По-батькові" → перше слово
  const displayName = user?.firstName
    || (user?.name?.trim().split(/\s+/)[1]) // український формат: прізвище ім'я по-батькові
    || user?.name?.split(/\s+/)[0]
    || user?.name;
  const groupName = user?.group?.name || user?.groupName || "";
  const roleRatingValue =
    role === "CUSTOMER"
      ? user?.customerRating
      : user?.driverRating;
  const parsedRoleRating = Number(roleRatingValue);
  const roleRating =
    Number.isFinite(parsedRoleRating) && parsedRoleRating > 0
      ? parsedRoleRating
      : 5;
  const roleCompletedOrdersValue =
    role === "CUSTOMER"
      ? user?.customerCompletedOrders
      : user?.driverCompletedOrders;
  const parsedRoleCompletedOrders = Number(roleCompletedOrdersValue);
  const roleCompletedOrders =
    Number.isFinite(parsedRoleCompletedOrders) && parsedRoleCompletedOrders >= 0
      ? Math.floor(parsedRoleCompletedOrders)
      : 0;

  const avatarPhotoUri = user?.selfiePhoto
    ? (user.selfiePhoto.startsWith("http") ? user.selfiePhoto : `${HOST_URL}${user.selfiePhoto}`)
    : null;

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.content}>
      {/* Profile could not be loaded (e.g. no connection): say so, and keep
          "Вийти" reachable — logging out does not need the server. */}
      {!loadingProfile && !user && profileError ? (
        <View style={styles.profileCard}>
          <LoadErrorNotice
            variant="card"
            title="Не вдалося завантажити профіль"
            message={profileError}
            onRetry={() => setReloadKey((n) => n + 1)}
          />
          <AppButton
            title="Вийти"
            onPress={logout}
            color={colors.surface}
            textStyle={styles.offlineLogoutText}
            style={[styles.logoutButton, styles.offlineLogoutButton]}
          />
        </View>
      ) : null}
      {user && profileError ? (
        <LoadErrorNotice message={profileError} onRetry={() => setReloadKey((n) => n + 1)} />
      ) : null}
      {loadingProfile ? (
        <ProfileCardSkeleton />
      ) : (
        user && (
          <View style={styles.profileCard}>
            <View style={styles.avatar}>
              {avatarPhotoUri ? (
                <Image
                  source={{ uri: avatarPhotoUri }}
                  style={styles.avatarImage}
                  resizeMode="cover"
                />
              ) : (
                <AppText style={styles.avatarText}>{initials}</AppText>
              )}
            </View>
            <View style={styles.nameRow}>
              <AppText style={styles.name}>{displayName}</AppText>
              <View style={styles.ratingRow}>
                <Ionicons name="star" size={16} color="#F59E0B" />
                <AppText style={styles.ratingText}>{roleRating.toFixed(1)}</AppText>
              </View>
              <View style={styles.completedRow}>
                <Ionicons name="checkmark-circle" size={16} color={colors.green} />
                <AppText style={styles.completedText}>{roleCompletedOrders}</AppText>
              </View>
            </View>
            <View style={styles.profileMeta}>
              {groupName ? (
                <AppText style={styles.groupName}>{groupName}</AppText>
              ) : null}
              <AppText style={styles.phone}>{user.phone}</AppText>
              {/* {user.email && (
                <AppText style={styles.email}>{user.email}</AppText>
              )} */}
            </View>
            {role === "DRIVER" && (
              <ListItem
                title="Редагувати профіль водія"
                onPress={() => navigation.navigate("ProfileScreen", { user })}
                icon="pencil"
              />
            )}
            {(role === "CUSTOMER" || !role) && (
              <ListItem
                title={role === "CUSTOMER" ? "Редагувати профіль" : "Профіль замовника"}
                onPress={() => navigation.navigate("CustomerProfileScreen", { user })}
                icon="pencil"
              />
            )}
            {!role && (
              <ListItem
                title="Профіль водія"
                onPress={() => navigation.navigate("ProfileScreen", { user })}
                icon="car"
              />
            )}
           
              {/* <ListItem
                title="Аналітика"
                onPress={() => navigation.navigate("Analytics")}
                icon="stats-chart"
              /> */}
            
            <View style={styles.roleCard}>
              <View style={styles.badge}>
                <Ionicons name="person" size={20} color="#fff" />
              </View>
              <View style={{ flex: 1 }}>
                <AppText style={styles.roleTitle}>
                  {role === "CUSTOMER" ? "Замовник" : "Водій"}
                </AppText>
                <AppText style={styles.roleSub}>
                  {role === "CUSTOMER"
                    ? "Створюйте та керуйте своїми замовленнями."
                    : "Приймайте та виконуйте замовлення."}
                </AppText>
              </View>
              <View style={styles.badgeRight}>
                {role === "CUSTOMER" ? (
                  <CargoBoxesIcon />
                ) : (
                  <Ionicons name="bus" size={20} color={colors.primary500} />
                )}
              </View>
            </View>

            <RoleSwitch
              value={role}
              onChange={handleChange}
              style={styles.profileSwitch}
            />

            <AppButton
              title="Вийти"
              onPress={logout}
              style={styles.logoutButton}
            />
          </View>
        )
      )}

      {/* <View style={styles.list}>
        <ListItem title="Профіль користувача" onPress={() => {}} icon="person" />
        <ListItem title="Мова" onPress={() => {}} icon="globe" />
        <ListItem title="Роль" icon="swap-horizontal">
          <RoleSwitch value={role} onChange={handleChange} />
        </ListItem>
      </View> */}
      <ListItem title="Видалити акаунт" icon="trash-outline"
        onPress={() => navigation.navigate('DeleteAccount')} />
      {appVersion ? (
        <AppText style={styles.versionText}>v{appVersion}</AppText>
      ) : null}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.gray100,
  },
  content: {
    padding: 24,
  },
  profileCard: {
    backgroundColor: colors.surface,
    borderRadius: 16,
    padding: 24,
    alignItems: "center",
    marginBottom: 24,
    shadowColor: "#000",
    shadowOpacity: 0.05,
    shadowRadius: 4,
    shadowOffset: { width: 0, height: 2 },
    elevation: 1,
  },
  avatar: {
    width: 96,
    height: 96,
    borderRadius: 48,
    backgroundColor: "#4B5563",
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 16,
    overflow: "hidden",
  },
  avatarImage: {
    width: "100%",
    height: "100%",
  },
  avatarText: {
    color: "#fff",
    fontSize: 32,
    fontWeight: "bold",
  },
  name: {
    fontSize: 18,
    fontWeight: "bold",
    color: colors.gray900,
  },
  nameRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    flexWrap: "wrap",
  },
  ratingRow: {
    flexDirection: "row",
    alignItems: "center",
    marginLeft: 8,
  },
  ratingText: {
    marginLeft: 3,
    color: colors.gray700,
    fontSize: 16,
    fontWeight: "700",
  },
  completedRow: {
    flexDirection: "row",
    alignItems: "center",
    marginLeft: 8,
  },
  completedText: {
    marginLeft: 3,
    color: colors.green,
    fontSize: 16,
    fontWeight: "700",
  },
  profileMeta: {
    alignItems: "center",
    marginBottom: 16,
  },
  groupName: {
    color: colors.gray500,
    marginTop: 4,
    textAlign: "center",
  },
  phone: {
    color: colors.gray500,
    marginTop: 4,
    textAlign: "center",
  },
  email: {
    color: colors.gray500,
    fontSize: 14,
    marginTop: 4,
  },
  roleCard: {
    backgroundColor: colors.primary100,
    borderRadius: 12,
    flexDirection: "row",
    alignItems: "center",
    padding: 16,
    width: "100%",
    marginBottom: 16,
  },
  badge: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: colors.primary500,
    alignItems: "center",
    justifyContent: "center",
    marginRight: 12,
  },
  badgeRight: {
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: "center",
    justifyContent: "center",
    marginLeft: 12,
  },
  cargoIconWrap: {
    width: 30,
    height: 26,
    alignItems: "center",
    justifyContent: "center",
  },
  cargoIconBackLeft: {
    position: "absolute",
    left: 2,
    top: 1,
    opacity: 0.72,
  },
  cargoIconBackRight: {
    position: "absolute",
    right: 2,
    top: 1,
    opacity: 0.72,
  },
  cargoIconFront: {
    position: "absolute",
    top: 8,
  },
  roleTitle: {
    fontSize: 16,
    fontWeight: "600",
    color: colors.gray900,
    marginBottom: 4,
  },
  roleSub: {
    fontSize: 14,
    color: colors.gray500,
  },
  offlineLogoutButton: {
    marginTop: 10,
    borderWidth: 1,
    borderColor: colors.gray300,
  },
  offlineLogoutText: {
    color: colors.gray700,
  },
  logoutButton: {
    width: "100%",
    borderRadius: 12,
    height: 48,
    justifyContent: "center",
  },
  profileSwitch: {
    width: "100%",
    marginBottom: 16,
  },
  list: {
    backgroundColor: colors.surface,
    borderRadius: 12,
    overflow: "hidden",
    paddingHorizontal: 24,
    paddingBottom: 16,
  },
  versionText: {
    color: colors.gray500,
    fontSize: 12,
    textAlign: "center",
  },
});

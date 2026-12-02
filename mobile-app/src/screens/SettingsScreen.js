import React, { useCallback, useEffect, useLayoutEffect, useState } from "react";
import { View, Image, StyleSheet, ScrollView } from "react-native";
import { Ionicons, MaterialCommunityIcons } from "@expo/vector-icons";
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
import { errorDialog } from "../errorDialog";
import { completedOrdersText, formatPhone, formatRating, getCompletedCount, getRealRating } from "../format";

const appVersion = appConfig?.expo?.version;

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
        errorDialog('Не вдалося змінити роль', error);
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
  const roleRating = getRealRating(
    role === "CUSTOMER" ? user?.customerRating : user?.driverRating,
    role === "CUSTOMER" ? user?.customerRatingCount : user?.driverRatingCount
  );
  const roleCompletedOrders = getCompletedCount(
    role === "CUSTOMER" ? user?.customerCompletedOrders : user?.driverCompletedOrders
  );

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
              {roleRating ? (
                <View
                  style={styles.ratingRow}
                  accessible
                  accessibilityLabel={`Рейтинг ${formatRating(roleRating)} з 5, ${completedOrdersText(roleCompletedOrders, role)}`}
                >
                  <Ionicons name="star" size={16} color="#F59E0B" />
                  <AppText style={styles.ratingText}>{formatRating(roleRating)}</AppText>
                  <AppText style={styles.completedText}>
                    {" "}· {completedOrdersText(roleCompletedOrders, role)}
                  </AppText>
                </View>
              ) : (
                <AppText style={styles.newUserText}>
                  {role === "CUSTOMER" ? "Новий замовник" : "Новий водій"} · ще немає оцінок
                </AppText>
              )}
            </View>
            <View style={styles.profileMeta}>
              {groupName ? (
                <AppText style={styles.groupName}>{groupName}</AppText>
              ) : null}
              <AppText style={styles.phone}>{formatPhone(user.phone)}</AppText>
              {/* {user.email && (
                <AppText style={styles.email}>{user.email}</AppText>
              )} */}
            </View>
            {role === "DRIVER" && (
              <ListItem
                title="Редагувати профіль водія"
                onPress={() => navigation.navigate("ProfileScreen", { user })}
                icon="pencil"
                divider={false}
              />
            )}
            {(role === "CUSTOMER" || !role) && (
              <ListItem
                title={role === "CUSTOMER" ? "Редагувати профіль" : "Профіль замовника"}
                onPress={() => navigation.navigate("CustomerProfileScreen", { user })}
                icon="pencil"
                divider={!role}
              />
            )}
            {!role && (
              <ListItem
                title="Профіль водія"
                onPress={() => navigation.navigate("ProfileScreen", { user })}
                icon="car"
                divider={false}
              />
            )}
          </View>
        )
      )}

      {!loadingProfile && user && (
        <View style={styles.roleCard}>
          <View style={styles.roleHeader}>
            <View style={styles.roleHeaderIcon}>
              <Ionicons name="swap-horizontal" size={18} color={colors.primary} />
            </View>
            <AppText style={styles.roleLabel} accessibilityRole="header">Режим застосунку</AppText>
          </View>
          <RoleSwitch
            value={role}
            onChange={handleChange}
            style={styles.profileSwitch}
          />
          <View style={styles.roleInfo}>
            {role === "CUSTOMER" ? (
              <Ionicons name="cube-outline" size={22} color={colors.primary} />
            ) : (
              <MaterialCommunityIcons name="truck-outline" size={24} color={colors.primary} />
            )}
            <View style={{ flex: 1 }}>
              <AppText style={styles.roleInfoTitle}>
                {role === "CUSTOMER" ? "Ви замовник" : "Ви водій"}
              </AppText>
              <AppText style={styles.roleSub}>
                {role === "CUSTOMER"
                  ? "Створюйте замовлення й обирайте водіїв."
                  : "Знаходьте замовлення на мапі й виконуйте їх."}
              </AppText>
            </View>
          </View>
        </View>
      )}

      {!loadingProfile && user && (
        <View style={styles.logoutCard}>
          <ListItem title="Вийти з акаунта" icon="log-out-outline" onPress={logout} divider={false} />
        </View>
      )}

      <View style={styles.dangerZone}>
        <ListItem title="Видалити акаунт" icon="trash-outline" danger divider={false}
          onPress={() => navigation.navigate('DeleteAccount')} />
        <AppText style={styles.dangerHint}>Профіль і дані буде видалено назавжди</AppText>
      </View>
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
    padding: 16,
    paddingBottom: 24,
  },
  profileCard: {
    backgroundColor: colors.surface,
    borderRadius: 16,
    paddingHorizontal: 16,
    paddingTop: 16,
    paddingBottom: 4,
    alignItems: "center",
    marginBottom: 12,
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
    marginBottom: 10,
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
  completedText: {
    color: colors.gray600,
    fontSize: 15,
    fontWeight: "500",
  },
  newUserText: {
    marginLeft: 8,
    color: colors.gray600,
    fontSize: 15,
  },
  profileMeta: {
    alignItems: "center",
    marginBottom: 4,
  },
  groupName: {
    color: colors.gray500,
    marginTop: 2,
  },
  phone: {
    color: colors.gray500,
    marginTop: 2,
  },
  email: {
    color: colors.gray500,
    fontSize: 14,
    marginTop: 4,
  },
  roleCard: {
    backgroundColor: colors.surface,
    borderRadius: 16,
    padding: 16,
    marginBottom: 4,
    shadowColor: "#000",
    shadowOpacity: 0.05,
    shadowRadius: 4,
    shadowOffset: { width: 0, height: 2 },
    elevation: 1,
  },
  roleHeader: { flexDirection: "row", alignItems: "center", marginBottom: 10 },
  roleHeaderIcon: {
    width: 32,
    height: 32,
    borderRadius: 10,
    backgroundColor: colors.primary100,
    alignItems: "center",
    justifyContent: "center",
    marginRight: 12,
  },
  roleLabel: {
    fontSize: 17,
    fontWeight: "800",
    color: colors.text,
  },
  roleInfo: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    marginTop: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: 12,
    backgroundColor: "#EAF7EE",
    borderWidth: 1,
    borderColor: "#BFE5CB",
  },
  roleInfoTitle: { fontSize: 15, fontWeight: "700", color: colors.text },
  roleSub: {
    fontSize: 14,
    color: colors.gray700,
    marginTop: 2,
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
  },
  list: {
    backgroundColor: colors.surface,
    borderRadius: 12,
    overflow: "hidden",
    paddingHorizontal: 24,
    paddingBottom: 16,
  },
  logoutCard: {
    backgroundColor: colors.surface,
    borderRadius: 16,
    paddingHorizontal: 16,
    marginTop: 8,
    shadowColor: "#000",
    shadowOpacity: 0.05,
    shadowRadius: 4,
    shadowOffset: { width: 0, height: 2 },
    elevation: 1,
  },
  dangerZone: {
    marginTop: 20,
    paddingHorizontal: 16,
    paddingBottom: 10,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: "#F5C6C2",
    backgroundColor: "#FFF7F6",
  },
  dangerHint: {
    fontSize: 12,
    color: colors.textSecondary,
    marginTop: -8,
    marginLeft: 40,
  },
  versionText: {
    color: colors.gray500,
    fontSize: 12,
    textAlign: "center",
    marginTop: 8,
  },
});

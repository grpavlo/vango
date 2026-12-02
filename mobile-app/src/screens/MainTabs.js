import React, { useEffect, useState } from 'react';
import { InteractionManager, StyleSheet, View } from 'react-native';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { useIsFocused } from '@react-navigation/native';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import AllOrdersScreen from './AllOrdersScreen';
import CreateOrderScreen from './CreateOrderScreen';
import SettingsScreen from './SettingsScreen';
import { colors } from '../components/Colors';
import MyOrdersScreen from './MyOrdersScreen';
import { useAuth } from '../AuthContext';
import { getHasUnreadOrderUpdates, subscribeOrderUpdates } from '../orderUpdates';
import DriverOnboardingModal from '../components/DriverOnboardingModal';
import { shouldShowDriverOnboarding } from '../driverOnboarding';

const Tab = createBottomTabNavigator();

export default function MainTabs({ navigation }) {
  const {
    role, token, loading, needsProfileSetup,
    driverOnboardingSeen, driverOnboardingPending, markDriverOnboardingSeen,
  } = useAuth();
  const [hasUnreadMyOrders, setHasUnreadMyOrders] = useState(false);
  // Висота меню = вміст (іконка-«таблетка» + підпис) + системна панель навігації.
  const insets = useSafeAreaInsets();
  const tabBarBottom = Math.max(insets.bottom, 8);
  const focused = useIsFocused();
  const showDriverOnboarding = shouldShowDriverOnboarding({
    token, loading, role, needsProfileSetup, driverOnboardingSeen,
    pending: driverOnboardingPending, focused,
  });

  // A Modal that is visible on the first render of a screen still in a native-stack
  // transition (RoleProfile/Role → Main) is silently not presented on iOS.
  const [driverOnboardingReady, setDriverOnboardingReady] = useState(false);
  useEffect(() => {
    if (!showDriverOnboarding) {
      setDriverOnboardingReady(false);
      return undefined;
    }
    let timer = null;
    const task = InteractionManager.runAfterInteractions(() => {
      timer = setTimeout(() => setDriverOnboardingReady(true), 300);
    });
    return () => {
      task.cancel();
      clearTimeout(timer);
    };
  }, [showDriverOnboarding]);

  useEffect(() => {
    if (typeof __DEV__ !== 'undefined' && __DEV__) {
      console.log('[driver-onboarding]', {
        role, hasToken: Boolean(token), loading, needsProfileSetup, driverOnboardingSeen,
        pending: driverOnboardingPending, focused, show: showDriverOnboarding,
      });
    }
  }, [role, token, loading, needsProfileSetup, driverOnboardingSeen, driverOnboardingPending, focused, showDriverOnboarding]);

  const closeDriverOnboarding = (openFilters) => {
    markDriverOnboardingSeen();
    navigation.navigate('Main', { screen: 'All', params: openFilters ? { openFilters: true } : undefined });
  };

  useEffect(() => {
    let mounted = true;

    async function refreshBadge() {
      if (!role || !token) {
        if (mounted) setHasUnreadMyOrders(false);
        return;
      }
      const hasUnread = await getHasUnreadOrderUpdates(role, token);
      if (mounted) setHasUnreadMyOrders(hasUnread);
    }

    refreshBadge();
    const unsubscribe = subscribeOrderUpdates(refreshBadge);

    return () => {
      mounted = false;
      unsubscribe();
    };
  }, [role, token]);

  const myOrdersOptions = {
    title: 'Мої замовлення',
    tabBarLabel: 'Замовлення',
    tabBarBadge: hasUnreadMyOrders ? ' ' : undefined,
    tabBarBadgeStyle: {
      backgroundColor: '#DC2626',
      color: 'transparent',
      minWidth: 10,
      height: 10,
      borderRadius: 5,
    },
  };

  return (
    <>
    <Tab.Navigator
      key={role}
      screenOptions={({ route }) => ({
        tabBarIcon: ({ color, focused }) => {
          let name = 'list';
          if (route.name === 'Create') name = 'add-circle';
          if (route.name === 'All') name = 'map';
          if (route.name === 'MyOrders') name = 'briefcase';
          if (route.name === 'Settings') name = 'settings';
          // Активний пункт: заповнена іконка на світло-зеленій «таблетці».
          return (
            <View style={[tabStyles.iconPill, focused && tabStyles.iconPillActive]}>
              <Ionicons name={focused ? name : `${name}-outline`} size={22} color={color} />
            </View>
          );
        },
        tabBarActiveTintColor: colors.primary,
        tabBarInactiveTintColor: colors.gray600,
        tabBarLabelStyle: { fontSize: 12, fontWeight: '600', marginTop: 2 },
        tabBarIconStyle: { width: 56 },
        tabBarStyle: {
          backgroundColor: colors.surface,
          borderTopColor: colors.border,
          height: 58 + tabBarBottom,
          paddingTop: 6,
          paddingBottom: tabBarBottom,
        },
        headerStyle: { backgroundColor: colors.background },
        headerTitleStyle: { color: colors.text },
        headerTitleAlign: 'center',
      })}
    >
      {role === 'CUSTOMER' ? (
        <>
          <Tab.Screen name="MyOrders" component={MyOrdersScreen} options={myOrdersOptions} />
          <Tab.Screen name="Create" component={CreateOrderScreen} options={{ title: 'Створити' }} />
        </>
      ) : (
        <>
          <Tab.Screen
            name="All"
            component={AllOrdersScreen}
            options={{ headerShown: false, title: 'Мапа', tabBarLabel: 'Мапа' }}
          />
          <Tab.Screen name="MyOrders" component={MyOrdersScreen} options={myOrdersOptions} />
        </>
      )}
      <Tab.Screen name="Settings" component={SettingsScreen} options={{ title: 'Налаштування' }} />
    </Tab.Navigator>
    <DriverOnboardingModal
      visible={showDriverOnboarding && driverOnboardingReady}
      onConfigureFilter={() => closeDriverOnboarding(true)}
      onLater={() => closeDriverOnboarding(false)}
    />
    </>
  );
}


const tabStyles = StyleSheet.create({
  iconPill: {
    width: 56,
    height: 30,
    borderRadius: 15,
    alignItems: 'center',
    justifyContent: 'center',
  },
  iconPillActive: { backgroundColor: colors.primary100 },
});

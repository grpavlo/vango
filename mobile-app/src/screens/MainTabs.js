import React, { useEffect, useState } from 'react';
import { InteractionManager } from 'react-native';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { useIsFocused } from '@react-navigation/native';
import { Ionicons } from '@expo/vector-icons';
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
        tabBarIcon: ({ color, size }) => {
          let name = 'list';
          if (route.name === 'Create') name = 'add-circle';
          if (route.name === 'All') name = 'map';
          if (route.name === 'MyOrders') name = 'briefcase';
          if (route.name === 'Settings') name = 'settings';
          return <Ionicons name={name} size={size} color={color} />;
        },
        tabBarActiveTintColor: colors.primary,
        tabBarInactiveTintColor: colors.textSecondary,
        tabBarStyle: { backgroundColor: colors.background },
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


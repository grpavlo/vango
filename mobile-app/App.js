import React, { useEffect, useRef, useCallback, useState } from 'react';
import * as Notifications from 'expo-notifications';
import { NavigationContainer } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { Host } from 'react-native-portalize';
import { ToastProvider } from './src/components/Toast';
import { ConfirmDialogHost, confirmDialog, infoDialog } from './src/components/ConfirmDialog';
import StartupAnimation from './src/components/StartupAnimation';
import { AuthProvider, useAuth } from './src/AuthContext';
import TestAccountNotice from './src/components/TestAccountNotice';
import PhoneAuthScreen from './src/screens/PhoneAuthScreen';
import DeleteAccountScreen from './src/screens/DeleteAccountScreen';
import { isDeletionLocked } from './src/accountDeletionFlow';
import { isAccountDeletionInProgress } from './src/api';
import { subscribeSessionReset } from './src/callbackRegistry';
import RoleScreen from './src/screens/RoleScreen';
import RoleProfileWrapper from './src/screens/RoleProfileWrapper';
import MainTabs from './src/screens/MainTabs';
import MapSelectScreen from './src/screens/MapSelectScreen';
import OrderDetailScreen from './src/screens/OrderDetailScreen';
import EditOrderScreen from './src/screens/EditOrderScreen';
import EditProfile from './src/screens/EditProfile';
import EditCustomerProfileScreen from './src/screens/EditCustomerProfileScreen';
import DriverProfileScreen from './src/screens/DriverProfileScreen';
import NotificationsScreen from './src/screens/NotificationsScreen';
import SupportHelpScreen from './src/screens/SupportHelpScreen';
import SupportChatScreen from './src/screens/SupportChatScreen';
import SupportRequestScreen from './src/screens/SupportRequestScreen';
import RateUserScreen from './src/screens/RateUserScreen';
import RatingDetailScreen from './src/screens/RatingDetailScreen';
import { navigationRef } from './src/navigationRef';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { addStoredNotification, canReceivePersonalNotifications } from './src/notificationCenter';
import { emitOrderChange } from './src/orderChangeEvents';

Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowAlert: canReceivePersonalNotifications(),
    shouldPlaySound: canReceivePersonalNotifications(),   // ← вмикаємо звук
    shouldSetBadge: false,
  }),
});

const Stack = createNativeStackNavigator();
const DEFAULT_NOTIFICATION_TITLE = 'Сповіщення';

function RootNavigator({ introComplete, onIntroComplete }) {
  const { token, role, needsProfileSetup, loading, accountDeletion } = useAuth();

  if (!introComplete || loading) {
    return (
      <StartupAnimation
        play={!introComplete}
        showSpinner={introComplete && loading}
        onFinish={onIntroComplete}
      />
    );
  }

  if (isDeletionLocked(accountDeletion)) {
    return <Stack.Navigator key="deletion" screenOptions={{headerShown: true, title: 'Видалення акаунта', gestureEnabled: false, headerBackVisible: false}}>
      <Stack.Screen name="DeleteAccount" component={DeleteAccountScreen} />
    </Stack.Navigator>;
  }
  return (
    <Stack.Navigator key={token ? 'authenticated' : 'signed-out'} initialRouteName={accountDeletion?.phase === 'blocked' ? 'DeleteAccount' : undefined} screenOptions={{ headerShown: false }}>
      {token == null ? (
        <>
          <Stack.Screen name="Login" component={PhoneAuthScreen} />
          <Stack.Screen
            name="LoginSupportChat"
            component={SupportChatScreen}
            options={{
              headerShown: true,
              presentation: 'modal',
              title: 'Допомога з входом',
              headerTitleAlign: 'center',
              headerStyle: { backgroundColor: '#f9fafb' },
              headerTitleStyle: {
                color: '#273033',
                fontSize: 20,
                fontWeight: '800',
              },
              headerTintColor: '#273033',
              headerShadowVisible: true,
            }}
          />
        </>
      ) : role == null ? (
        <Stack.Screen name="Role" component={RoleScreen} />
      ) : needsProfileSetup ? (
        <Stack.Screen name="RoleProfile" component={RoleProfileWrapper} />
      ) : (
        <>
          <Stack.Screen name="Main" component={MainTabs} />
          <Stack.Screen name="MapSelect" component={MapSelectScreen} />

          <Stack.Screen name="EditOrder" component={EditOrderScreen} />
          <Stack.Screen name="ProfileScreen" component={EditProfile} />
          <Stack.Screen name="CustomerProfileScreen" component={EditCustomerProfileScreen} />
          <Stack.Screen name="DriverProfile" component={DriverProfileScreen} />
          <Stack.Screen name="RateUser" component={RateUserScreen} />
          <Stack.Screen name="RatingDetail" component={RatingDetailScreen} />
          <Stack.Screen
            name="Notifications"
            component={NotificationsScreen}
            options={{
              headerShown: true,
              title: 'Сповіщення',
              headerTitleAlign: 'center',
              headerStyle: { backgroundColor: '#f9fafb' },
              headerTitleStyle: {
                color: '#273033',
                fontSize: 20,
                fontWeight: '800',
              },
              headerTintColor: '#273033',
              headerShadowVisible: true,
            }}
          />
          <Stack.Screen
            name="SupportHelp"
            component={SupportHelpScreen}
            options={{
              headerShown: true,
              presentation: 'modal',
              title: 'Підтримка',
              headerTitleAlign: 'center',
              headerStyle: { backgroundColor: '#f9fafb' },
              headerTitleStyle: {
                color: '#273033',
                fontSize: 20,
                fontWeight: '800',
              },
              headerTintColor: '#273033',
              headerShadowVisible: true,
            }}
          />
          <Stack.Screen
            name="SupportChat"
            component={SupportChatScreen}
            options={{
              headerShown: true,
              presentation: 'modal',
              title: 'Робот підтримки',
              headerTitleAlign: 'center',
              headerStyle: { backgroundColor: '#f9fafb' },
              headerTitleStyle: {
                color: '#273033',
                fontSize: 20,
                fontWeight: '800',
              },
              headerTintColor: '#273033',
              headerShadowVisible: true,
            }}
          />
          <Stack.Screen
            name="SupportRequest"
            component={SupportRequestScreen}
            options={{
              headerShown: true,
              presentation: 'modal',
              title: 'Написати в підтримку',
              headerTitleAlign: 'center',
              headerStyle: { backgroundColor: '#f9fafb' },
              headerTitleStyle: {
                color: '#273033',
                fontSize: 20,
                fontWeight: '800',
              },
              headerTintColor: '#273033',
              headerShadowVisible: true,
            }}
          />
        </>
      )}
      {token != null && <>
        <Stack.Screen name="DeleteAccount" component={DeleteAccountScreen} options={{headerShown: true, title: 'Видалення акаунта'}} />
        <Stack.Screen name="OrderDetail" component={OrderDetailScreen} />
      </>}
    </Stack.Navigator>
  );
}
export default function App() {
  const pendingNavigationActionRef = useRef(null);
  const handledNotificationIdsRef = useRef(new Set());
  const shownInAppNotificationIdsRef = useRef(new Set());
  const [introComplete, setIntroComplete] = useState(false);

  useEffect(() => subscribeSessionReset(() => {
    pendingNavigationActionRef.current = null;
    handledNotificationIdsRef.current.clear();
    shownInAppNotificationIdsRef.current.clear();
  }), []);
  const executeNavigationAction = useCallback((action) => {
    if (isAccountDeletionInProgress()) return;
    if (!action) {
      return;
    }
    switch (action.type) {
      case 'orderDetail':
        if (action.orderId) {
          navigationRef.navigate('OrderDetail', {
            orderId: action.orderId,
            notificationReminderStep: action.reminderStep,
            notificationOpenedAt: action.requestId,
          });
        }
        break;
      case 'driverOrders':
        navigationRef.navigate('Main', { screen: 'All' });
        break;
      case 'driverHistory':
        navigationRef.navigate('Main', {
          screen: 'MyOrders',
          params: {
            presetFilter: 'history',
            presetFilterRequestId: action.requestId,
          },
        });
        break;
      case 'rateOrder':
        navigationRef.navigate('RateUser', {
          orderId: action.orderId,
          toUserId: action.toUserId,
          targetName: action.targetName,
          targetRole: action.targetRole,
        });
        break;
      case 'ratingDetail':
        navigationRef.navigate('RatingDetail', {
          ratingId: action.ratingId,
          orderId: action.orderId,
          orderNumber: action.orderNumber,
          rating: action.rating,
          comment: action.comment,
          fromUserName: action.fromUserName,
          fromRoleLabel: action.fromRoleLabel,
        });
        break;
      case 'supportRequest':
        navigationRef.navigate('SupportRequest', {
          supportQuestionId: action.supportQuestionId,
          notificationOpenedAt: action.requestId,
        });
        break;
      default:
        break;
    }
  }, []);

  const queueNavigationAction = useCallback(
    (action) => {
      if (!action) {
        return;
      }
      if (navigationRef.isReady()) {
        executeNavigationAction(action);
      } else {
        pendingNavigationActionRef.current = action;
      }
    },
    [executeNavigationAction]
  );

  const buildNavigationAction = useCallback((data = {}) => {
    const target = data?.navigateTo;
    const orderId = data?.orderId;
    const reminderStep = data?.reminderStep;
    const requestId = Date.now();
    switch (target) {
      case 'driverOrders':
        return { type: 'driverOrders', orderId, requestId };
      case 'driverHistory':
        return { type: 'driverHistory', orderId, requestId };
      case 'orderDetail':
        if (orderId) {
          return { type: 'orderDetail', orderId, reminderStep, requestId };
        }
        return null;
      case 'rateOrder':
        if (orderId && data?.toUserId) {
          return {
            type: 'rateOrder',
            orderId,
            toUserId: data.toUserId,
            targetName: data.targetName,
            targetRole: data.targetRole,
            requestId,
          };
        }
        return null;
      case 'ratingDetail':
        return {
          type: 'ratingDetail',
          ratingId: data.ratingId,
          orderId,
          orderNumber: data.orderNumber,
          rating: data.rating,
          comment: data.comment,
          fromUserName: data.fromUserName,
          fromRoleLabel: data.fromRoleLabel,
          requestId,
        };
      case 'SupportRequest':
      case 'supportRequest':
        return {
          type: 'supportRequest',
          supportQuestionId: data.supportQuestionId,
          requestId,
        };
      default:
        if (orderId) {
          return { type: 'orderDetail', orderId, reminderStep, requestId };
        }
        return null;
    }
  }, []);

  const handleNotificationNavigation = useCallback(
    (data, notificationId) => {
      const action = buildNavigationAction(data);
      if (!action) {
        return;
      }
      const dedupeKey =
        notificationId ?? `${action.type}-${action.orderId ?? action.requestId}`;
      if (handledNotificationIdsRef.current.has(dedupeKey)) {
        return;
      }
      handledNotificationIdsRef.current.add(dedupeKey);
      queueNavigationAction(action);
    },
    [buildNavigationAction, queueNavigationAction]
  );

  const notifyOrderChangeFromPush = useCallback((data = {}) => {
    if (!data?.orderId) return;
    emitOrderChange({
      orderId: data.orderId,
      data,
      source: 'push',
      receivedAt: Date.now(),
    });
  }, []);

  const showInAppNotification = useCallback(
    (notification) => {
      const request = notification?.request;
      const content = request?.content;
      if (!request || !content) return;

      const data = content.data || {};
      const title = String(content.title || '').trim();
      const body = String(content.body || '').trim();
      const hasAction = Boolean(buildNavigationAction(data));
      const hasVisibleText = Boolean(title || body);
      if (!hasVisibleText) return;
      if (title === DEFAULT_NOTIFICATION_TITLE && !body) return;

      const dedupeKey =
        request.identifier || `${Date.now()}-${data?.orderId || 'notification'}`;
      if (shownInAppNotificationIdsRef.current.has(dedupeKey)) return;
      shownInAppNotificationIdsRef.current.add(dedupeKey);

      // Our own dialog instead of the system alert, with the same two choices.
      if (hasAction) {
        confirmDialog({
          title: title || 'Сповіщення',
          message: body || '',
          confirmLabel: 'Відкрити',
          cancelLabel: 'Закрити',
        }).then((open) => {
          if (open) handleNotificationNavigation(data, request.identifier);
        });
      } else {
        infoDialog({ title: title || 'Сповіщення', message: body || '', buttonLabel: 'Зрозуміло' });
      }
    },
    [buildNavigationAction, handleNotificationNavigation]
  );

  const handleNavigationReady = useCallback(() => {
    if (isAccountDeletionInProgress()) { pendingNavigationActionRef.current = null; return; }
    if (pendingNavigationActionRef.current) {
      executeNavigationAction(pendingNavigationActionRef.current);
      pendingNavigationActionRef.current = null;
    }
  }, [executeNavigationAction]);

  useEffect(() => {
    const storeNotification = async (notification, read = false) => {
      const request = notification?.request;
      const content = request?.content;
      if (!request || !content) return null;
      return addStoredNotification({
        id: request.identifier,
        content,
        read,
      }).catch(() => null);
    };

    const receivedSub = Notifications.addNotificationReceivedListener(async (notification) => {
      const stored = await storeNotification(notification, false);
      if (!stored) return;
      const data = notification?.request?.content?.data || {};
      notifyOrderChangeFromPush(data);
      showInAppNotification(notification);
    });

    const sub = Notifications.addNotificationResponseReceivedListener(async (response) => {
      const stored = await storeNotification(response?.notification, true);
      if (!stored) return;
      const notificationId = response?.notification?.request?.identifier;
      const data = response?.notification?.request?.content?.data;
      notifyOrderChangeFromPush(data || {});
      handleNotificationNavigation(data, notificationId);
    });
    (async () => {
      const lastResponse = await Notifications.getLastNotificationResponseAsync();
      if (lastResponse) {
        const stored = await storeNotification(lastResponse?.notification, true);
        if (!stored) return;
        const notificationId = lastResponse?.notification?.request?.identifier;
        const data = lastResponse?.notification?.request?.content?.data;
        notifyOrderChangeFromPush(data || {});
        handleNotificationNavigation(data, notificationId);
      }
    })();
    return () => {
      receivedSub.remove();
      sub.remove();
    };
  }, [handleNotificationNavigation, notifyOrderChangeFromPush, showInAppNotification]);

  return (
    <SafeAreaProvider>
      <Host>
        <ToastProvider>
          <AuthProvider>
            <NavigationContainer ref={navigationRef} onReady={handleNavigationReady}>
              <TestAccountNotice>
              <RootNavigator
                introComplete={introComplete}
                onIntroComplete={() => setIntroComplete(true)}
              />
              </TestAccountNotice>
            </NavigationContainer>
            <ConfirmDialogHost />
          </AuthProvider>
        </ToastProvider>
      </Host>
    </SafeAreaProvider>
  );
}

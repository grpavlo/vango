import React, { useEffect, useMemo, useState } from 'react';
import {
  SectionList,
  SafeAreaView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import AppButton from '../components/AppButton';
import { colors, statusTones } from '../components/Colors';
import { getNotificationView, groupNotificationsByDay } from '../notificationKind';
import {
  getUnreadNotificationCount,
  markAllNotificationsRead,
  markNotificationRead,
  subscribeNotifications,
} from '../notificationCenter';

function formatNotificationTime(value) {
  const date = value ? new Date(value) : null;
  if (!date || Number.isNaN(date.getTime())) return '';
  const pad = (n) => (n < 10 ? `0${n}` : n);
  return `${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

function getNavigationTarget(item) {
  const data = item?.data || {};
  const orderId = data.orderId;
  const target = data.navigateTo;

  if (target === 'driverOrders') {
    return { route: 'Main', params: { screen: 'All' } };
  }

  if (target === 'driverHistory') {
    return {
      route: 'Main',
      params: {
        screen: 'MyOrders',
        params: {
          presetFilter: 'history',
          presetFilterRequestId: item.id,
        },
      },
    };
  }

  if (target === 'ratingDetail') {
    return {
      route: 'RatingDetail',
      params: {
        ratingId: data.ratingId,
        orderId,
        orderNumber: data.orderNumber,
        rating: data.rating,
        comment: data.comment,
        fromUserName: data.fromUserName,
        fromRoleLabel: data.fromRoleLabel,
      },
    };
  }

  if (target === 'rateOrder' && orderId && data.toUserId) {
    return {
      route: 'RateUser',
      params: {
        orderId,
        toUserId: data.toUserId,
        targetName: data.targetName,
        targetRole: data.targetRole,
      },
    };
  }

  if (target === 'SupportRequest' || target === 'supportRequest') {
    return {
      route: 'SupportRequest',
      params: {
        supportQuestionId: data.supportQuestionId,
        notificationOpenedAt: item.id,
      },
    };
  }

  if (orderId) {
    return {
      route: 'OrderDetail',
      params: {
        orderId,
        notificationReminderStep: data.reminderStep,
        notificationOpenedAt: item.id,
      },
    };
  }

  return null;
}

export default function NotificationsScreen({ navigation }) {
  const [items, setItems] = useState([]);

  useEffect(() => subscribeNotifications(setItems), []);

  const unreadCount = useMemo(() => getUnreadNotificationCount(items), [items]);
  const sections = useMemo(() => groupNotificationsByDay(items), [items]);

  async function handleMarkAllRead() {
    await markAllNotificationsRead();
  }

  function getTarget(item, view) {
    // Сповіщення, що вимагають дії із замовленням, відкривають замовлення:
    // там є кнопка потрібної дії (наприклад, «Підтвердити доставку»).
    if (view.openOrder) {
      return {
        route: 'OrderDetail',
        params: { orderId: item.data.orderId, notificationOpenedAt: item.id },
      };
    }
    return getNavigationTarget(item);
  }

  async function handlePressNotification(item, view) {
    await markNotificationRead(item.id);
    const target = getTarget(item, view);
    if (target) {
      navigation.navigate(target.route, target.params);
    }
  }

  function renderNotification({ item }) {
    const view = getNotificationView(item);
    const target = getTarget(item, view);
    const palette = statusTones[view.tone] || statusTones.neutral;
    const meta = [view.orderNumber ? `№ ${view.orderNumber}` : '', formatNotificationTime(item.receivedAt)]
      .filter(Boolean)
      .join(' · ');
    const showAction = Boolean(view.actionLabel && target && !item.read);

    return (
      <TouchableOpacity
        activeOpacity={0.82}
        style={[
          styles.card,
          !item.read && styles.unreadCard,
          view.kind === 'action' && !item.read && { borderColor: palette.fg },
        ]}
        onPress={() => handlePressNotification(item, view)}
        accessibilityRole="button"
      >
        <View style={styles.row}>
          <View style={[styles.iconWrap, { backgroundColor: palette.bg }]}>
            <Ionicons name={view.icon} size={22} color={palette.fg} />
          </View>

          <View style={styles.content}>
            <View style={styles.titleRow}>
              <Text style={[styles.title, !item.read && styles.unreadTitle]} numberOfLines={2}>
                {view.title}
              </Text>
              {!item.read && <View style={styles.unreadDot} accessibilityLabel="Непрочитане" />}
            </View>
            {meta ? <Text style={styles.time}>{meta}</Text> : null}
            {!!view.body && (
              <Text style={styles.body} numberOfLines={3}>
                {view.body}
              </Text>
            )}
          </View>

          {target && !showAction && (
            <Ionicons
              name="chevron-forward"
              size={20}
              color={colors.textSecondary}
              style={styles.chevron}
            />
          )}
        </View>

        {showAction && (
          <AppButton
            title={view.actionLabel}
            size="small"
            onPress={() => handlePressNotification(item, view)}
            style={styles.actionButton}
          />
        )}
      </TouchableOpacity>
    );
  }

  return (
    <SafeAreaView style={styles.screen}>
      {items.length > 0 && (
        <View style={styles.toolbar}>
          <Text style={styles.counter}>
            {unreadCount > 0 ? `Непрочитані: ${unreadCount}` : 'Усі сповіщення прочитані'}
          </Text>
          {unreadCount > 0 && (
            <TouchableOpacity style={styles.readAllButton} onPress={handleMarkAllRead}>
              <Text style={styles.readAllText}>Прочитати всі</Text>
            </TouchableOpacity>
          )}
        </View>
      )}

      <SectionList
        sections={sections}
        keyExtractor={(item) => item.id}
        renderItem={renderNotification}
        renderSectionHeader={({ section }) => (
          <Text style={styles.sectionTitle} accessibilityRole="header">
            {section.title}
          </Text>
        )}
        stickySectionHeadersEnabled={false}
        contentContainerStyle={[
          styles.listContent,
          items.length === 0 && styles.emptyContent,
        ]}
        ItemSeparatorComponent={() => <View style={styles.separator} />}
        ListEmptyComponent={
          <View style={styles.emptyState}>
            <View style={styles.emptyIcon}>
              <Ionicons name="notifications-off-outline" size={36} color={colors.textSecondary} />
            </View>
            <Text style={styles.emptyTitle}>Сповіщень поки немає</Text>
            <Text style={styles.emptyText}>
              Тут з'являтимуться повідомлення про ваші замовлення.
            </Text>
          </View>
        }
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: colors.background,
  },
  toolbar: {
    paddingHorizontal: 16,
    paddingTop: 14,
    paddingBottom: 8,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  counter: {
    flex: 1,
    color: colors.textSecondary,
    fontSize: 14,
    fontWeight: '600',
  },
  readAllButton: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 8,
    backgroundColor: colors.primary100,
  },
  readAllText: {
    color: colors.primary,
    fontSize: 13,
    fontWeight: '700',
  },
  listContent: {
    paddingHorizontal: 16,
    paddingTop: 8,
    paddingBottom: 28,
  },
  emptyContent: {
    flexGrow: 1,
    justifyContent: 'center',
  },
  separator: {
    height: 10,
  },
  sectionTitle: {
    marginTop: 8,
    marginBottom: 8,
    color: colors.gray600,
    fontSize: 13,
    fontWeight: '700',
    textTransform: 'uppercase',
    letterSpacing: 0.4,
  },
  card: {
    padding: 14,
    borderRadius: 14,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
  },
  unreadCard: {
    borderColor: '#D1D5DB',
  },
  row: {
    flexDirection: 'row',
    alignItems: 'flex-start',
  },
  actionButton: {
    marginTop: 12,
    marginVertical: 0,
  },
  iconWrap: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#DCFCE7',
    marginRight: 12,
  },
  content: {
    flex: 1,
  },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
  },
  title: {
    flex: 1,
    color: colors.text,
    fontSize: 15,
    fontWeight: '700',
    lineHeight: 20,
  },
  unreadTitle: {
    color: colors.gray900,
  },
  body: {
    marginTop: 4,
    color: colors.textSecondary,
    fontSize: 14,
    lineHeight: 19,
  },
  time: {
    marginTop: 2,
    color: colors.gray600,
    fontSize: 13,
  },
  unreadDot: {
    width: 9,
    height: 9,
    borderRadius: 5,
    marginTop: 5,
    backgroundColor: '#1D5FC4',
  },
  chevron: {
    marginLeft: 8,
    marginTop: 9,
  },
  emptyState: {
    alignItems: 'center',
    paddingHorizontal: 22,
  },
  emptyIcon: {
    width: 72,
    height: 72,
    borderRadius: 36,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    marginBottom: 16,
  },
  emptyTitle: {
    color: colors.text,
    fontSize: 18,
    fontWeight: '800',
    textAlign: 'center',
  },
  emptyText: {
    marginTop: 8,
    color: colors.textSecondary,
    fontSize: 14,
    lineHeight: 20,
    textAlign: 'center',
  },
});

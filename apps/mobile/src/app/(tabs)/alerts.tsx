import React, { useEffect, useState, useCallback } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  RefreshControl,
  ActivityIndicator,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '../../context/ThemeContext';
import { useWebSocket } from '../../context/WebSocketContext';
import { useNotifications } from '../../hooks/useNotifications';
import { Header } from '../../components/ui/Header';
import { MobileCard } from '../../components/ui/MobileCard';
import { Button } from '../../components/ui/Button';
import { mobileApi } from '../../api/mobileApi';
import { AlertEvent } from '@smartmeter/shared';

export default function AlertsScreen() {
  const { colors } = useTheme();
  const { lastAlert } = useWebSocket();
  const { expoPushToken, sendLocalAlert } = useNotifications();

  const [alerts, setAlerts] = useState<AlertEvent[]>([]);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [refreshing, setRefreshing] = useState<boolean>(false);
  const [acknowledgingId, setAcknowledgingId] = useState<string | null>(null);

  const fetchAlerts = useCallback(async () => {
    try {
      const data = await mobileApi.alerts.listEvents();
      setAlerts(data);
    } catch (err) {
      console.warn('Failed to load alert events:', err);
    } finally {
      setIsLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    fetchAlerts();
  }, [fetchAlerts]);

  // When a live alert arrives over WebSocket, prepend it if not already present
  useEffect(() => {
    if (!lastAlert) return;
    const p = lastAlert.payload;
    const ev: AlertEvent = {
      eventId: p.eventId,
      deviceId: lastAlert.deviceId,
      ruleId: p.ruleId || 'rule-live',
      metric: p.metric as any,
      triggerValue: p.triggerValue,
      threshold: p.threshold,
      message: p.message,
      status: 'ACTIVE',
      severity: p.severity,
      triggeredAt: lastAlert.timestamp,
    };
    setAlerts((prev) => {
      if (prev.some((a) => a.eventId === ev.eventId)) return prev;
      return [ev, ...prev];
    });
  }, [lastAlert]);

  const onRefresh = () => {
    setRefreshing(true);
    fetchAlerts();
  };

  const handleAcknowledge = async (eventId: string) => {
    setAcknowledgingId(eventId);
    try {
      const updated = await mobileApi.alerts.acknowledgeEvent(eventId);
      setAlerts((prev) =>
        prev.map((a) => (a.eventId === eventId ? { ...a, status: updated.status, acknowledgedAt: updated.acknowledgedAt } : a))
      );
    } catch (err) {
      console.warn('Failed to acknowledge alert:', err);
    } finally {
      setAcknowledgingId(null);
    }
  };

  const handleTriggerTestAlert = async () => {
    await sendLocalAlert(
      '⚠️ CEB Voltage Excursion Alert',
      'Grid Voltage Sag: RMS Voltage dropped to 174.50 V (CEB limit: 207 - 253 V)'
    );
  };

  const activeCount = alerts.filter((a) => a.status === 'ACTIVE').length;

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: colors.background }]} edges={['top']}>
      <Header />

      <ScrollView
        contentContainerStyle={styles.scrollContent}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.primary} />}
      >
        {/* Alerts Status Header */}
        <View style={styles.topRow}>
          <View>
            <Text style={[styles.title, { color: colors.text }]}>Grid & Safety In-App Alerts</Text>
            <Text style={[styles.subTitle, { color: colors.textMuted }]}>
              {activeCount} active grid excursions requiring attention
            </Text>
          </View>
          <View style={[styles.badgePill, { backgroundColor: activeCount > 0 ? 'rgba(255, 23, 68, 0.15)' : 'rgba(0, 230, 118, 0.15)' }]}>
            <Text
              style={[
                styles.badgeText,
                { color: activeCount > 0 ? colors.crimson : colors.emerald },
              ]}
            >
              {activeCount > 0 ? `${activeCount} ACTIVE` : 'ALL CLEAR'}
            </Text>
          </View>
        </View>

        {/* Push Notification Service Status Banner */}
        <MobileCard style={styles.pushCard}>
          <View style={styles.pushRow}>
            <Ionicons
              name={expoPushToken ? 'checkmark-circle' : 'notifications-circle'}
              size={22}
              color={expoPushToken ? colors.emerald : colors.amber}
            />
            <View style={{ flex: 1 }}>
              <Text style={[styles.pushTitle, { color: colors.text }]}>
                {expoPushToken ? 'Push Dispatcher Ready' : 'Push Notification Receiver'}
              </Text>
              <Text style={[styles.pushSub, { color: colors.textMuted }]} numberOfLines={1}>
                {expoPushToken ? `Token: ${expoPushToken.substring(0, 24)}...` : 'Enables push delivery for voltage sag/surge'}
              </Text>
            </View>
            <Button
              title="Test Push"
              size="sm"
              variant="outline"
              onPress={handleTriggerTestAlert}
            />
          </View>
        </MobileCard>

        {/* Alerts List */}
        {isLoading ? (
          <View style={styles.loadingContainer}>
            <ActivityIndicator size="large" color={colors.primary} />
            <Text style={[styles.loadingText, { color: colors.textMuted }]}>
              Loading grid events...
            </Text>
          </View>
        ) : alerts.length === 0 ? (
          <MobileCard style={styles.emptyCard}>
            <Ionicons name="shield-checkmark" size={44} color={colors.emerald} />
            <Text style={[styles.emptyTitle, { color: colors.text }]}>No Grid Faults Detected</Text>
            <Text style={[styles.emptySub, { color: colors.textMuted }]}>
              Voltage, frequency, and load levels are operating within standard CEB tolerances.
            </Text>
          </MobileCard>
        ) : (
          alerts.map((item) => {
            const isActive = item.status === 'ACTIVE';
            const isCritical = item.severity === 'CRITICAL';
            const color = isCritical ? colors.crimson : colors.amber;
            const bgGlow = isCritical ? 'rgba(255, 23, 68, 0.08)' : 'rgba(255, 179, 0, 0.08)';

            return (
              <MobileCard
                key={item.eventId}
                style={[
                  styles.alertCard,
                  isActive && {
                    borderColor: color,
                    backgroundColor: bgGlow,
                  },
                ]}
              >
                <View style={styles.cardHeader}>
                  <View style={styles.headerLeft}>
                    <Ionicons
                      name={isCritical ? 'warning' : 'alert-circle'}
                      size={18}
                      color={color}
                    />
                    <Text style={[styles.metricTag, { color }]}>
                      {item.metric.replace('_', ' ')}
                    </Text>
                  </View>

                  <View
                    style={[
                      styles.statusPill,
                      {
                        backgroundColor: isActive
                          ? isCritical
                            ? 'rgba(255, 23, 68, 0.2)'
                            : 'rgba(255, 179, 0, 0.2)'
                          : 'rgba(100, 116, 139, 0.2)',
                      },
                    ]}
                  >
                    <Text
                      style={[
                        styles.statusPillText,
                        { color: isActive ? color : colors.textMuted },
                      ]}
                    >
                      {item.status}
                    </Text>
                  </View>
                </View>

                {/* Message Body */}
                <Text style={[styles.messageText, { color: colors.text }]}>
                  {item.message}
                </Text>

                {/* Threshold Info */}
                <View style={styles.metaRow}>
                  <Text style={[styles.metaText, { color: colors.textMuted }]}>
                    Value: <Text style={{ color, fontWeight: '800' }}>{item.triggerValue}</Text> · Threshold: {item.threshold}
                  </Text>
                  <Text style={[styles.metaText, { color: colors.textMuted }]}>
                    Time: {new Date(item.triggeredAt).toLocaleTimeString()}
                  </Text>
                </View>

                {/* Action button if active */}
                {isActive && (
                  <View style={styles.actionRow}>
                    <Button
                      title="Acknowledge Fault"
                      size="sm"
                      variant="primary"
                      loading={acknowledgingId === item.eventId}
                      onPress={() => handleAcknowledge(item.eventId)}
                    />
                  </View>
                )}

                {!isActive && item.acknowledgedAt && (
                  <Text style={[styles.ackedText, { color: colors.emerald }]}>
                    ✓ Acknowledged at {new Date(item.acknowledgedAt).toLocaleTimeString()}
                  </Text>
                )}
              </MobileCard>
            );
          })
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  scrollContent: {
    padding: 12,
    paddingBottom: 40,
    gap: 12,
  },
  topRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 4,
  },
  title: {
    fontSize: 16,
    fontWeight: '800',
    fontFamily: 'monospace',
  },
  subTitle: {
    fontSize: 11,
    fontFamily: 'monospace',
    marginTop: 2,
  },
  badgePill: {
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 6,
  },
  badgeText: {
    fontSize: 10,
    fontWeight: '900',
    fontFamily: 'monospace',
  },
  pushCard: {
    padding: 12,
  },
  pushRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  pushTitle: {
    fontSize: 12,
    fontWeight: '700',
    fontFamily: 'monospace',
  },
  pushSub: {
    fontSize: 10,
    fontFamily: 'monospace',
    marginTop: 1,
  },
  loadingContainer: {
    padding: 32,
    alignItems: 'center',
    gap: 8,
  },
  loadingText: {
    fontSize: 11,
    fontFamily: 'monospace',
  },
  emptyCard: {
    padding: 32,
    alignItems: 'center',
    gap: 10,
  },
  emptyTitle: {
    fontSize: 14,
    fontWeight: '800',
    fontFamily: 'monospace',
  },
  emptySub: {
    fontSize: 11,
    fontFamily: 'monospace',
    textAlign: 'center',
    lineHeight: 16,
  },
  alertCard: {
    padding: 14,
    gap: 8,
  },
  cardHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  headerLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  metricTag: {
    fontSize: 11,
    fontWeight: '800',
    fontFamily: 'monospace',
  },
  statusPill: {
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 4,
  },
  statusPillText: {
    fontSize: 9,
    fontWeight: '800',
    fontFamily: 'monospace',
  },
  messageText: {
    fontSize: 12,
    fontFamily: 'monospace',
    lineHeight: 18,
  },
  metaRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: 'rgba(255, 255, 255, 0.08)',
    paddingTop: 6,
  },
  metaText: {
    fontSize: 10,
    fontFamily: 'monospace',
  },
  actionRow: {
    marginTop: 4,
    alignItems: 'flex-start',
  },
  ackedText: {
    fontSize: 10,
    fontFamily: 'monospace',
    fontWeight: '600',
  },
});

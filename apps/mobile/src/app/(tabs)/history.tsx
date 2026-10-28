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
import { useDevice } from '../../context/DeviceContext';
import { useWebSocket } from '../../context/WebSocketContext';
import { Header } from '../../components/ui/Header';
import { MobileCard } from '../../components/ui/MobileCard';
import { MobileHistoryChart } from '../../components/charts/MobileHistoryChart';
import { mobileApi } from '../../api/mobileApi';
import {
  EnergySummaryResponse,
  HistoryBucketItem,
  formatActiveEnergy,
  formatActivePower,
  formatCurrencyLkr,
  formatPowerFactor,
  formatVoltage,
} from '@smartmeter/shared';

type TimeRange = '6h' | '24h' | '7d';

export default function HistoryScreen() {
  const { colors } = useTheme();
  const { activeDevice, activeDeviceId } = useDevice();
  const { reading } = useWebSocket();

  const [timeRange, setTimeRange] = useState<TimeRange>('24h');
  const [summary, setSummary] = useState<EnergySummaryResponse | null>(null);
  const [bucketData, setBucketData] = useState<HistoryBucketItem[]>([]);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [refreshing, setRefreshing] = useState<boolean>(false);

  const loadData = useCallback(async () => {
    if (!activeDeviceId) return;
    try {
      const now = new Date();
      let fromDate: Date;
      let bucket: '5m' | '1h' | '1d' = '1h';

      if (timeRange === '6h') {
        fromDate = new Date(now.getTime() - 6 * 3600 * 1000);
        bucket = '5m';
      } else if (timeRange === '24h') {
        fromDate = new Date(now.getTime() - 24 * 3600 * 1000);
        bucket = '1h';
      } else {
        fromDate = new Date(now.getTime() - 7 * 24 * 3600 * 1000);
        bucket = '1d';
      }

      const [summaryRes, historyRes] = await Promise.all([
        mobileApi.energy.getSummary(activeDeviceId, timeRange === '7d' ? 'week' : 'day'),
        mobileApi.telemetry.getHistory(activeDeviceId, {
          from: fromDate.toISOString(),
          to: now.toISOString(),
          bucket,
        }),
      ]);

      setSummary(summaryRes);
      setBucketData(historyRes.dataPoints);
    } catch (err) {
      console.warn('Failed to load history data:', err);
    } finally {
      setIsLoading(false);
      setRefreshing(false);
    }
  }, [activeDeviceId, timeRange]);

  useEffect(() => {
    setIsLoading(true);
    loadData();
  }, [loadData]);

  const onRefresh = () => {
    setRefreshing(true);
    loadData();
  };

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: colors.background }]} edges={['top']}>
      <Header />

      <ScrollView
        contentContainerStyle={styles.scrollContent}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.primary} />}
      >
        {/* Device Banner */}
        <View style={styles.bannerRow}>
          <View>
            <Text style={[styles.outletName, { color: colors.text }]}>
              {activeDevice?.customName || activeDeviceId}
            </Text>
            <Text style={[styles.outletSub, { color: colors.textMuted }]}>
              Historical Energy Rollups & Demand Profiling
            </Text>
          </View>
        </View>

        {/* Time Range Selector */}
        <View style={[styles.rangeSelector, { backgroundColor: colors.surface, borderColor: colors.border }]}>
          {(['6h', '24h', '7d'] as TimeRange[]).map((r) => {
            const isSelected = timeRange === r;
            return (
              <TouchableOpacity
                key={r}
                onPress={() => setTimeRange(r)}
                style={[
                  styles.rangeButton,
                  isSelected && { backgroundColor: colors.primary },
                ]}
              >
                <Text
                  style={[
                    styles.rangeButtonText,
                    { color: isSelected ? '#000000' : colors.textMuted },
                  ]}
                >
                  {r.toUpperCase()}
                </Text>
              </TouchableOpacity>
            );
          })}
        </View>

        {/* Live Rolling Power Chart */}
        <MobileHistoryChart reading={reading} />

        {isLoading ? (
          <View style={styles.loadingContainer}>
            <ActivityIndicator size="large" color={colors.primary} />
            <Text style={[styles.loadingText, { color: colors.textMuted }]}>
              Loading CEB interval records...
            </Text>
          </View>
        ) : (
          <>
            {/* Key Summary Metrics Cards */}
            <View style={styles.summaryGrid}>
              <MobileCard style={styles.summaryCard}>
                <View style={styles.cardHeader}>
                  <Ionicons name="flash" size={16} color={colors.primary} />
                  <Text style={[styles.summaryLabel, { color: colors.textMuted }]}>ENERGY CONSUMED</Text>
                </View>
                <Text style={[styles.summaryValue, { color: colors.primary }]}>
                  {formatActiveEnergy(summary?.activeEnergyKwh ?? 0)}
                </Text>
                <Text style={[styles.summarySub, { color: colors.emerald }]}>
                  Est. Cost: {formatCurrencyLkr(summary?.estimatedCostLkr ?? 0)}
                </Text>
              </MobileCard>

              <MobileCard style={styles.summaryCard}>
                <View style={styles.cardHeader}>
                  <Ionicons name="speedometer" size={16} color={colors.crimson} />
                  <Text style={[styles.summaryLabel, { color: colors.textMuted }]}>PEAK DEMAND</Text>
                </View>
                <Text style={[styles.summaryValue, { color: colors.crimson }]}>
                  {formatActivePower(summary?.peakPowerW ?? 0)}
                </Text>
                <Text style={[styles.summarySub, { color: colors.textMuted }]}>
                  Max Limit: 4000.0 W
                </Text>
              </MobileCard>

              <MobileCard style={styles.summaryCard}>
                <View style={styles.cardHeader}>
                  <Ionicons name="compass" size={16} color={colors.cyan} />
                  <Text style={[styles.summaryLabel, { color: colors.textMuted }]}>AVG POWER FACTOR</Text>
                </View>
                <Text style={[styles.summaryValue, { color: colors.cyan }]}>
                  {formatPowerFactor(summary?.avgPowerFactor ?? 1.0)}
                </Text>
                <Text style={[styles.summarySub, { color: colors.textMuted }]}>
                  Target: &gt; 0.95 Lagging
                </Text>
              </MobileCard>

              <MobileCard style={styles.summaryCard}>
                <View style={styles.cardHeader}>
                  <Ionicons name="pulse" size={16} color={colors.amber} />
                  <Text style={[styles.summaryLabel, { color: colors.textMuted }]}>REACTIVE ENERGY</Text>
                </View>
                <Text style={[styles.summaryValue, { color: colors.amber }]}>
                  {(summary?.reactiveEnergyKvarh ?? 0).toFixed(4)} kVArh
                </Text>
                <Text style={[styles.summarySub, { color: colors.textMuted }]}>
                  Inductive Load Surcharge: 0%
                </Text>
              </MobileCard>
            </View>

            {/* Historical Interval Rollup Table */}
            <MobileCard style={styles.tableCard}>
              <View style={styles.tableTitleRow}>
                <Ionicons name="time" size={16} color={colors.primary} />
                <Text style={[styles.tableTitle, { color: colors.text }]}>
                  CEB Interval Buckets ({timeRange.toUpperCase()})
                </Text>
              </View>

              <View style={[styles.tableHeader, { borderBottomColor: colors.border }]}>
                <Text style={[styles.colHeader, { flex: 1.4, color: colors.textMuted }]}>TIMESTAMP</Text>
                <Text style={[styles.colHeader, { flex: 1, textAlign: 'right', color: colors.textMuted }]}>V RMS</Text>
                <Text style={[styles.colHeader, { flex: 1.2, textAlign: 'right', color: colors.textMuted }]}>POWER</Text>
                <Text style={[styles.colHeader, { flex: 0.9, textAlign: 'right', color: colors.textMuted }]}>PF</Text>
                <Text style={[styles.colHeader, { flex: 1, textAlign: 'right', color: colors.textMuted }]}>KWH</Text>
              </View>

              {bucketData.length === 0 ? (
                <View style={styles.emptyContainer}>
                  <Text style={[styles.emptyText, { color: colors.textMuted }]}>
                    No interval data available for selected window.
                  </Text>
                </View>
              ) : (
                bucketData.map((b, idx) => {
                  const date = new Date(b.bucketTime);
                  const timeStr = `${date.getHours().toString().padStart(2, '0')}:${date.getMinutes().toString().padStart(2, '0')}`;
                  const vAvg = b.vRmsAvg ?? 230;
                  const isSag = vAvg < 207;
                  const isSurge = vAvg > 253;

                  return (
                    <View
                      key={b.bucketTime + idx}
                      style={[
                        styles.tableRow,
                        { borderBottomColor: colors.border },
                        idx % 2 === 1 && { backgroundColor: 'rgba(255, 255, 255, 0.02)' },
                      ]}
                    >
                      <Text style={[styles.colCell, { flex: 1.4, color: colors.textMuted }]}>
                        {timeStr}
                      </Text>
                      <Text
                        style={[
                          styles.colCell,
                          {
                            flex: 1,
                            textAlign: 'right',
                            color: isSag || isSurge ? colors.crimson : colors.cyan,
                            fontWeight: isSag || isSurge ? '800' : '600',
                          },
                        ]}
                      >
                        {formatVoltage(vAvg).replace(' V', '')}
                      </Text>
                      <Text style={[styles.colCell, { flex: 1.2, textAlign: 'right', color: colors.primary }]}>
                        {formatActivePower(b.activePowerWAvg ?? 0).replace(' W', '')}
                      </Text>
                      <Text style={[styles.colCell, { flex: 0.9, textAlign: 'right', color: colors.text }]}>
                        {(b.powerFactorAvg ?? 1).toFixed(2)}
                      </Text>
                      <Text style={[styles.colCell, { flex: 1, textAlign: 'right', color: colors.emerald }]}>
                        {(b.energyConsumedKwh ?? 0).toFixed(3)}
                      </Text>
                    </View>
                  );
                })
              )}
            </MobileCard>
          </>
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
  bannerRow: {
    marginBottom: 4,
  },
  outletName: {
    fontSize: 16,
    fontWeight: '800',
    fontFamily: 'monospace',
  },
  outletSub: {
    fontSize: 11,
    fontFamily: 'monospace',
    marginTop: 2,
  },
  rangeSelector: {
    flexDirection: 'row',
    borderRadius: 8,
    borderWidth: 1,
    padding: 3,
  },
  rangeButton: {
    flex: 1,
    paddingVertical: 8,
    alignItems: 'center',
    borderRadius: 6,
  },
  rangeButtonText: {
    fontSize: 11,
    fontWeight: '800',
    fontFamily: 'monospace',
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
  summaryGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  summaryCard: {
    flex: 1,
    minWidth: '47%',
    padding: 12,
  },
  cardHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginBottom: 6,
  },
  summaryLabel: {
    fontSize: 9,
    fontWeight: '800',
    fontFamily: 'monospace',
  },
  summaryValue: {
    fontSize: 18,
    fontWeight: '900',
    fontFamily: 'monospace',
  },
  summarySub: {
    fontSize: 10,
    fontWeight: '600',
    fontFamily: 'monospace',
    marginTop: 4,
  },
  tableCard: {
    padding: 12,
  },
  tableTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginBottom: 10,
  },
  tableTitle: {
    fontSize: 13,
    fontWeight: '800',
    fontFamily: 'monospace',
  },
  tableHeader: {
    flexDirection: 'row',
    paddingVertical: 8,
    borderBottomWidth: 1,
  },
  colHeader: {
    fontSize: 10,
    fontWeight: '800',
    fontFamily: 'monospace',
  },
  tableRow: {
    flexDirection: 'row',
    paddingVertical: 8,
    borderBottomWidth: StyleSheet.hairlineWidth,
    alignItems: 'center',
  },
  colCell: {
    fontSize: 11,
    fontWeight: '600',
    fontFamily: 'monospace',
  },
  emptyContainer: {
    padding: 20,
    alignItems: 'center',
  },
  emptyText: {
    fontSize: 11,
    fontFamily: 'monospace',
  },
});

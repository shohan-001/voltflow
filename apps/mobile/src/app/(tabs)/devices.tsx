import React, { useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  Modal,
  TextInput,
  Alert,
  ActivityIndicator,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '../../context/ThemeContext';
import { useDevice } from '../../context/DeviceContext';
import { Header } from '../../components/ui/Header';
import { MobileCard } from '../../components/ui/MobileCard';
import { StatusBadge } from '../../components/ui/StatusBadge';
import { Button } from '../../components/ui/Button';
import { mobileApi } from '../../api/mobileApi';
import { Device, formatActivePower } from '@smartmeter/shared';

export default function DevicesScreen() {
  const { colors } = useTheme();
  const { devices, activeDeviceId, setActiveDeviceId, refetchDevices, toggleActiveRelay } = useDevice();

  const [isClaimModalVisible, setIsClaimModalVisible] = useState(false);
  const [isRenameModalVisible, setIsRenameModalVisible] = useState(false);
  const [selectedDevice, setSelectedDevice] = useState<Device | null>(null);

  // Claim Form State
  const [claimMac, setClaimMac] = useState('');
  const [claimCode, setClaimCode] = useState('');
  const [claimName, setClaimName] = useState('');
  const [claimLocation, setClaimLocation] = useState('');
  const [qrRawInput, setQrRawInput] = useState('');
  const [isSubmittingClaim, setIsSubmittingClaim] = useState(false);

  // Rename Form State
  const [renameText, setRenameText] = useState('');
  const [isSubmittingRename, setIsSubmittingRename] = useState(false);

  // QR Code auto-parser
  const handleQrInput = (text: string) => {
    setQrRawInput(text);
    const trimmed = text.trim();

    // Check format: SMARTMETER:{MAC}:{PIN}
    if (trimmed.startsWith('SMARTMETER:')) {
      const parts = trimmed.split(':');
      if (parts.length >= 3) {
        setClaimMac(parts[1].toUpperCase());
        setClaimCode(parts[2]);
        if (!claimName) setClaimName(`Outlet ${parts[1].slice(-4)}`);
        return;
      }
    }

    // Check JSON format: {"deviceId":"...", "claimCode":"..."}
    try {
      const parsed = JSON.parse(trimmed);
      if (parsed.deviceId) {
        setClaimMac(parsed.deviceId.toUpperCase());
        if (parsed.claimCode) setClaimCode(parsed.claimCode);
        if (!claimName) setClaimName(`Outlet ${parsed.deviceId.slice(-4)}`);
      }
    } catch {
      // Not JSON, ignore
    }
  };

  const handleClaimSubmit = async () => {
    if (!claimMac || !claimCode || !claimName) {
      Alert.alert('Incomplete Fields', 'Please provide MAC address, claim PIN, and outlet name.');
      return;
    }

    setIsSubmittingClaim(true);
    try {
      await mobileApi.devices.claim({
        deviceId: claimMac.toUpperCase().replace(/[:-]/g, ''),
        claimCode,
        customName: claimName,
        locationTag: claimLocation || 'Wall Outlet',
      });
      await refetchDevices();
      setIsClaimModalVisible(false);
      setClaimMac('');
      setClaimCode('');
      setClaimName('');
      setClaimLocation('');
      setQrRawInput('');
      Alert.alert('Success', 'Smart Energy Meter paired successfully!');
    } catch (err: any) {
      Alert.alert('Pairing Failed', err.message || 'Could not verify outlet claim PIN.');
    } finally {
      setIsSubmittingClaim(false);
    }
  };

  const handleRenameSubmit = async () => {
    if (!selectedDevice || !renameText.trim()) return;

    setIsSubmittingRename(true);
    try {
      await mobileApi.devices.update(selectedDevice.deviceId, {
        customName: renameText.trim(),
      });
      await refetchDevices();
      setIsRenameModalVisible(false);
    } catch (err: any) {
      Alert.alert('Update Failed', err.message || 'Could not rename device.');
    } finally {
      setIsSubmittingRename(false);
    }
  };

  const handleDeleteDevice = (device: Device) => {
    Alert.alert(
      'Unpair Energy Meter',
      `Are you sure you want to remove ${device.customName} (${device.deviceId})?`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Unpair & Delete',
          style: 'destructive',
          onPress: async () => {
            try {
              await mobileApi.devices.delete(device.deviceId);
              await refetchDevices();
            } catch (err: any) {
              Alert.alert('Error', err.message || 'Could not delete device.');
            }
          },
        },
      ]
    );
  };

  // Calculate fleet aggregate
  const onlineCount = devices.filter((d) => d.isOnline).length;

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: colors.background }]} edges={['top']}>
      <Header />

      <ScrollView contentContainerStyle={styles.scrollContent}>
        {/* Fleet Summary Header */}
        <View style={styles.topRow}>
          <View>
            <Text style={[styles.title, { color: colors.text }]}>Wall Outlet Fleet</Text>
            <Text style={[styles.subTitle, { color: colors.textMuted }]}>
              {onlineCount} of {devices.length} outlets streaming telemetry
            </Text>
          </View>

          <Button
            title="+ Pair Outlet"
            size="sm"
            variant="primary"
            onPress={() => setIsClaimModalVisible(true)}
          />
        </View>

        {/* Devices List */}
        {devices.map((device) => {
          const isActive = device.deviceId === activeDeviceId;
          const isRelayOn = device.relayState === 'ON';

          return (
            <MobileCard
              key={device.deviceId}
              style={[
                styles.deviceCard,
                isActive && { borderColor: colors.primary, borderWidth: 1.5 },
              ]}
            >
              {/* Device Header */}
              <TouchableOpacity
                activeOpacity={0.7}
                onPress={() => setActiveDeviceId(device.deviceId)}
                style={styles.cardHeader}
              >
                <View style={styles.headerLeft}>
                  <View style={styles.nameRow}>
                    <Text style={[styles.deviceName, { color: colors.text }]}>
                      {device.customName}
                    </Text>
                    {isActive && (
                      <View style={[styles.activePill, { backgroundColor: colors.primary }]}>
                        <Text style={styles.activePillText}>ACTIVE HUD</Text>
                      </View>
                    )}
                  </View>
                  <Text style={[styles.deviceMac, { color: colors.textMuted }]}>
                    ID: {device.deviceId} · {device.locationTag || 'Wall Outlet'} · {device.hardwareRevision}
                  </Text>
                </View>

                <StatusBadge type="online" status={device.isOnline ? 'online' : 'offline'} />
              </TouchableOpacity>

              {/* Status and Relay Bar */}
              <View style={[styles.statusDivider, { borderTopColor: colors.border }]}>
                <View style={styles.statCol}>
                  <Text style={[styles.statLabel, { color: colors.textMuted }]}>RELAY STATUS</Text>
                  <View style={styles.relayBadgeRow}>
                    <View
                      style={[
                        styles.relayDot,
                        { backgroundColor: isRelayOn ? colors.emerald : colors.crimson },
                      ]}
                    />
                    <Text
                      style={[
                        styles.relayText,
                        { color: isRelayOn ? colors.emerald : colors.crimson },
                      ]}
                    >
                      {device.relayState} (16A)
                    </Text>
                  </View>
                </View>

                <View style={styles.statCol}>
                  <Text style={[styles.statLabel, { color: colors.textMuted }]}>FIRMWARE</Text>
                  <Text style={[styles.statVal, { color: colors.text }]}>
                    {device.firmwareVersion}
                  </Text>
                </View>

                <View style={styles.statCol}>
                  <Text style={[styles.statLabel, { color: colors.textMuted }]}>LAST SEEN</Text>
                  <Text style={[styles.statVal, { color: colors.textMuted }]}>
                    {device.lastSeenAt ? new Date(device.lastSeenAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : 'Never'}
                  </Text>
                </View>
              </View>

              {/* Device Actions */}
              <View style={[styles.actionRow, { borderTopColor: colors.border }]}>
                <TouchableOpacity
                  style={[
                    styles.relayToggleBtn,
                    {
                      backgroundColor: isRelayOn ? 'rgba(255, 23, 68, 0.15)' : 'rgba(0, 230, 118, 0.15)',
                      borderColor: isRelayOn ? colors.crimson : colors.emerald,
                    },
                  ]}
                  onPress={async () => {
                    if (isActive) {
                      await toggleActiveRelay();
                    } else {
                      const next = isRelayOn ? 'OFF' : 'ON';
                      await mobileApi.devices.setRelay(device.deviceId, { relayState: next });
                      refetchDevices();
                    }
                  }}
                >
                  <Ionicons
                    name="power"
                    size={14}
                    color={isRelayOn ? colors.crimson : colors.emerald}
                  />
                  <Text
                    style={[
                      styles.actionBtnText,
                      { color: isRelayOn ? colors.crimson : colors.emerald },
                    ]}
                  >
                    {isRelayOn ? 'Switch OFF' : 'Switch ON'}
                  </Text>
                </TouchableOpacity>

                <TouchableOpacity
                  style={[styles.smallActionBtn, { borderColor: colors.border }]}
                  onPress={() => {
                    setSelectedDevice(device);
                    setRenameText(device.customName);
                    setIsRenameModalVisible(true);
                  }}
                >
                  <Ionicons name="pencil" size={13} color={colors.textMuted} />
                  <Text style={[styles.actionBtnText, { color: colors.textMuted }]}>Rename</Text>
                </TouchableOpacity>

                <TouchableOpacity
                  style={[styles.smallActionBtn, { borderColor: colors.border }]}
                  onPress={() => handleDeleteDevice(device)}
                >
                  <Ionicons name="trash-outline" size={13} color={colors.crimson} />
                  <Text style={[styles.actionBtnText, { color: colors.crimson }]}>Delete</Text>
                </TouchableOpacity>
              </View>
            </MobileCard>
          );
        })}

        {/* Claim Device Modal */}
        <Modal
          visible={isClaimModalVisible}
          animationType="slide"
          transparent
          onRequestClose={() => setIsClaimModalVisible(false)}
        >
          <View style={styles.modalOverlay}>
            <View style={[styles.modalContent, { backgroundColor: colors.surface, borderColor: colors.border }]}>
              <View style={styles.modalHeader}>
                <Text style={[styles.modalTitle, { color: colors.text }]}>Pair Smart Energy Meter</Text>
                <TouchableOpacity onPress={() => setIsClaimModalVisible(false)}>
                  <Ionicons name="close" size={22} color={colors.textMuted} />
                </TouchableOpacity>
              </View>

              <ScrollView style={styles.modalForm}>
                {/* QR Code Auto-Scan / Paste Field */}
                <Text style={[styles.inputLabel, { color: colors.primary }]}>
                  QR CODE SCAN / PASTE
                </Text>
                <TextInput
                  style={[styles.input, { backgroundColor: colors.background, borderColor: colors.primary, color: colors.text }]}
                  placeholder="Paste QR payload e.g. SMARTMETER:MAC:PIN"
                  placeholderTextColor={colors.textMuted}
                  value={qrRawInput}
                  onChangeText={handleQrInput}
                  autoCapitalize="characters"
                />

                <Text style={[styles.inputLabel, { color: colors.textMuted, marginTop: 12 }]}>
                  DEVICE MAC ADDRESS
                </Text>
                <TextInput
                  style={[styles.input, { backgroundColor: colors.background, borderColor: colors.border, color: colors.text }]}
                  placeholder="A0B7651234AB"
                  placeholderTextColor={colors.textMuted}
                  value={claimMac}
                  onChangeText={setClaimMac}
                  autoCapitalize="characters"
                />

                <Text style={[styles.inputLabel, { color: colors.textMuted, marginTop: 10 }]}>
                  6-DIGIT CLAIM PIN
                </Text>
                <TextInput
                  style={[styles.input, { backgroundColor: colors.background, borderColor: colors.border, color: colors.text }]}
                  placeholder="784912"
                  placeholderTextColor={colors.textMuted}
                  value={claimCode}
                  onChangeText={setClaimCode}
                  keyboardType="numeric"
                  maxLength={6}
                />

                <Text style={[styles.inputLabel, { color: colors.textMuted, marginTop: 10 }]}>
                  OUTLET CUSTOM NAME
                </Text>
                <TextInput
                  style={[styles.input, { backgroundColor: colors.background, borderColor: colors.border, color: colors.text }]}
                  placeholder="e.g. Master Bedroom AC Outlet"
                  placeholderTextColor={colors.textMuted}
                  value={claimName}
                  onChangeText={setClaimName}
                />

                <Text style={[styles.inputLabel, { color: colors.textMuted, marginTop: 10 }]}>
                  LOCATION TAG
                </Text>
                <TextInput
                  style={[styles.input, { backgroundColor: colors.background, borderColor: colors.border, color: colors.text }]}
                  placeholder="e.g. Living Room, Workshop"
                  placeholderTextColor={colors.textMuted}
                  value={claimLocation}
                  onChangeText={setClaimLocation}
                />

                <View style={styles.modalActions}>
                  <Button
                    title="Pair Energy Meter"
                    variant="primary"
                    loading={isSubmittingClaim}
                    onPress={handleClaimSubmit}
                  />
                </View>
              </ScrollView>
            </View>
          </View>
        </Modal>

        {/* Rename Modal */}
        <Modal
          visible={isRenameModalVisible}
          animationType="fade"
          transparent
          onRequestClose={() => setIsRenameModalVisible(false)}
        >
          <View style={styles.modalOverlay}>
            <View style={[styles.renameContent, { backgroundColor: colors.surface, borderColor: colors.border }]}>
              <Text style={[styles.modalTitle, { color: colors.text }]}>Rename Outlet</Text>
              <TextInput
                style={[styles.input, { backgroundColor: colors.background, borderColor: colors.border, color: colors.text, marginVertical: 14 }]}
                value={renameText}
                onChangeText={setRenameText}
                autoFocus
              />
              <View style={styles.renameActions}>
                <Button
                  title="Cancel"
                  variant="outline"
                  size="sm"
                  onPress={() => setIsRenameModalVisible(false)}
                />
                <Button
                  title="Save Name"
                  variant="primary"
                  size="sm"
                  loading={isSubmittingRename}
                  onPress={handleRenameSubmit}
                />
              </View>
            </View>
          </View>
        </Modal>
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
  deviceCard: {
    padding: 14,
    gap: 10,
  },
  cardHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
  },
  headerLeft: {
    flex: 1,
    marginRight: 8,
  },
  nameRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    flexWrap: 'wrap',
  },
  deviceName: {
    fontSize: 14,
    fontWeight: '800',
    fontFamily: 'monospace',
  },
  activePill: {
    paddingHorizontal: 6,
    paddingVertical: 1,
    borderRadius: 4,
  },
  activePillText: {
    fontSize: 9,
    fontWeight: '900',
    fontFamily: 'monospace',
    color: '#000000',
  },
  deviceMac: {
    fontSize: 10,
    fontFamily: 'monospace',
    marginTop: 3,
  },
  statusDivider: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    borderTopWidth: StyleSheet.hairlineWidth,
    paddingTop: 8,
  },
  statCol: {
    gap: 2,
  },
  statLabel: {
    fontSize: 9,
    fontWeight: '800',
    fontFamily: 'monospace',
  },
  relayBadgeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  relayDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
  },
  relayText: {
    fontSize: 11,
    fontWeight: '800',
    fontFamily: 'monospace',
  },
  statVal: {
    fontSize: 11,
    fontWeight: '700',
    fontFamily: 'monospace',
  },
  actionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    borderTopWidth: StyleSheet.hairlineWidth,
    paddingTop: 10,
  },
  relayToggleBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 6,
    borderWidth: 1,
  },
  smallActionBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 6,
    borderWidth: 1,
  },
  actionBtnText: {
    fontSize: 11,
    fontWeight: '700',
    fontFamily: 'monospace',
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.75)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 16,
  },
  modalContent: {
    width: '100%',
    maxHeight: '90%',
    borderRadius: 12,
    borderWidth: 1,
    padding: 16,
  },
  renameContent: {
    width: '90%',
    borderRadius: 12,
    borderWidth: 1,
    padding: 16,
  },
  modalHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 12,
  },
  modalTitle: {
    fontSize: 15,
    fontWeight: '800',
    fontFamily: 'monospace',
  },
  modalForm: {
    gap: 4,
  },
  inputLabel: {
    fontSize: 10,
    fontWeight: '800',
    fontFamily: 'monospace',
    marginBottom: 4,
  },
  input: {
    borderRadius: 6,
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 8,
    fontSize: 12,
    fontFamily: 'monospace',
  },
  modalActions: {
    marginTop: 18,
    marginBottom: 10,
  },
  renameActions: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    gap: 8,
  },
});

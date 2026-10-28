import React, { useState } from 'react';
import { View, Text, StyleSheet, TouchableOpacity, Modal, FlatList } from 'react-native';
import { useTheme } from '../../context/ThemeContext';
import { useDevice } from '../../context/DeviceContext';
import { useWebSocket } from '../../context/WebSocketContext';
import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';

export function Header() {
  const { colors, theme, toggleTheme } = useTheme();
  const { devices, activeDevice, activeDeviceId, setActiveDeviceId, toggleActiveRelay } = useDevice();
  const { status, lastAlert } = useWebSocket();
  const router = useRouter();
  const [devicePickerVisible, setDevicePickerVisible] = useState(false);

  const isRelayOn = activeDevice?.relayState === 'ON';

  return (
    <View style={[styles.header, { backgroundColor: colors.surface, borderBottomColor: colors.border }]}>
      {/* Top Row: Brand & Controls */}
      <View style={styles.topRow}>
        <View style={styles.brandContainer}>
          <View style={[styles.logoIcon, { backgroundColor: colors.primary }]}>
            <Ionicons name="flash" size={16} color="#FFFFFF" />
          </View>
          <Text style={[styles.brandText, { color: colors.text }]}>
            VOLT<Text style={{ color: colors.primary }}>FLOW</Text>
          </Text>
        </View>

        <View style={styles.rightControls}>
          {/* Master 16 A Relay Quick Toggle */}
          <TouchableOpacity
            activeOpacity={0.8}
            onPress={toggleActiveRelay}
            style={[
              styles.relayButton,
              {
                backgroundColor: isRelayOn ? colors.primary : colors.surfaceElevated,
                borderColor: isRelayOn ? colors.primary : colors.border,
              },
            ]}
          >
            <Ionicons name="power" size={13} color={isRelayOn ? '#FFFFFF' : colors.textMuted} />
            <Text style={[styles.relayText, { color: isRelayOn ? '#FFFFFF' : colors.textMuted }]}>
              {isRelayOn ? 'RELAY ON' : 'RELAY OFF'}
            </Text>
          </TouchableOpacity>

          {/* Alerts Bell */}
          <TouchableOpacity
            activeOpacity={0.7}
            onPress={() => router.push('/(tabs)/alerts')}
            style={[styles.iconButton, { backgroundColor: colors.surfaceElevated, borderColor: colors.border, marginRight: 6 }]}
          >
            <Ionicons name="notifications-outline" size={15} color={colors.text} />
            {lastAlert && (
              <View style={[styles.bellBadge, { backgroundColor: colors.crimson }]} />
            )}
          </TouchableOpacity>

          {/* Theme Toggle */}
          <TouchableOpacity
            activeOpacity={0.7}
            onPress={toggleTheme}
            style={[styles.iconButton, { backgroundColor: colors.surfaceElevated, borderColor: colors.border }]}
          >
            <Ionicons
              name={theme === 'dark' ? 'sunny' : 'moon'}
              size={15}
              color={theme === 'dark' ? colors.primary : colors.text}
            />
          </TouchableOpacity>
        </View>
      </View>

      {/* Bottom Row: Active Device Selector & Live Status Pill */}
      <View style={styles.bottomRow}>
        <TouchableOpacity
          activeOpacity={0.7}
          onPress={() => setDevicePickerVisible(true)}
          style={[styles.deviceSelector, { backgroundColor: colors.surfaceElevated, borderColor: colors.border }]}
        >
          <Ionicons name="hardware-chip-outline" size={14} color={colors.primary} />
          <Text style={[styles.deviceName, { color: colors.text }]} numberOfLines={1}>
            {activeDevice?.customName || 'Select Meter'}
          </Text>
          <Text style={[styles.deviceId, { color: colors.textMuted }]}>
            ({activeDeviceId.slice(-6)})
          </Text>
          <Ionicons name="chevron-down" size={14} color={colors.textMuted} />
        </TouchableOpacity>

        {/* Live Status Beacon */}
        <View
          style={[
            styles.statusPill,
            {
              backgroundColor: status === 'CONNECTED' ? 'rgba(0, 230, 118, 0.12)' : 'rgba(255, 102, 0, 0.12)',
              borderColor: status === 'CONNECTED' ? colors.emerald : colors.primary,
            },
          ]}
        >
          <View
            style={[
              styles.statusDot,
              { backgroundColor: status === 'CONNECTED' ? colors.emerald : colors.primary },
            ]}
          />
          <Text
            style={[
              styles.statusText,
              { color: status === 'CONNECTED' ? colors.emerald : colors.primary },
            ]}
          >
            {status === 'CONNECTED' ? 'LIVE 1Hz' : status}
          </Text>
        </View>
      </View>

      {/* Device Picker Modal */}
      <Modal visible={devicePickerVisible} transparent animationType="fade">
        <TouchableOpacity
          style={styles.modalOverlay}
          activeOpacity={1}
          onPress={() => setDevicePickerVisible(false)}
        >
          <View style={[styles.modalContent, { backgroundColor: colors.surface, borderColor: colors.border }]}>
            <Text style={[styles.modalTitle, { color: colors.textMuted }]}>Select Smart Meter</Text>
            <FlatList
              data={devices}
              keyExtractor={(item) => item.deviceId}
              renderItem={({ item }) => {
                const isSelected = item.deviceId === activeDeviceId;
                return (
                  <TouchableOpacity
                    style={[
                      styles.deviceItem,
                      {
                        backgroundColor: isSelected ? 'rgba(255, 102, 0, 0.1)' : 'transparent',
                        borderColor: isSelected ? colors.primary : colors.border,
                      },
                    ]}
                    onPress={() => {
                      setActiveDeviceId(item.deviceId);
                      setDevicePickerVisible(false);
                    }}
                  >
                    <View>
                      <Text style={[styles.itemCustomName, { color: colors.text }]}>
                        {item.customName}
                      </Text>
                      <Text style={[styles.itemSub, { color: colors.textMuted }]}>
                        {item.deviceId} · {item.locationTag}
                      </Text>
                    </View>
                    <View
                      style={[
                        styles.onlineDot,
                        { backgroundColor: item.isOnline ? colors.emerald : colors.textMuted },
                      ]}
                    />
                  </TouchableOpacity>
                );
              }}
            />
          </View>
        </TouchableOpacity>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  header: {
    paddingHorizontal: 16,
    paddingTop: 8,
    paddingBottom: 10,
    borderBottomWidth: 1,
  },
  topRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 8,
  },
  brandContainer: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  logoIcon: {
    width: 26,
    height: 26,
    borderRadius: 7,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 8,
  },
  brandText: {
    fontSize: 16,
    fontWeight: '900',
    letterSpacing: 0.5,
  },
  rightControls: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  relayButton: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 8,
    paddingVertical: 5,
    borderRadius: 8,
    borderWidth: 1,
    marginRight: 8,
  },
  relayText: {
    fontSize: 10,
    fontWeight: '800',
    fontFamily: 'monospace',
    marginLeft: 4,
  },
  iconButton: {
    width: 30,
    height: 30,
    borderRadius: 8,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
  },
  bellBadge: {
    position: 'absolute',
    top: 4,
    right: 4,
    width: 7,
    height: 7,
    borderRadius: 3.5,
  },
  bottomRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  deviceSelector: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 8,
    borderWidth: 1,
    flex: 1,
    marginRight: 8,
  },
  deviceName: {
    fontSize: 12,
    fontWeight: '700',
    marginLeft: 6,
    maxWidth: 140,
  },
  deviceId: {
    fontSize: 10,
    fontFamily: 'monospace',
    marginLeft: 4,
    marginRight: 4,
  },
  statusPill: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 8,
    paddingVertical: 5,
    borderRadius: 8,
    borderWidth: 1,
  },
  statusDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    marginRight: 5,
  },
  statusText: {
    fontSize: 10,
    fontWeight: '800',
    fontFamily: 'monospace',
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.6)',
    justifyContent: 'center',
    padding: 24,
  },
  modalContent: {
    borderRadius: 16,
    borderWidth: 1,
    padding: 16,
    maxHeight: 320,
  },
  modalTitle: {
    fontSize: 11,
    fontWeight: '800',
    textTransform: 'uppercase',
    fontFamily: 'monospace',
    marginBottom: 10,
  },
  deviceItem: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: 12,
    borderRadius: 10,
    borderWidth: 1,
    marginBottom: 6,
  },
  itemCustomName: {
    fontSize: 13,
    fontWeight: '700',
  },
  itemSub: {
    fontSize: 10,
    fontFamily: 'monospace',
    marginTop: 2,
  },
  onlineDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
});

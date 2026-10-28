import React, { useState } from 'react';
import { View, Text, StyleSheet, TextInput, ScrollView, TouchableOpacity } from 'react-native';
import { useRouter } from 'expo-router';
import { useTheme } from '../../context/ThemeContext';
import { useAuth } from '../../context/AuthContext';
import { MobileCard } from '../../components/ui/MobileCard';
import { Button } from '../../components/ui/Button';
import { Ionicons } from '@expo/vector-icons';

export default function LoginScreen() {
  const { colors } = useTheme();
  const { login } = useAuth();
  const router = useRouter();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const handleLogin = async () => {
    setErrorMsg(null);
    setLoading(true);
    try {
      await login(email, password);
      router.replace('/(tabs)');
    } catch (e: unknown) {
      setErrorMsg(e instanceof Error ? e.message : 'Invalid credentials');
    } finally {
      setLoading(false);
    }
  };

  const handleQuickFill = (targetEmail: string) => {
    setEmail(targetEmail);
    setPassword('Pass1234!');
  };

  return (
    <ScrollView contentContainerStyle={[styles.container, { backgroundColor: colors.background }]}>
      {/* Brand Header */}
      <View style={styles.brandHeader}>
        <View style={[styles.brandIcon, { backgroundColor: colors.primary }]}>
          <Ionicons name="flash" size={28} color="#FFFFFF" />
        </View>
        <Text style={[styles.brandTitle, { color: colors.text }]}>
          VOLT<Text style={{ color: colors.primary }}>FLOW</Text>
        </Text>
        <Text style={[styles.brandSub, { color: colors.textMuted }]}>
          Smart Energy Meter · Sri Lanka 230 V / 50 Hz
        </Text>
      </View>

      <MobileCard glow="orange" style={styles.loginCard}>
        <Text style={[styles.cardTitle, { color: colors.text }]}>Mobile Console Login</Text>
        <Text style={[styles.cardSub, { color: colors.textMuted }]}>
          Enter student or engineer credentials to access live outlet telemetry
        </Text>

        {errorMsg && (
          <View style={[styles.errorBox, { backgroundColor: 'rgba(255, 23, 68, 0.15)', borderColor: colors.crimson }]}>
            <Text style={[styles.errorText, { color: colors.crimson }]}>{errorMsg}</Text>
          </View>
        )}

        <View style={styles.inputGroup}>
          <Text style={[styles.inputLabel, { color: colors.textMuted }]}>Email Address</Text>
          <View style={[styles.inputWrapper, { backgroundColor: colors.surfaceElevated, borderColor: colors.border }]}>
            <Ionicons name="mail-outline" size={16} color={colors.textMuted} style={styles.inputIcon} />
            <TextInput
              value={email}
              onChangeText={setEmail}
              placeholder="student@university.ac.lk"
              placeholderTextColor={colors.textMuted}
              keyboardType="email-address"
              autoCapitalize="none"
              style={[styles.input, { color: colors.text }]}
            />
          </View>
        </View>

        <View style={styles.inputGroup}>
          <Text style={[styles.inputLabel, { color: colors.textMuted }]}>Password</Text>
          <View style={[styles.inputWrapper, { backgroundColor: colors.surfaceElevated, borderColor: colors.border }]}>
            <Ionicons name="lock-closed-outline" size={16} color={colors.textMuted} style={styles.inputIcon} />
            <TextInput
              value={password}
              onChangeText={setPassword}
              placeholder="••••••••"
              placeholderTextColor={colors.textMuted}
              secureTextEntry
              style={[styles.input, { color: colors.text }]}
            />
          </View>
        </View>

        <Button
          title={loading ? 'Authenticating...' : 'Sign In Securely'}
          variant="primary"
          onPress={handleLogin}
          loading={loading}
          style={styles.signInBtn}
        />

        {/* Demo Quick Fill Buttons */}
        <View style={styles.demoSection}>
          <Text style={[styles.demoTitle, { color: colors.textMuted }]}>DEMO / MOCK ACCOUNTS (DEV ONLY)</Text>
          <View style={styles.demoRow}>
            <TouchableOpacity
              style={[styles.demoBtn, { backgroundColor: colors.surfaceElevated, borderColor: colors.border }]}
              onPress={() => handleQuickFill('student@university.ac.lk')}
            >
              <Text style={[styles.demoBtnText, { color: colors.primary }]}>Student User</Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={[styles.demoBtn, { backgroundColor: colors.surfaceElevated, borderColor: colors.border }]}
              onPress={() => handleQuickFill('admin@smartmeter.ceb.lk')}
            >
              <Text style={[styles.demoBtnText, { color: colors.emerald }]}>Admin Eng</Text>
            </TouchableOpacity>
          </View>
        </View>

        <TouchableOpacity onPress={() => router.push('/(auth)/register')} style={styles.switchAuthRow}>
          <Text style={[styles.switchAuthText, { color: colors.textMuted }]}>
            Don't have an account? <Text style={{ color: colors.primary, fontWeight: '700' }}>Register</Text>
          </Text>
        </TouchableOpacity>
      </MobileCard>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: {
    flexGrow: 1,
    justifyContent: 'center',
    padding: 20,
  },
  brandHeader: {
    alignItems: 'center',
    marginBottom: 20,
  },
  brandIcon: {
    width: 50,
    height: 50,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 8,
  },
  brandTitle: {
    fontSize: 24,
    fontWeight: '900',
    letterSpacing: 0.5,
  },
  brandSub: {
    fontSize: 11,
    fontFamily: 'monospace',
    marginTop: 2,
  },
  loginCard: {
    padding: 20,
  },
  cardTitle: {
    fontSize: 16,
    fontWeight: '800',
    fontFamily: 'monospace',
  },
  cardSub: {
    fontSize: 11,
    marginTop: 3,
    marginBottom: 14,
  },
  errorBox: {
    padding: 8,
    borderRadius: 8,
    borderWidth: 1,
    marginBottom: 12,
  },
  errorText: {
    fontSize: 11,
    fontFamily: 'monospace',
    fontWeight: '700',
  },
  inputGroup: {
    marginBottom: 12,
  },
  inputLabel: {
    fontSize: 10,
    fontFamily: 'monospace',
    fontWeight: '700',
    marginBottom: 4,
    textTransform: 'uppercase',
  },
  inputWrapper: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: 10,
    borderWidth: 1,
    paddingHorizontal: 10,
    height: 42,
  },
  inputIcon: {
    marginRight: 8,
  },
  input: {
    flex: 1,
    fontSize: 12,
    fontFamily: 'monospace',
  },
  signInBtn: {
    marginTop: 8,
    height: 44,
  },
  demoSection: {
    marginTop: 18,
    paddingTop: 14,
    borderTopWidth: 0.5,
    borderTopColor: '#263044',
  },
  demoTitle: {
    fontSize: 9,
    fontFamily: 'monospace',
    fontWeight: '800',
    textAlign: 'center',
    marginBottom: 8,
    letterSpacing: 0.5,
  },
  demoRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: 8,
  },
  demoBtn: {
    flex: 1,
    paddingVertical: 8,
    borderRadius: 8,
    borderWidth: 1,
    alignItems: 'center',
  },
  demoBtnText: {
    fontSize: 11,
    fontFamily: 'monospace',
    fontWeight: '700',
  },
  switchAuthRow: {
    marginTop: 16,
    alignItems: 'center',
  },
  switchAuthText: {
    fontSize: 11,
  },
});

import React, { useState } from 'react';
import { View, Text, StyleSheet, TextInput, ScrollView, TouchableOpacity } from 'react-native';
import { useRouter } from 'expo-router';
import { useTheme } from '../../context/ThemeContext';
import { useAuth } from '../../context/AuthContext';
import { MobileCard } from '../../components/ui/MobileCard';
import { Button } from '../../components/ui/Button';
import { Ionicons } from '@expo/vector-icons';

export default function RegisterScreen() {
  const { colors } = useTheme();
  const { register } = useAuth();
  const router = useRouter();

  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [role, setRole] = useState<'user' | 'admin'>('user');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const handleRegister = async () => {
    setErrorMsg(null);
    setLoading(true);
    try {
      await register(email, password, fullName, role);
      router.replace('/(tabs)');
    } catch (e: unknown) {
      setErrorMsg(e instanceof Error ? e.message : 'Registration failed');
    } finally {
      setLoading(false);
    }
  };

  return (
    <ScrollView contentContainerStyle={[styles.container, { backgroundColor: colors.background }]}>
      <View style={styles.brandHeader}>
        <Text style={[styles.brandTitle, { color: colors.text }]}>
          Create Profile
        </Text>
        <Text style={[styles.brandSub, { color: colors.textMuted }]}>
          Join the Smart Energy Meter Campus Network
        </Text>
      </View>

      <MobileCard glow="orange" style={styles.card}>
        {errorMsg && (
          <View style={[styles.errorBox, { backgroundColor: 'rgba(255, 23, 68, 0.15)', borderColor: colors.crimson }]}>
            <Text style={[styles.errorText, { color: colors.crimson }]}>{errorMsg}</Text>
          </View>
        )}

        <View style={styles.inputGroup}>
          <Text style={[styles.inputLabel, { color: colors.textMuted }]}>Full Name</Text>
          <View style={[styles.inputWrapper, { backgroundColor: colors.surfaceElevated, borderColor: colors.border }]}>
            <Ionicons name="person-outline" size={16} color={colors.textMuted} style={styles.inputIcon} />
            <TextInput
              value={fullName}
              onChangeText={setFullName}
              placeholder="Kasun Perera"
              placeholderTextColor={colors.textMuted}
              style={[styles.input, { color: colors.text }]}
            />
          </View>
        </View>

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

        <View style={styles.inputGroup}>
          <Text style={[styles.inputLabel, { color: colors.textMuted }]}>Role</Text>
          <View style={styles.roleRow}>
            <TouchableOpacity
              onPress={() => setRole('user')}
              style={[
                styles.roleBtn,
                {
                  backgroundColor: role === 'user' ? 'rgba(255, 102, 0, 0.15)' : colors.surfaceElevated,
                  borderColor: role === 'user' ? colors.primary : colors.border,
                },
              ]}
            >
              <Text style={[styles.roleText, { color: role === 'user' ? colors.primary : colors.textMuted }]}>
                Student
              </Text>
            </TouchableOpacity>

            <TouchableOpacity
              onPress={() => setRole('admin')}
              style={[
                styles.roleBtn,
                {
                  backgroundColor: role === 'admin' ? 'rgba(0, 230, 118, 0.15)' : colors.surfaceElevated,
                  borderColor: role === 'admin' ? colors.emerald : colors.border,
                },
              ]}
            >
              <Text style={[styles.roleText, { color: role === 'admin' ? colors.emerald : colors.textMuted }]}>
                Admin Eng
              </Text>
            </TouchableOpacity>
          </View>
        </View>

        <Button
          title={loading ? 'Creating Account...' : 'Complete Registration'}
          variant="primary"
          onPress={handleRegister}
          loading={loading}
          style={styles.regBtn}
        />

        <TouchableOpacity onPress={() => router.push('/(auth)/login')} style={styles.switchAuthRow}>
          <Text style={[styles.switchAuthText, { color: colors.textMuted }]}>
            Already registered? <Text style={{ color: colors.primary, fontWeight: '700' }}>Sign In</Text>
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
  brandTitle: {
    fontSize: 22,
    fontWeight: '900',
  },
  brandSub: {
    fontSize: 11,
    fontFamily: 'monospace',
    marginTop: 2,
  },
  card: {
    padding: 20,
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
  roleRow: {
    flexDirection: 'row',
    gap: 10,
  },
  roleBtn: {
    flex: 1,
    paddingVertical: 8,
    borderRadius: 8,
    borderWidth: 1,
    alignItems: 'center',
  },
  roleText: {
    fontSize: 11,
    fontFamily: 'monospace',
    fontWeight: '700',
  },
  regBtn: {
    marginTop: 8,
    height: 44,
  },
  switchAuthRow: {
    marginTop: 16,
    alignItems: 'center',
  },
  switchAuthText: {
    fontSize: 11,
  },
});

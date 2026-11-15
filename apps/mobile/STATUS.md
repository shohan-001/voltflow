# Mobile App Status (`apps/mobile`)

Not part of the current demo. Built against the old mock contract (waveform, old auth). Needs migration to Supabase auth and the new API contract before use.

## Known Stale Areas

### Waveform References (Removed Hardware & Contract Capability)
- apps/mobile/src/api/mobileMock.ts
- apps/mobile/src/app/(tabs)/_layout.tsx
- apps/mobile/src/app/(tabs)/waveform.tsx
- apps/mobile/src/components/charts/MobileWaveform.tsx
- apps/mobile/src/context/WebSocketContext.tsx

### Old Register / Login / Auth Shapes (Pre-Supabase & Pre-Claim-Code)
- apps/mobile/src/api/mobileApi.ts
- apps/mobile/src/api/mobileMock.ts
- apps/mobile/src/app/(auth)/login.tsx
- apps/mobile/src/app/(auth)/register.tsx
- apps/mobile/src/context/AuthContext.tsx

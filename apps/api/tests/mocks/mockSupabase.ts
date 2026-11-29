import { vi } from 'vitest';
import { VoltFlowSupabaseClient } from '../../src/lib/supabase';

export interface MockSupabaseStore {
  devices: Map<string, any>;
  deviceSecrets: Map<string, any>;
  deviceMembers: Map<string, any[]>;
  profiles: Map<string, any>;
  authUsers: Map<string, any>;
  deletedUsers: string[];
  readingsRaw: any[];
  relayCommands: Map<string, any>;
  alertEvents: Map<string, any>;
  notificationPrefs: Map<string, any>;
  emailOutbox: Map<string, any>;
  announcements: Map<string, any>;
  rpcResponses: Map<string, any>;
  tableErrors: Map<string, any>;
  tableDelays?: Map<string, number>;
}

export function createMockSupabaseClient(initialStore?: Partial<MockSupabaseStore>) {
  const store: MockSupabaseStore = {
    devices: initialStore?.devices || new Map(),
    deviceSecrets: initialStore?.deviceSecrets || new Map(),
    deviceMembers: initialStore?.deviceMembers || new Map(),
    profiles: initialStore?.profiles || new Map(),
    authUsers: initialStore?.authUsers || new Map(),
    deletedUsers: initialStore?.deletedUsers || [],
    readingsRaw: initialStore?.readingsRaw || [],
    relayCommands: initialStore?.relayCommands || new Map(),
    alertEvents: initialStore?.alertEvents || new Map(),
    notificationPrefs: initialStore?.notificationPrefs || new Map(),
    emailOutbox: initialStore?.emailOutbox || new Map(),
    announcements: initialStore?.announcements || new Map(),
    rpcResponses: initialStore?.rpcResponses || new Map(),
    tableErrors: initialStore?.tableErrors || new Map(),
    tableDelays: initialStore?.tableDelays || new Map(),
  };

  const client = {
    auth: {
      getUser: vi.fn(async (token: string) => {
        if (!token || token === 'invalid-token') {
          return { data: { user: null }, error: { message: 'Invalid token' } };
        }
        const user = store.authUsers.get(token);
        if (user) {
          return { data: { user }, error: null };
        }
        return { data: { user: null }, error: { message: 'User not found' } };
      }),
      admin: {
        createUser: vi.fn(async (params: any) => {
          for (const u of store.authUsers.values()) {
            if (u.email === params.email) {
              return { data: { user: null }, error: { message: 'User already registered' } };
            }
          }
          const id = crypto.randomUUID();
          const user = {
            id,
            email: params.email,
            user_metadata: params.user_metadata || {},
            created_at: new Date().toISOString(),
          };
          store.authUsers.set(id, user);
          store.profiles.set(id, {
            id,
            full_name: params.user_metadata?.full_name || '',
            is_admin: false,
          });
          return { data: { user }, error: null };
        }),
        deleteUser: vi.fn(async (id: string) => {
          store.deletedUsers.push(id);
          store.authUsers.delete(id);
          store.profiles.delete(id);
          return { data: { user: null }, error: null };
        }),
        getUserById: vi.fn(async (id: string) => {
          const direct = store.authUsers.get(id);
          if (direct && direct.id === id) {
            return { data: { user: direct }, error: null };
          }
          for (const u of store.authUsers.values()) {
            if (u.id === id) {
              return { data: { user: u }, error: null };
            }
          }
          return { data: { user: null }, error: { message: 'User not found' } };
        }),
        listUsers: vi.fn(async () => {
          return {
            data: { users: Array.from(store.authUsers.values()) },
            error: null,
          };
        }),
      },
    },

    from: vi.fn((tableName: string) => {
      let filters: Array<{ col: string; val: any; op?: string }> = [];
      let updatePayload: any = null;
      let insertPayload: any = null;
      let isUpsert = false;
      let upsertOpts: any = null;
      let isDelete = false;
      let limitCount: number | null = null;

      const builder: any = {
        select: vi.fn((_fields?: string) => builder),
        insert: vi.fn((data: any) => {
          insertPayload = data;
          return builder;
        }),
        update: vi.fn((data: any) => {
          updatePayload = data;
          return builder;
        }),
        upsert: vi.fn((data: any, options?: any) => {
          isUpsert = true;
          upsertOpts = options;
          insertPayload = data;
          return builder;
        }),
        delete: vi.fn(() => {
          isDelete = true;
          return builder;
        }),
        eq: vi.fn((col: string, val: any) => {
          filters.push({ col, val, op: 'eq' });
          return builder;
        }),
        in: vi.fn((col: string, vals: any[]) => {
          filters.push({ col, val: vals, op: 'in' });
          return builder;
        }),
        is: vi.fn((col: string, val: any) => {
          filters.push({ col, val, op: 'is' });
          return builder;
        }),
        not: vi.fn((col: string, _op: string, val: any) => {
          filters.push({ col, val, op: 'not' });
          return builder;
        }),
        gte: vi.fn((col: string, val: any) => {
          filters.push({ col, val, op: 'gte' });
          return builder;
        }),
        lte: vi.fn((col: string, val: any) => {
          filters.push({ col, val, op: 'lte' });
          return builder;
        }),
        gt: vi.fn((col: string, val: any) => {
          filters.push({ col, val, op: 'gt' });
          return builder;
        }),
        lt: vi.fn((col: string, val: any) => {
          filters.push({ col, val, op: 'lt' });
          return builder;
        }),
        filter: vi.fn((col: string, _op: string, val: any) => {
          filters.push({ col, val, op: 'filter' });
          return builder;
        }),
        order: vi.fn((_col: string, _opts?: any) => builder),
        limit: vi.fn((count: number) => {
          limitCount = count;
          return builder;
        }),
        single: vi.fn(async () => {
          const res = await builder;
          if (res.error) return res;
          return {
            data: Array.isArray(res.data) ? res.data[0] || null : res.data,
            error: null,
          };
        }),
        maybeSingle: vi.fn(async () => {
          const res = await builder;
          if (res.error) return res;
          return {
            data: Array.isArray(res.data) ? res.data[0] || null : res.data,
            error: null,
          };
        }),

        then: (onfulfilled?: any, onrejected?: any) => {
          const execute = () => {
            if (store.tableErrors.has(tableName)) {
              return { data: null, error: store.tableErrors.get(tableName) };
            }

            // Execute table operation
            if (tableName === 'readings_raw') {
              if (insertPayload) {
                const data = Array.isArray(insertPayload) ? insertPayload : [insertPayload];
                if (isUpsert && upsertOpts?.ignoreDuplicates) {
                  for (const row of data) {
                    const exists = store.readingsRaw.some(
                      (r) => r.device_id === row.device_id && r.received_at === row.received_at
                    );
                    if (!exists) {
                      store.readingsRaw.push(row);
                    }
                  }
                } else {
                  for (const row of data) {
                    const exists = store.readingsRaw.some(
                      (r) => r.device_id === row.device_id && r.received_at === row.received_at
                    );
                    if (exists && !isUpsert) {
                      return {
                        data: null,
                        error: {
                          message: 'duplicate key value violates unique constraint "uq_readings_raw_device_received"',
                          code: '23505',
                        },
                      };
                    }
                    if (!exists) {
                      store.readingsRaw.push(row);
                    }
                  }
                }
                return { data: insertPayload, error: null };
              }
              let list = [...store.readingsRaw];
              for (const f of filters) {
                if (f.op === 'eq') {
                  list = list.filter((r) => String(r[f.col]).toLowerCase() === String(f.val).toLowerCase());
                }
              }
              list.sort((a, b) => new Date(b.received_at).getTime() - new Date(a.received_at).getTime());
              if (limitCount !== null) {
                list = list.slice(0, limitCount);
              }
              return { data: list, error: null };
            }

            if (tableName === 'relay_commands') {
              if (insertPayload) {
                const data = Array.isArray(insertPayload) ? insertPayload[0] : insertPayload;
                const id = data.id || crypto.randomUUID();
                const row = {
                  id,
                  device_id: data.device_id,
                  requested_by: data.requested_by,
                  target: data.target,
                  status: data.status || 'requested',
                  created_at: data.created_at || new Date().toISOString(),
                  resolved_at: data.resolved_at || null,
                };
                store.relayCommands.set(id, row);
                return { data: row, error: null };
              }
              if (updatePayload && filters.length > 0) {
                const id = filters.find((f) => f.col === 'id')?.val;
                const existing = store.relayCommands.get(id);
                if (existing) {
                  const updated = { ...existing, ...updatePayload };
                  store.relayCommands.set(id, updated);
                  return { data: updated, error: null };
                }
              }
              let list = Array.from(store.relayCommands.values());
              for (const f of filters) {
                list = list.filter((r) => r[f.col] === f.val);
              }
              list.sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime());
              if (limitCount !== null) {
                list = list.slice(0, limitCount);
              }
              return { data: list, error: null };
            }

            if (tableName === 'alert_events') {
              if (insertPayload) {
                const data = Array.isArray(insertPayload) ? insertPayload[0] : insertPayload;
                const id = data.id || crypto.randomUUID();

                // Partial unique constraint check: device_id + kind where ended_at IS NULL
                if (!data.ended_at) {
                  for (const existing of store.alertEvents.values()) {
                    if (
                      existing.device_id.toLowerCase() === data.device_id.toLowerCase() &&
                      existing.kind === data.kind &&
                      !existing.ended_at &&
                      existing.id !== id
                    ) {
                      return {
                        data: null,
                        error: {
                          message: 'duplicate key value violates unique constraint "idx_alert_events_device_kind_open"',
                          code: '23505',
                        },
                      };
                    }
                  }
                }

                const row = {
                  id,
                  device_id: data.device_id.toLowerCase(),
                  kind: data.kind,
                  severity: data.severity,
                  started_at: data.started_at || new Date().toISOString(),
                  ended_at: data.ended_at || null,
                  peak_value: data.peak_value ?? null,
                  threshold: data.threshold ?? null,
                  message: data.message ?? null,
                  acknowledged_by: data.acknowledged_by || null,
                  acknowledged_at: data.acknowledged_at || null,
                };
                store.alertEvents.set(id, row);
                return { data: row, error: null };
              }

              if (updatePayload && filters.length > 0) {
                const id = filters.find((f) => f.col === 'id')?.val;
                if (id && store.alertEvents.has(id)) {
                  const existing = store.alertEvents.get(id);
                  const updated = { ...existing, ...updatePayload };
                  store.alertEvents.set(id, updated);
                  return { data: updated, error: null };
                }
              }

              let list = Array.from(store.alertEvents.values());
              for (const f of filters) {
                if (f.op === 'eq') {
                  list = list.filter((r) => String(r[f.col]).toLowerCase() === String(f.val).toLowerCase());
                } else if (f.op === 'is') {
                  list = list.filter((r) => r[f.col] === f.val);
                } else if (f.op === 'not') {
                  list = list.filter((r) => r[f.col] !== f.val);
                }
              }

              list.sort((a, b) => new Date(b.started_at).getTime() - new Date(a.started_at).getTime());
              if (limitCount !== null) {
                list = list.slice(0, limitCount);
              }
              return { data: list, error: null };
            }

            if (tableName === 'device_secrets') {
              if (insertPayload || isUpsert) {
                const data = Array.isArray(insertPayload) ? insertPayload[0] : insertPayload;
                store.deviceSecrets.set(data.device_id, data);
                return { data, error: null };
              }
              if (filters.length > 0) {
                const deviceId = filters.find((f) => f.col === 'device_id')?.val;
                const row = store.deviceSecrets.get(deviceId);
                return { data: row ? [row] : [], error: null };
              }
            }

            if (tableName === 'devices') {
              if (insertPayload) {
                const data = Array.isArray(insertPayload) ? insertPayload[0] : insertPayload;
                store.devices.set(data.id, data);
                return { data, error: null };
              }
              if (updatePayload && filters.length > 0) {
                const deviceId = filters.find((f) => f.col === 'id')?.val;
                const existing = store.devices.get(deviceId) || {};
                const updated = { ...existing, ...updatePayload };
                store.devices.set(deviceId, updated);
                return { data: updated, error: null };
              }
              if (isDelete && filters.length > 0) {
                const deviceId = filters.find((f) => f.col === 'id')?.val;
                store.devices.delete(deviceId);
                return { data: null, error: null };
              }
              let list = Array.from(store.devices.values());
              for (const f of filters) {
                if (f.op === 'in') {
                  list = list.filter((d) => Array.isArray(f.val) && f.val.includes(d[f.col]));
                } else {
                  list = list.filter((d) => d[f.col] === f.val);
                }
              }
              return { data: list, error: null };
            }

            if (tableName === 'device_members') {
              if (insertPayload) {
                const data = Array.isArray(insertPayload) ? insertPayload : [insertPayload];
                for (const item of data) {
                  const list = store.deviceMembers.get(item.device_id) || [];
                  list.push(item);
                  store.deviceMembers.set(item.device_id, list);
                }
                return { data: insertPayload, error: null };
              }
              let list: any[] = [];
              for (const members of store.deviceMembers.values()) {
                list.push(...members);
              }
              for (const f of filters) {
                if (f.op === 'in') {
                  list = list.filter((m) => f.val.includes(m[f.col]));
                } else {
                  list = list.filter((m) => m[f.col] === f.val);
                }
              }
              return { data: list, error: null };
            }

            if (tableName === 'profiles') {
              if (filters.length > 0) {
                const id = filters.find((f) => f.col === 'id')?.val;
                if (Array.isArray(id)) {
                  const list = id.map((i) => store.profiles.get(i)).filter(Boolean);
                  return { data: list, error: null };
                }
                const row = store.profiles.get(id);
                return { data: row ? [row] : [], error: null };
              }
              return { data: Array.from(store.profiles.values()), error: null };
            }

            if (tableName === 'notification_prefs') {
              if (insertPayload || isUpsert) {
                const data = Array.isArray(insertPayload) ? insertPayload[0] : insertPayload;
                const existing = store.notificationPrefs.get(data.user_id) || {
                  join_requests: true,
                  membership_decisions: true,
                  alerts_critical: true,
                  alerts_warning: false,
                  offline_alerts: true,
                  announcements: true,
                };
                const merged = { ...existing, ...data };
                store.notificationPrefs.set(data.user_id, merged);
                return { data: merged, error: null };
              }
              if (updatePayload && filters.length > 0) {
                const userId = filters.find((f) => f.col === 'user_id')?.val;
                const existing = store.notificationPrefs.get(userId) || {};
                const updated = { ...existing, ...updatePayload };
                store.notificationPrefs.set(userId, updated);
                return { data: updated, error: null };
              }
              let list = Array.from(store.notificationPrefs.values());
              for (const f of filters) {
                if (f.op === 'eq') list = list.filter((r) => r[f.col] === f.val);
                else if (f.op === 'in') list = list.filter((r) => Array.isArray(f.val) && f.val.includes(r[f.col]));
              }
              return { data: list, error: null };
            }

            if (tableName === 'email_outbox') {
              if (insertPayload) {
                const data = Array.isArray(insertPayload) ? insertPayload : [insertPayload];
                const inserted: any[] = [];
                for (const item of data) {
                  const key = item.dedupe_key || item.dedup_key;
                  if (key) {
                    const existing = Array.from(store.emailOutbox.values()).find(
                      (r) => (r.dedupe_key || r.dedup_key) === key
                    );
                    if (existing) {
                      return {
                        data: null,
                        error: {
                          message: 'duplicate key value violates unique constraint "uq_email_outbox_dedup_key"',
                          code: '23505',
                        },
                      };
                    }
                  }
                  const id = item.id || crypto.randomUUID();
                  const row = {
                    ...item,
                    id,
                    dedupe_key: key,
                    created_at: item.created_at || new Date().toISOString(),
                    status: item.status || 'queued',
                    attempts: item.attempts ?? 0,
                  };
                  store.emailOutbox.set(id, row);
                  inserted.push(row);
                }
                return { data: Array.isArray(insertPayload) ? inserted : inserted[0], error: null };
              }
              if (updatePayload && filters.length > 0) {
                const id = filters.find((f) => f.col === 'id')?.val;
                if (id) {
                  const existing = store.emailOutbox.get(id);
                  if (existing) {
                    const updated = { ...existing, ...updatePayload };
                    store.emailOutbox.set(id, updated);
                    return { data: updated, error: null };
                  }
                }
                for (const [idKey, item] of store.emailOutbox.entries()) {
                  let matches = true;
                  for (const f of filters) {
                    if (f.op === 'eq' && item[f.col] !== f.val) matches = false;
                  }
                  if (matches) {
                    const updated = { ...item, ...updatePayload };
                    store.emailOutbox.set(idKey, updated);
                  }
                }
                return { data: updatePayload, error: null };
              }
              let list = Array.from(store.emailOutbox.values());
              for (const f of filters) {
                if (f.col === 'payload->>announcementId') {
                  list = list.filter((r) => r.payload?.announcementId === f.val);
                } else if (f.op === 'eq') list = list.filter((r) => r[f.col] === f.val);
                else if (f.op === 'in') list = list.filter((r) => f.val.includes(r[f.col]));
                else if (f.op === 'gte') list = list.filter((r) => r[f.col] >= f.val);
                else if (f.op === 'lte') list = list.filter((r) => r[f.col] <= f.val);
                else if (f.op === 'is') list = list.filter((r) => r[f.col] === f.val);
                else if (f.op === 'not') list = list.filter((r) => r[f.col] !== f.val);
              }
              if (limitCount !== null) {
                list = list.slice(0, limitCount);
              }
              return { data: list, error: null };
            }

            if (tableName === 'announcements') {
              if (insertPayload) {
                const data = Array.isArray(insertPayload) ? insertPayload[0] : insertPayload;
                const id = data.id || crypto.randomUUID();
                const row = {
                  ...data,
                  id,
                  created_at: data.created_at || new Date().toISOString(),
                };
                store.announcements.set(id, row);
                return { data: row, error: null };
              }
              let list = Array.from(store.announcements.values());
              for (const f of filters) {
                if (f.op === 'eq') list = list.filter((r) => r[f.col] === f.val);
              }
              list.sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime());
              if (limitCount !== null) {
                list = list.slice(0, limitCount);
              }
              return { data: list, error: null };
            }

            return { data: [], error: null };
          };

          if (store.tableDelays?.has(tableName)) {
            const delay = store.tableDelays.get(tableName)!;
            return new Promise((resolve) => setTimeout(resolve, delay))
              .then(execute)
              .then(onfulfilled, onrejected);
          }

          return Promise.resolve().then(execute).then(onfulfilled, onrejected);
        },
        catch: (onrejected: any) => {
          return builder.then(null, onrejected);
        },
      };

      return builder;
    }),

    rpc: vi.fn(async (fnName: string, params: any) => {
      const custom = store.rpcResponses.get(fnName);
      if (custom !== undefined) {
        if (typeof custom === 'function') {
          return custom(params);
        }
        if (fnName === 'set_max_members' && custom === 'UPDATED' && params?.p_device && params?.p_max !== undefined) {
          const dev = store.devices.get(params.p_device);
          if (dev) {
            dev.max_members = params.p_max;
          }
        }
        return { data: custom, error: null };
      }

      // Default mock responses
      if (fnName === 'rollup_and_purge_readings') return { data: null, error: null };
      if (fnName === 'join_device') return { data: 'OWNER_CREATED', error: null };
      if (fnName === 'approve_member') return { data: 'APPROVED', error: null };
      if (fnName === 'reject_member') return { data: 'REJECTED', error: null };
      if (fnName === 'remove_member') return { data: 'REMOVED', error: null };
      if (fnName === 'set_max_members') {
        if (params?.p_device && params?.p_max !== undefined) {
          const dev = store.devices.get(params.p_device);
          if (dev) {
            dev.max_members = params.p_max;
          }
        }
        return { data: 'UPDATED', error: null };
      }

      return { data: null, error: { message: `Unknown RPC function ${fnName}` } };
    }),
  } as unknown as VoltFlowSupabaseClient;

  return { client, store };
}

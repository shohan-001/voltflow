import { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useDevice } from '../context/DeviceContext';
import { api, DeviceMember } from '../lib/api';

export function usePendingOwnerRequests() {
  const { approvedDevices } = useDevice();
  const [isTabVisible, setIsTabVisible] = useState<boolean>(() =>
    typeof document !== 'undefined' ? document.visibilityState === 'visible' : true
  );

  useEffect(() => {
    const handleVisibilityChange = () => {
      setIsTabVisible(document.visibilityState === 'visible');
    };
    document.addEventListener('visibilitychange', handleVisibilityChange);
    return () => document.removeEventListener('visibilitychange', handleVisibilityChange);
  }, []);

  // Filter owned devices only
  const ownedDevices = approvedDevices.filter((d) => d.memberRole === 'owner');
  const ownedDeviceIds = ownedDevices.map((d) => d.deviceId);

  const { data: pendingCount = 0 } = useQuery({
    queryKey: ['pending-requests-count', ownedDeviceIds],
    queryFn: async () => {
      if (ownedDeviceIds.length === 0) return 0;
      let totalPending = 0;
      for (const devId of ownedDeviceIds) {
        try {
          const members = await api.devices.listMembers(devId);
          if (Array.isArray(members)) {
            totalPending += members.filter((m: DeviceMember) => m.status === 'pending').length;
          }
        } catch {
          // If error (e.g. offline/network), ignore gracefully
        }
      }
      return totalPending;
    },
    enabled: ownedDeviceIds.length > 0 && isTabVisible,
    refetchInterval: isTabVisible ? 30000 : false,
    refetchIntervalInBackground: false,
  });

  return pendingCount;
}

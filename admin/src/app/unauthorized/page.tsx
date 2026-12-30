'use client';

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { useAdminAuth, getAdminRoleHomePath } from '../../context/AdminAuthContext';
import { AdminPageSkeleton } from '../../components/AdminPageSkeleton';

export default function UnauthorizedPage() {
  const router = useRouter();
  const { adminUser, role, isUnauthorized, loading, signOut } = useAdminAuth();

  useEffect(() => {
    if (loading) return;
    if (!adminUser) {
      router.replace('/login');
      return;
    }
    if (isUnauthorized) {
      void signOut().finally(() => {
        router.replace('/login?unauthorized=1');
      });
      return;
    }
    router.replace(getAdminRoleHomePath(role));
  }, [adminUser, role, isUnauthorized, loading, router, signOut]);

  return <AdminPageSkeleton variant="dashboard" />;
}

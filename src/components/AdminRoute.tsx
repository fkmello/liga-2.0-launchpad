import { Navigate } from 'react-router-dom';
import { useAuth } from '@/contexts/AuthContext';
import AdminMfaGate from '@/components/AdminMfaGate';

const AdminRoute = ({ children }: { children: React.ReactNode }) => {
  const { isAdmin, loading, adminLoading } = useAuth();

  if (loading || adminLoading) return null;
  if (!isAdmin) return <Navigate to="/dashboard" replace />;

  return <AdminMfaGate>{children}</AdminMfaGate>;
};

export default AdminRoute;

import React from 'react';
import { Navigate, Outlet } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { Card } from '../ui/Card';
import { Button } from '../ui/Button';
import { ShieldAlert } from 'lucide-react';
import { useNavigate } from 'react-router-dom';

export function AdminRoute() {
  const { isAuthenticated, isAdmin, isLoading } = useAuth();
  const navigate = useNavigate();

  if (isLoading) {
    return null;
  }

  if (!isAuthenticated) {
    return <Navigate to="/login" replace />;
  }

  if (!isAdmin) {
    return (
      <div className="p-8 max-w-lg mx-auto flex items-center justify-center min-h-[60vh]">
        <Card className="text-center p-8 space-y-4 border-crimson-alert/30">
          <div className="h-12 w-12 rounded-full bg-crimson-alert/15 text-crimson-alert flex items-center justify-center mx-auto">
            <ShieldAlert className="h-6 w-6" />
          </div>
          <h2 className="text-lg font-bold text-foreground">Access Restricted</h2>
          <p className="text-xs text-muted-foreground">
            This administration section is restricted to campus network administrators and faculty engineers.
          </p>
          <Button variant="primary" size="sm" onClick={() => navigate('/')}>
            Return to Dashboard
          </Button>
        </Card>
      </div>
    );
  }

  return <Outlet />;
}

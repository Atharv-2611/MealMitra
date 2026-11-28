import React from 'react';
import { Navigate, useLocation } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';

export const ProtectedRoute = ({ children, allowedRole }) => {
  const {
    user,
    role,
    isAuthenticated,
    isProfileComplete,
    needsProfileRegistration,
    loading,
    authLoading
  } = useAuth();
  const location = useLocation();

  // 1. Loading & Session Restoration State
  // While AuthContext is restoring the Firebase session, display a loading spinner
  // to avoid briefly exposing protected content before authentication and role verification finish.
  if (loading || authLoading) {
    return (
      <div className="min-h-[70vh] flex items-center justify-center bg-[#f6f9fc]">
        <div className="flex flex-col items-center gap-3">
          <div className="w-8 h-8 border-2 border-[#533afd] border-t-transparent rounded-full animate-spin" />
          <p className="text-xs text-[#64748d] font-medium tracking-wide">
            Verifying security credentials...
          </p>
        </div>
      </div>
    );
  }

  // 2. Incomplete Profile Protection
  // Firebase-authenticated users with incomplete profiles (needsProfileRegistration) must not access
  // either dashboard. Redirect them to the profile completion flow on /login preserving their location.
  if (needsProfileRegistration || (user && user.needsRegistration) || (user && !isProfileComplete)) {
    return (
      <Navigate
        to="/login"
        state={{ from: location, needsProfileRegistration: true }}
        replace
      />
    );
  }

  // 3. Authentication Protection
  // Unauthenticated users must not access restaurant or shelter protected pages.
  // Redirect unauthenticated users to the login page, preserving the requested destination.
  if (!isAuthenticated || !user) {
    return <Navigate to="/login" state={{ from: location }} replace />;
  }

  // 4. Role-Based Protection
  // Restaurant users can access only restaurant routes. Shelter users can access only shelter routes.
  // Role comes from the authenticated MongoDB profile. If an account attempts to access another role's
  // route, redirect them to their own authorized dashboard.
  if (allowedRole && role !== allowedRole) {
    const redirectPath =
      role === 'restaurant'
        ? '/restaurant/dashboard'
        : role === 'shelter'
        ? '/shelter/dashboard'
        : '/login';
    return <Navigate to={redirectPath} replace />;
  }

  // 5. Authorized Access
  return children;
};

export default ProtectedRoute;

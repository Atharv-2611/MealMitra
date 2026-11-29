import React, { useState, useEffect } from 'react';
import { useAuth } from '../../context/AuthContext';
import { auth } from '../../config/firebase';
import {
  updatePassword,
  reauthenticateWithCredential,
  EmailAuthProvider
} from 'firebase/auth';
import { updateNotificationPreferences, getMe } from '../../services/api';
import { Button } from '../../components/common/Button';
import {
  Lock,
  Bell,
  ShieldCheck,
  CheckCircle2,
  AlertCircle
} from 'lucide-react';

export const SettingsPage = () => {
  const { user } = useAuth();

  const [passwordState, setPasswordState] = useState({
    currentPassword: '',
    newPassword: '',
    confirmPassword: ''
  });

  const [notifications, setNotifications] = useState({
    emailAlerts: true,
    smsAlerts: true,
    expiryWarnings: true,
    weeklyReport: false
  });

  const [passwordSuccess, setPasswordSuccess] = useState(false);
  const [passwordError, setPasswordError] = useState('');
  const [passwordLoading, setPasswordLoading] = useState(false);

  const [prefSuccess, setPrefSuccess] = useState(false);
  const [prefError, setPrefError] = useState('');
  const [prefLoading, setPrefLoading] = useState(false);

  // Determine if the authenticated user is using Google Single Sign-On
  const isGoogleUser =
    auth?.currentUser?.providerData?.some((p) => p.providerId === 'google.com') ||
    user?.provider === 'google.com';

  // Synchronize saved preferences on mount
  useEffect(() => {
    if (user?.notificationPreferences) {
      setNotifications((prev) => ({
        ...prev,
        ...user.notificationPreferences
      }));
    } else if (user?.id) {
      getMe()
        .then((profile) => {
          if (profile?.notificationPreferences) {
            setNotifications((prev) => ({
              ...prev,
              ...profile.notificationPreferences
            }));
          }
        })
        .catch(() => {});
    }
  }, [user]);

  const handlePasswordSubmit = async (e) => {
    e.preventDefault();
    setPasswordError('');
    setPasswordSuccess(false);

    if (passwordState.newPassword !== passwordState.confirmPassword) {
      setPasswordError('New passwords do not match.');
      return;
    }

    if (passwordState.newPassword.length < 6) {
      setPasswordError('New password must be at least 6 characters long.');
      return;
    }

    if (!passwordState.currentPassword) {
      setPasswordError('Please enter your current password to confirm.');
      return;
    }

    setPasswordLoading(true);
    try {
      const currentUser = auth.currentUser;
      if (!currentUser || !currentUser.email) {
        throw new Error('Your session expired. Please log in again.');
      }

      // Re-authenticate user with current password
      const credential = EmailAuthProvider.credential(currentUser.email, passwordState.currentPassword);
      await reauthenticateWithCredential(currentUser, credential);

      // Update password
      await updatePassword(currentUser, passwordState.newPassword);

      setPasswordSuccess(true);
      setPasswordState({ currentPassword: '', newPassword: '', confirmPassword: '' });
      setTimeout(() => setPasswordSuccess(false), 5000);
    } catch (err) {
      console.error('Password update failure:', err);
      let message = 'Failed to update password. Please check your credentials.';
      if (err.code === 'auth/wrong-password' || err.code === 'auth/invalid-credential') {
        message = 'The current password you entered is incorrect.';
      } else if (err.code === 'auth/weak-password') {
        message = 'The new password is too weak. Please use at least 6 characters.';
      } else if (err.code === 'auth/requires-recent-login') {
        message = 'This action requires recent authentication. Please sign out and sign back in.';
      } else if (err.message) {
        message = err.message;
      }
      setPasswordError(message);
    } finally {
      setPasswordLoading(false);
    }
  };

  const handlePrefSave = async () => {
    setPrefLoading(true);
    setPrefError('');
    setPrefSuccess(false);
    try {
      if (user?.id) {
        await updateNotificationPreferences(user.id, notifications);
      }
      setPrefSuccess(true);
      setTimeout(() => setPrefSuccess(false), 4000);
    } catch (err) {
      console.error('Error saving notification preferences:', err);
      setPrefError('Failed to save preferences to your profile. Please try again.');
    } finally {
      setPrefLoading(false);
    }
  };

  return (
    <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-8 md:py-10 space-y-8">
      {/* Header */}
      <div className="pb-6 border-b border-[#e3e8ee]">
        <h1 className="text-2xl sm:text-3xl font-light text-[#0d253d] tracking-tight">
          Account Settings & Security
        </h1>
        <p className="text-xs sm:text-sm text-[#64748d] mt-1 font-light">
          Manage your account credentials, alert preferences, and safety protocol verifications.
        </p>
      </div>

      {/* 1. Change Password */}
      <div className="bg-white border border-[#e3e8ee] rounded-xl p-6 sm:p-8 shadow-stripe-1">
        <h3 className="text-sm font-semibold text-[#0d253d] uppercase tracking-wider mb-2 flex items-center gap-2">
          <Lock className="w-4 h-4 text-[#533afd]" />
          <span>Security & Password</span>
        </h3>
        <p className="text-xs text-[#64748d] mb-6 font-light">
          Ensure your account uses a secure password to protect donation management access.
        </p>

        {passwordSuccess && (
          <div className="mb-5 p-3 rounded-md bg-emerald-50 border border-emerald-200 text-xs text-emerald-800 flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
            <span>Password updated successfully!</span>
          </div>
        )}

        {passwordError && (
          <div className="mb-5 p-3 rounded-md bg-rose-50 border border-rose-200 text-xs text-rose-700 flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{passwordError}</span>
          </div>
        )}

        {isGoogleUser ? (
          <div className="p-4 rounded-xl bg-[#eef0ff] border border-[#b9b9f9]/60 flex items-start gap-3.5 max-w-lg">
            <div className="w-8 h-8 rounded-full bg-white text-[#533afd] flex items-center justify-center shrink-0 shadow-2xs mt-0.5">
              <ShieldCheck className="w-4 h-4" />
            </div>
            <div>
              <p className="text-xs font-semibold text-[#0d253d]">
                Google Single Sign-On Active
              </p>
              <p className="text-xs text-[#64748d] mt-1 font-light leading-relaxed">
                Your account is authenticated via Google. Password updates, multi-factor verification, and account recovery are securely managed directly through your Google Account settings.
              </p>
            </div>
          </div>
        ) : (
          <form onSubmit={handlePasswordSubmit} className="space-y-4 max-w-lg">
            <div>
              <label className="block text-xs font-medium text-[#0d253d] mb-1">
                Current Password
              </label>
              <input
                type="password"
                required
                value={passwordState.currentPassword}
                onChange={(e) => setPasswordState({ ...passwordState, currentPassword: e.target.value })}
                placeholder="••••••••"
                className="w-full bg-white text-[#0d253d] border border-[#a8c3de] rounded-md px-3 py-2 text-sm focus:outline-none focus:border-[#533afd] focus:ring-1 focus:ring-[#533afd] transition-all"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium text-[#0d253d] mb-1">
                  New Password
                </label>
                <input
                  type="password"
                  required
                  value={passwordState.newPassword}
                  onChange={(e) => setPasswordState({ ...passwordState, newPassword: e.target.value })}
                  placeholder="Min 6 characters"
                  className="w-full bg-white text-[#0d253d] border border-[#a8c3de] rounded-md px-3 py-2 text-sm focus:outline-none focus:border-[#533afd] focus:ring-1 focus:ring-[#533afd] transition-all"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-[#0d253d] mb-1">
                  Confirm New Password
                </label>
                <input
                  type="password"
                  required
                  value={passwordState.confirmPassword}
                  onChange={(e) => setPasswordState({ ...passwordState, confirmPassword: e.target.value })}
                  placeholder="Re-enter password"
                  className="w-full bg-white text-[#0d253d] border border-[#a8c3de] rounded-md px-3 py-2 text-sm focus:outline-none focus:border-[#533afd] focus:ring-1 focus:ring-[#533afd] transition-all"
                />
              </div>
            </div>

            <div className="pt-2">
              <Button type="submit" variant="primary" size="sm" disabled={passwordLoading} spark>
                {passwordLoading ? 'Updating Password...' : 'Update Password'}
              </Button>
            </div>
          </form>
        )}
      </div>

      {/* 2. Notification Preferences */}
      <div className="bg-white border border-[#e3e8ee] rounded-xl p-6 sm:p-8 shadow-stripe-1">
        <h3 className="text-sm font-semibold text-[#0d253d] uppercase tracking-wider mb-2 flex items-center gap-2">
          <Bell className="w-4 h-4 text-[#533afd]" />
          <span>Notification & Dispatch Alerts</span>
        </h3>
        <p className="text-xs text-[#64748d] mb-6 font-light">
          Choose how you receive immediate notifications when food is claimed or listed in your area.
        </p>

        {prefSuccess && (
          <div className="mb-5 p-3 rounded-md bg-emerald-50 border border-emerald-200 text-xs text-emerald-800 flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
            <span>Alert preferences saved successfully to your profile!</span>
          </div>
        )}

        {prefError && (
          <div className="mb-5 p-3 rounded-md bg-rose-50 border border-rose-200 text-xs text-rose-700 flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{prefError}</span>
          </div>
        )}

        <div className="space-y-4 max-w-lg">
          <label className="flex items-center justify-between p-3 rounded-lg border border-[#e3e8ee] hover:bg-[#f6f9fc] cursor-pointer">
            <div>
              <p className="text-xs font-medium text-[#0d253d]">Immediate Email Dispatch Notices</p>
              <p className="text-[11px] text-[#64748d]">Sent as soon as a shelter reserves your food batch</p>
            </div>
            <input
              type="checkbox"
              checked={notifications.emailAlerts}
              onChange={(e) => setNotifications({ ...notifications, emailAlerts: e.target.checked })}
              className="h-4 w-4 rounded border-gray-300 text-[#533afd] focus:ring-[#533afd]"
            />
          </label>

          <label className="flex items-center justify-between p-3 rounded-lg border border-[#e3e8ee] hover:bg-[#f6f9fc] cursor-pointer">
            <div>
              <p className="text-xs font-medium text-[#0d253d]">SMS Urgency Alerts</p>
              <p className="text-[11px] text-[#64748d]">Direct SMS to driver or kitchen supervisor phone</p>
            </div>
            <input
              type="checkbox"
              checked={notifications.smsAlerts}
              onChange={(e) => setNotifications({ ...notifications, smsAlerts: e.target.checked })}
              className="h-4 w-4 rounded border-gray-300 text-[#533afd] focus:ring-[#533afd]"
            />
          </label>

          <label className="flex items-center justify-between p-3 rounded-lg border border-[#e3e8ee] hover:bg-[#f6f9fc] cursor-pointer">
            <div>
              <p className="text-xs font-medium text-[#0d253d]">Expiry Countdown Reminders</p>
              <p className="text-[11px] text-[#64748d]">Notifies 2 hours before donation window closes</p>
            </div>
            <input
              type="checkbox"
              checked={notifications.expiryWarnings}
              onChange={(e) => setNotifications({ ...notifications, expiryWarnings: e.target.checked })}
              className="h-4 w-4 rounded border-gray-300 text-[#533afd] focus:ring-[#533afd]"
            />
          </label>

          <div className="pt-2">
            <Button
              type="button"
              variant="secondary"
              size="sm"
              disabled={prefLoading}
              onClick={handlePrefSave}
            >
              {prefLoading ? 'Saving Preferences...' : 'Save Alert Preferences'}
            </Button>
          </div>

          <p className="text-[11px] text-[#64748d] font-light mt-3 leading-relaxed">
            * Notification preferences are saved to your verified profile. Urgent dispatch alerts will route through connected email/SMS delivery gateways once configured in your region.
          </p>
        </div>
      </div>

      {/* 3. Safety Standard Acknowledgment */}
      <div className="bg-[#f5e9d4]/30 border border-[#e3e8ee] rounded-xl p-6 sm:p-8 flex items-start gap-4">
        <div className="w-10 h-10 rounded-full bg-[#f5e9d4] text-[#9b6829] flex items-center justify-center shrink-0 mt-0.5">
          <ShieldCheck className="w-5 h-5" />
        </div>
        <div>
          <h4 className="text-sm font-medium text-[#0d253d]">
            FSSAI Surplus Food Recovery Standard
          </h4>
          <p className="text-xs text-[#64748d] mt-1 font-light leading-relaxed">
            All registered organizations on MealMitra operate under the Food Safety and Standards (Recovery & Distribution of Surplus Food) Regulations. Donors are shielded from liability when food is provided in good faith and unexpired condition.
          </p>
        </div>
      </div>
    </div>
  );
};

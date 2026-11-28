import React, { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { Button } from '../../components/common/Button';
import { UtensilsCrossed, Building2, Heart, AlertCircle, CheckCircle2 } from 'lucide-react';

export const RegisterPage = () => {
  const { register, loginWithGoogle, logout, loading } = useAuth();
  const navigate = useNavigate();

  const [role, setRole] = useState('restaurant'); // 'restaurant' | 'shelter'
  const [isGoogleRegistration, setIsGoogleRegistration] = useState(false);
  const [googleUser, setGoogleUser] = useState(null);

  const [formData, setFormData] = useState({
    name: '',
    email: '',
    password: '',
    confirmPassword: '',
    phone: '',
    organizationName: '',
    address: '',
    fssaiLicense: '',
    ngoRegistration: '',
    beneficiaryCount: ''
  });

  const [error, setError] = useState('');

  const formatAuthError = (err) => {
    if (!err) return 'An unexpected error occurred. Please try again.';
    const code = err.code || err.response?.data?.detail?.code;
    const message = err.response?.data?.detail?.message || err.response?.data?.detail || err.message;

    switch (code) {
      case 'auth/email-already-in-use':
        return 'An account with this email address already exists. Please sign in instead.';
      case 'auth/invalid-email':
        return 'Please enter a valid email address.';
      case 'auth/weak-password':
        return 'Password must be at least 6 characters long.';
      case 'auth/too-many-requests':
        return 'Registration temporarily throttled due to multiple attempts. Please try again in a few minutes.';
      case 'auth/network-request-failed':
        return 'Network connection failed. Please check your internet connection.';
      default:
        if (typeof message === 'string') return message;
        return 'Registration failed. Please verify your details and try again.';
    }
  };

  const handleChange = (e) => {
    setFormData({ ...formData, [e.target.name]: e.target.value });
  };

  const handleGoogleSignUp = async () => {
    setError('');
    try {
      const result = await loginWithGoogle();
      if (result.needsRegistration) {
        // Authenticated with Google; switch to profile details completion
        setIsGoogleRegistration(true);
        setGoogleUser(result.user);
        setFormData((prev) => ({
          ...prev,
          name: result.user?.displayName || prev.name || '',
          email: result.user?.email || prev.email || ''
        }));
      } else {
        // User already has a registered MealMitra account
        const destination =
          result.user.role === 'restaurant'
            ? '/restaurant/dashboard'
            : '/shelter/dashboard';
        navigate(destination, { replace: true });
      }
    } catch (err) {
      if (err.code === 'auth/popup-closed-by-user') {
        return; // User closed popup
      }
      setError(formatAuthError(err));
    }
  };

  const handleCancelGoogle = async () => {
    await logout();
    setIsGoogleRegistration(false);
    setGoogleUser(null);
    setError('');
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');

    // Validation
    if (!formData.name.trim() || formData.name.trim().length < 2) {
      setError('Representative full name must be at least 2 characters.');
      return;
    }

    if (!formData.organizationName.trim() || formData.organizationName.trim().length < 2) {
      setError('Organization name must be at least 2 characters.');
      return;
    }

    if (!formData.phone.trim() || formData.phone.trim().length < 8) {
      setError('Please provide a valid contact telephone/mobile number (minimum 8 digits).');
      return;
    }

    if (!formData.address.trim() || formData.address.trim().length < 5) {
      setError('Please enter a full physical street address (minimum 5 characters).');
      return;
    }

    // Password validation only for email/password registration
    if (!isGoogleRegistration) {
      if (formData.password !== formData.confirmPassword) {
        setError('Passwords do not match.');
        return;
      }

      if (formData.password.length < 6) {
        setError('Password must be at least 6 characters long.');
        return;
      }
    }

    try {
      const payload = {
        role,
        name: formData.name.trim(),
        organizationName: formData.organizationName.trim(),
        phone: formData.phone.trim(),
        address: formData.address.trim(),
        email: isGoogleRegistration ? (googleUser?.email || formData.email) : formData.email,
        password: formData.password,
        fssaiLicense: role === 'restaurant' && formData.fssaiLicense ? formData.fssaiLicense.trim() : null,
        ngoRegistration: role === 'shelter' && formData.ngoRegistration ? formData.ngoRegistration.trim() : null,
        beneficiaryCount: role === 'shelter' && formData.beneficiaryCount ? formData.beneficiaryCount.trim() : null
      };

      const newUser = await register(payload);
      if (newUser.role === 'restaurant') {
        navigate('/restaurant/dashboard');
      } else {
        navigate('/shelter/dashboard');
      }
    } catch (err) {
      setError(formatAuthError(err));
    }
  };

  return (
    <div className="min-h-[85vh] py-12 px-4 sm:px-6 lg:px-8 bg-[#f6f9fc]">
      <div className="max-w-xl mx-auto space-y-6">
        {/* Header */}
        <div className="text-center">
          <div className="inline-flex items-center justify-center w-12 h-12 rounded-full bg-[#533afd] text-white shadow-sm mb-3">
            <UtensilsCrossed className="w-6 h-6" />
          </div>
          <h2 className="text-2xl sm:text-3xl font-light text-[#0d253d] tracking-tight">
            {isGoogleRegistration ? 'Complete Organization Profile' : 'Create a MealMitra Account'}
          </h2>
          <p className="mt-1 text-xs sm:text-sm text-[#64748d] font-light">
            {isGoogleRegistration
              ? `Signed in with Google as ${googleUser?.email}. Complete your registration details.`
              : 'Join the verified network to donate surplus food or feed vulnerable communities.'}
          </p>
        </div>

        {/* Card Container */}
        <div className="bg-white border border-[#e3e8ee] rounded-xl p-6 sm:p-8 shadow-stripe-1">
          {/* Google Verified Banner */}
          {isGoogleRegistration && (
            <div className="mb-5 p-3 rounded-lg bg-[#eef0ff] border border-[#b9b9f9] text-xs text-[#533afd] flex items-center justify-between">
              <div className="flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 shrink-0" />
                <span>Google account verified. Select your role and fill details.</span>
              </div>
              <button
                type="button"
                onClick={handleCancelGoogle}
                className="text-xs font-medium text-[#64748d] hover:text-[#0d253d] underline cursor-pointer"
              >
                Change
              </button>
            </div>
          )}

          {error && (
            <div className="mb-5 p-3 rounded-md bg-rose-50 border border-rose-200 text-xs text-rose-700 flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          {/* Google Sign Up Button (Only visible if not already in Google mode) */}
          {!isGoogleRegistration && (
            <>
              <div className="mb-5">
                <button
                  type="button"
                  onClick={handleGoogleSignUp}
                  disabled={loading}
                  className="w-full flex items-center justify-center gap-3 px-4 py-2.5 border border-[#e3e8ee] rounded-md text-sm font-medium text-[#0d253d] bg-white hover:bg-[#f6f9fc] hover:border-[#a8c3de] shadow-xs transition-all cursor-pointer disabled:opacity-50"
                >
                  <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24">
                    <path
                      fill="#4285F4"
                      d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
                    />
                    <path
                      fill="#34A853"
                      d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
                    />
                    <path
                      fill="#FBBC05"
                      d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.06H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.94l2.85-2.22.81-.63z"
                    />
                    <path
                      fill="#EA4335"
                      d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.06l3.66 2.84c.87-2.6 3.3-4.52 6.16-4.52z"
                    />
                  </svg>
                  <span>Register with Google</span>
                </button>
              </div>

              {/* Divider */}
              <div className="relative my-5">
                <div className="absolute inset-0 flex items-center">
                  <div className="w-full border-t border-[#e3e8ee]" />
                </div>
                <div className="relative flex justify-center text-xs">
                  <span className="px-2.5 bg-white text-[#64748d]">or register with email and password</span>
                </div>
              </div>
            </>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            {/* Account Type Selection */}
            <div>
              <label className="block text-xs font-medium text-[#0d253d] mb-1.5">
                I am registering as: *
              </label>
              <div className="grid grid-cols-2 p-1 bg-[#f6f9fc] border border-[#e3e8ee] rounded-full">
                <button
                  type="button"
                  data-testid="register-role-restaurant"
                  onClick={() => setRole('restaurant')}
                  className={`py-2 text-xs font-medium rounded-full flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
                    role === 'restaurant'
                      ? 'bg-white text-[#533afd] shadow-xs'
                      : 'text-[#64748d] hover:text-[#0d253d]'
                  }`}
                >
                  <Building2 className="w-3.5 h-3.5" />
                  <span>Restaurant / Kitchen</span>
                </button>
                <button
                  type="button"
                  data-testid="register-role-shelter"
                  onClick={() => setRole('shelter')}
                  className={`py-2 text-xs font-medium rounded-full flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
                    role === 'shelter'
                      ? 'bg-white text-[#533afd] shadow-xs'
                      : 'text-[#64748d] hover:text-[#0d253d]'
                  }`}
                >
                  <Heart className="w-3.5 h-3.5" />
                  <span>Shelter / Relief NGO</span>
                </button>
              </div>
            </div>

            {/* Basic Info */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium text-[#0d253d] mb-1">
                  Representative Full Name *
                </label>
                <input
                  type="text"
                  name="name"
                  required
                  data-testid="register-name"
                  value={formData.name}
                  onChange={handleChange}
                  placeholder="e.g. Vikram Sethi"
                  className="w-full bg-white text-[#0d253d] border border-[#a8c3de] rounded-md px-3 py-2 text-sm focus:outline-none focus:border-[#533afd] focus:ring-1 focus:ring-[#533afd] transition-all"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-[#0d253d] mb-1">
                  Official Email Address *
                </label>
                <input
                  type="email"
                  name="email"
                  required
                  data-testid="register-email"
                  disabled={isGoogleRegistration}
                  value={formData.email}
                  onChange={handleChange}
                  placeholder="contact@entity.org"
                  className={`w-full text-[#0d253d] border border-[#a8c3de] rounded-md px-3 py-2 text-sm focus:outline-none focus:border-[#533afd] focus:ring-1 focus:ring-[#533afd] transition-all ${
                    isGoogleRegistration ? 'bg-[#f6f9fc] cursor-not-allowed text-[#64748d]' : 'bg-white'
                  }`}
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium text-[#0d253d] mb-1">
                  Organization / Brand Name *
                </label>
                <input
                  type="text"
                  name="organizationName"
                  required
                  data-testid="register-org"
                  value={formData.organizationName}
                  onChange={handleChange}
                  placeholder={
                    role === 'restaurant'
                      ? 'e.g. The Royal Kitchen Caterers'
                      : 'e.g. Anandam Food Relief Trust'
                  }
                  className="w-full bg-white text-[#0d253d] border border-[#a8c3de] rounded-md px-3 py-2 text-sm focus:outline-none focus:border-[#533afd] focus:ring-1 focus:ring-[#533afd] transition-all"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-[#0d253d] mb-1">
                  Phone / Mobile Number *
                </label>
                <input
                  type="tel"
                  name="phone"
                  required
                  data-testid="register-phone"
                  value={formData.phone}
                  onChange={handleChange}
                  placeholder="+91 98200 00000"
                  className="w-full bg-white text-[#0d253d] border border-[#a8c3de] rounded-md px-3 py-2 text-sm focus:outline-none focus:border-[#533afd] focus:ring-1 focus:ring-[#533afd] transition-all"
                />
              </div>
            </div>

            {/* Role Specific Fields */}
            {role === 'restaurant' ? (
              <div>
                <label className="block text-xs font-medium text-[#0d253d] mb-1">
                  FSSAI Food License Number (Optional / Recommended)
                </label>
                <input
                  type="text"
                  name="fssaiLicense"
                  value={formData.fssaiLicense}
                  onChange={handleChange}
                  placeholder="14-digit FSSAI registration number"
                  className="w-full bg-white text-[#0d253d] border border-[#a8c3de] rounded-md px-3 py-2 text-sm focus:outline-none focus:border-[#533afd] focus:ring-1 focus:ring-[#533afd] transition-all"
                />
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-[#0d253d] mb-1">
                    NGO Registration / Darpan ID
                  </label>
                  <input
                    type="text"
                    name="ngoRegistration"
                    value={formData.ngoRegistration}
                    onChange={handleChange}
                    placeholder="e.g. MH/2022/012938"
                    className="w-full bg-white text-[#0d253d] border border-[#a8c3de] rounded-md px-3 py-2 text-sm focus:outline-none focus:border-[#533afd] focus:ring-1 focus:ring-[#533afd] transition-all"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#0d253d] mb-1">
                    Daily Beneficiaries Served
                  </label>
                  <input
                    type="text"
                    name="beneficiaryCount"
                    value={formData.beneficiaryCount}
                    onChange={handleChange}
                    placeholder="e.g. 100-250 people"
                    className="w-full bg-white text-[#0d253d] border border-[#a8c3de] rounded-md px-3 py-2 text-sm focus:outline-none focus:border-[#533afd] focus:ring-1 focus:ring-[#533afd] transition-all"
                  />
                </div>
              </div>
            )}

            {/* Physical Address */}
            <div>
              <label className="block text-xs font-medium text-[#0d253d] mb-1">
                Full Physical Address (for Pickups / Dispatch) *
              </label>
              <textarea
                rows={2}
                name="address"
                required
                data-testid="register-address"
                value={formData.address}
                onChange={handleChange}
                placeholder="Street address, landmark, area, city, pin code"
                className="w-full bg-white text-[#0d253d] border border-[#a8c3de] rounded-md px-3 py-2 text-sm focus:outline-none focus:border-[#533afd] focus:ring-1 focus:ring-[#533afd] transition-all"
              />
            </div>

            {/* Passwords: Hidden if authenticated via Google */}
            {!isGoogleRegistration && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-[#0d253d] mb-1">
                    Password *
                  </label>
                  <input
                    type="password"
                    name="password"
                    required
                    data-testid="register-password"
                    value={formData.password}
                    onChange={handleChange}
                    placeholder="At least 6 characters"
                    className="w-full bg-white text-[#0d253d] border border-[#a8c3de] rounded-md px-3 py-2 text-sm focus:outline-none focus:border-[#533afd] focus:ring-1 focus:ring-[#533afd] transition-all"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-[#0d253d] mb-1">
                    Confirm Password *
                  </label>
                  <input
                    type="password"
                    name="confirmPassword"
                    required
                    data-testid="register-confirm-password"
                    value={formData.confirmPassword}
                    onChange={handleChange}
                    placeholder="Re-enter password"
                    className="w-full bg-white text-[#0d253d] border border-[#a8c3de] rounded-md px-3 py-2 text-sm focus:outline-none focus:border-[#533afd] focus:ring-1 focus:ring-[#533afd] transition-all"
                  />
                </div>
              </div>
            )}

            <div className="pt-3">
              <Button
                type="submit"
                variant="primary"
                size="md"
                disabled={loading}
                className="w-full"
                spark
                data-testid="register-submit"
              >
                {loading
                  ? isGoogleRegistration
                  ? 'Saving Profile...'
                  : 'Creating Account...'
                  : 'Complete Registration'}
              </Button>
            </div>
          </form>

          <div className="mt-6 pt-5 border-t border-[#e3e8ee] text-center">
            <p className="text-xs text-[#64748d]">
              Already registered?{' '}
              <Link to="/login" className="text-[#533afd] font-medium hover:underline">
                Sign in to your account
              </Link>
            </p>
          </div>
        </div>
      </div>
    </div>
  );
};

export default RegisterPage;

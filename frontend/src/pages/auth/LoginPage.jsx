import React, { useState } from 'react';
import { Link, useNavigate, useLocation } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { Button } from '../../components/common/Button';
import { UtensilsCrossed, Building2, Heart, AlertCircle, Sparkles, CheckCircle2, ArrowLeft } from 'lucide-react';

export const LoginPage = () => {
  const { login, loginWithGoogle, loginDemo, register, logout, loading, user, needsProfileRegistration } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();

  const [role, setRole] = useState('restaurant'); // 'restaurant' | 'shelter'
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');

  // First-time Google registration state
  const [isCompletingGoogleProfile, setIsCompletingGoogleProfile] = useState(() => Boolean(user?.needsRegistration));
  const [googleUserData, setGoogleUserData] = useState(user || null);
  const [googleRole, setGoogleRole] = useState('restaurant');
  const [googleProfile, setGoogleProfile] = useState({
    name: user?.displayName || '',
    organizationName: '',
    phone: '',
    address: '',
    fssaiLicense: '',
    ngoRegistration: '',
    beneficiaryCount: ''
  });

  // Automatically activate profile completion form if redirected with incomplete profile
  React.useEffect(() => {
    if (needsProfileRegistration || user?.needsRegistration || location.state?.needsProfileRegistration) {
      setIsCompletingGoogleProfile(true);
      if (user) {
        setGoogleUserData(user);
        setGoogleProfile((prev) => ({
          ...prev,
          name: user.displayName || prev.name || ''
        }));
      }
    }
  }, [needsProfileRegistration, user, location.state]);

  const formatAuthError = (err) => {
    if (!err) return 'An unexpected error occurred. Please try again.';
    const code = err.code || err.response?.data?.detail?.code;
    const message = err.response?.data?.detail?.message || err.response?.data?.detail || err.message;

    switch (code) {
      case 'auth/invalid-credential':
      case 'auth/user-not-found':
      case 'auth/wrong-password':
        return 'Invalid email or password. Please verify your credentials.';
      case 'auth/invalid-email':
        return 'Please enter a valid email address.';
      case 'auth/email-already-in-use':
        return 'An account with this email already exists. Please sign in instead.';
      case 'auth/weak-password':
        return 'Password should be at least 6 characters long.';
      case 'auth/too-many-requests':
        return 'Access temporarily blocked due to too many failed attempts. Please try again later or reset your password.';
      case 'auth/network-request-failed':
        return 'Network connection failed. Please check your internet connection.';
      case 'USER_NOT_REGISTERED':
        return 'Authenticated with Google, but your MealMitra organization profile is not registered yet.';
      default:
        if (typeof message === 'string') return message;
        return 'Authentication failed. Please check your credentials and try again.';
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');

    if (!email || !password) {
      setError('Please provide both email and password.');
      return;
    }

    try {
      // Role parameter is supplied for fallback, but MongoDB profile determines authoritative role
      const loggedUser = await login(email, password, role);
      const destination =
        location.state?.from?.pathname ||
        (loggedUser.role === 'restaurant'
          ? '/restaurant/dashboard'
          : '/shelter/dashboard');
      navigate(destination, { replace: true });
    } catch (err) {
      setError(formatAuthError(err));
    }
  };

  const handleGoogleSignIn = async () => {
    setError('');
    try {
      const result = await loginWithGoogle();
      if (result.needsRegistration) {
        // First-time Google user: activate profile completion flow
        setGoogleUserData(result.user);
        setGoogleProfile((prev) => ({
          ...prev,
          name: result.user?.displayName || prev.name || ''
        }));
        setIsCompletingGoogleProfile(true);
      } else {
        // Existing registered user: navigate using authoritative MongoDB role
        const destination =
          location.state?.from?.pathname ||
          (result.user.role === 'restaurant'
            ? '/restaurant/dashboard'
            : '/shelter/dashboard');
        navigate(destination, { replace: true });
      }
    } catch (err) {
      if (err.code === 'auth/popup-closed-by-user') {
        return; // User dismissed popup peacefully
      }
      setError(formatAuthError(err));
    }
  };

  const handleGoogleProfileChange = (e) => {
    setGoogleProfile({ ...googleProfile, [e.target.name]: e.target.value });
  };

  const handleCompleteGoogleProfile = async (e) => {
    e.preventDefault();
    setError('');

    if (!googleProfile.name.trim() || !googleProfile.organizationName.trim() || !googleProfile.phone.trim() || !googleProfile.address.trim()) {
      setError('Please fill in all required organization fields.');
      return;
    }

    try {
      const payload = {
        ...googleProfile,
        email: googleUserData?.email || email,
        role: googleRole
      };
      const registeredUser = await register(payload);
      const destination =
        registeredUser.role === 'restaurant'
          ? '/restaurant/dashboard'
          : '/shelter/dashboard';
      navigate(destination, { replace: true });
    } catch (err) {
      setError(formatAuthError(err));
    }
  };

  const handleCancelGoogleProfile = async () => {
    await logout();
    setIsCompletingGoogleProfile(false);
    setGoogleUserData(null);
    setError('');
  };

  const handleDemoLogin = (selectedRole) => {
    loginDemo(selectedRole);
    const destination =
      selectedRole === 'restaurant'
        ? '/restaurant/dashboard'
        : '/shelter/dashboard';
    navigate(destination, { replace: true });
  };

  return (
    <div className="min-h-[80vh] flex items-center justify-center py-12 px-4 sm:px-6 lg:px-8 bg-[#f6f9fc]">
      <div className="max-w-md w-full space-y-6">
        {/* Header */}
        <div className="text-center">
          <div className="inline-flex items-center justify-center w-12 h-12 rounded-full bg-[#533afd] text-white shadow-sm mb-3">
            <UtensilsCrossed className="w-6 h-6" />
          </div>
          <h2 className="text-2xl sm:text-3xl font-light text-[#0d253d] tracking-tight">
            {isCompletingGoogleProfile ? 'Complete Your Profile' : 'Sign in to MealMitra'}
          </h2>
          <p className="mt-1.5 text-xs sm:text-sm text-[#64748d] font-light">
            {isCompletingGoogleProfile
              ? `Signed in as ${googleUserData?.email}. Set up your organization to continue.`
              : 'Enter your credentials to manage surplus donations or shelter claims.'}
          </p>
        </div>

        {/* First-Time Google Profile Completion Card */}
        {isCompletingGoogleProfile ? (
          <div className="bg-white border border-[#e3e8ee] rounded-xl p-6 sm:p-8 shadow-stripe-1 space-y-4">
            <div className="p-3 bg-[#eef0ff] border border-[#b9b9f9] rounded-lg text-xs text-[#533afd] flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>Google Account verified. Select your role and organization details.</span>
            </div>

            {error && (
              <div className="p-3 rounded-md bg-rose-50 border border-rose-200 text-xs text-rose-700 flex items-center gap-2">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{error}</span>
              </div>
            )}

            <form onSubmit={handleCompleteGoogleProfile} className="space-y-4">
              {/* Role Selection */}
              <div>
                <label className="block text-xs font-medium text-[#0d253d] mb-1.5">
                  Select Your Organization Role *
                </label>
                <div className="grid grid-cols-2 p-1 bg-[#f6f9fc] border border-[#e3e8ee] rounded-full">
                  <button
                    type="button"
                    onClick={() => setGoogleRole('restaurant')}
                    className={`py-1.5 text-xs font-medium rounded-full transition-all cursor-pointer ${
                      googleRole === 'restaurant'
                        ? 'bg-white text-[#533afd] shadow-xs'
                        : 'text-[#64748d] hover:text-[#0d253d]'
                    }`}
                  >
                    Restaurant / Caterer
                  </button>
                  <button
                    type="button"
                    onClick={() => setGoogleRole('shelter')}
                    className={`py-1.5 text-xs font-medium rounded-full transition-all cursor-pointer ${
                      googleRole === 'shelter'
                        ? 'bg-white text-[#533afd] shadow-xs'
                        : 'text-[#64748d] hover:text-[#0d253d]'
                    }`}
                  >
                    Shelter / NGO
                  </button>
                </div>
              </div>

              {/* Representative Name */}
              <div>
                <label className="block text-xs font-medium text-[#0d253d] mb-1">
                  Representative Full Name *
                </label>
                <input
                  type="text"
                  name="name"
                  required
                  value={googleProfile.name}
                  onChange={handleGoogleProfileChange}
                  placeholder="e.g. Vikram Sethi"
                  className="w-full bg-white text-[#0d253d] border border-[#a8c3de] rounded-md px-3 py-2 text-sm focus:outline-none focus:border-[#533afd] focus:ring-1 focus:ring-[#533afd] transition-all"
                />
              </div>

              {/* Organization Name */}
              <div>
                <label className="block text-xs font-medium text-[#0d253d] mb-1">
                  Organization / Kitchen / NGO Name *
                </label>
                <input
                  type="text"
                  name="organizationName"
                  required
                  value={googleProfile.organizationName}
                  onChange={handleGoogleProfileChange}
                  placeholder={
                    googleRole === 'restaurant'
                      ? 'e.g. The Royal Kitchen Caterers'
                      : 'e.g. Anandam Food Relief Trust'
                  }
                  className="w-full bg-white text-[#0d253d] border border-[#a8c3de] rounded-md px-3 py-2 text-sm focus:outline-none focus:border-[#533afd] focus:ring-1 focus:ring-[#533afd] transition-all"
                />
              </div>

              {/* Phone Number */}
              <div>
                <label className="block text-xs font-medium text-[#0d253d] mb-1">
                  Phone / Contact Number *
                </label>
                <input
                  type="tel"
                  name="phone"
                  required
                  value={googleProfile.phone}
                  onChange={handleGoogleProfileChange}
                  placeholder="+91 98200 00000"
                  className="w-full bg-white text-[#0d253d] border border-[#a8c3de] rounded-md px-3 py-2 text-sm focus:outline-none focus:border-[#533afd] focus:ring-1 focus:ring-[#533afd] transition-all"
                />
              </div>

              {/* Physical Street Address */}
              <div>
                <label className="block text-xs font-medium text-[#0d253d] mb-1">
                  Full Physical Street Address *
                </label>
                <textarea
                  rows={2}
                  name="address"
                  required
                  value={googleProfile.address}
                  onChange={handleGoogleProfileChange}
                  placeholder="Street address, landmark, area, city, pin code"
                  className="w-full bg-white text-[#0d253d] border border-[#a8c3de] rounded-md px-3 py-2 text-sm focus:outline-none focus:border-[#533afd] focus:ring-1 focus:ring-[#533afd] transition-all"
                />
              </div>

              {/* Role-Specific Fields */}
              {googleRole === 'restaurant' ? (
                <div>
                  <label className="block text-xs font-medium text-[#0d253d] mb-1">
                    FSSAI Food License Number (Optional)
                  </label>
                  <input
                    type="text"
                    name="fssaiLicense"
                    value={googleProfile.fssaiLicense}
                    onChange={handleGoogleProfileChange}
                    placeholder="14-digit FSSAI license"
                    className="w-full bg-white text-[#0d253d] border border-[#a8c3de] rounded-md px-3 py-2 text-sm focus:outline-none focus:border-[#533afd] focus:ring-1 focus:ring-[#533afd] transition-all"
                  />
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-[#0d253d] mb-1">
                      NGO / Darpan ID
                    </label>
                    <input
                      type="text"
                      name="ngoRegistration"
                      value={googleProfile.ngoRegistration}
                      onChange={handleGoogleProfileChange}
                      placeholder="e.g. MH/2022/012938"
                      className="w-full bg-white text-[#0d253d] border border-[#a8c3de] rounded-md px-3 py-2 text-sm focus:outline-none focus:border-[#533afd] focus:ring-1 focus:ring-[#533afd] transition-all"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-[#0d253d] mb-1">
                      Daily Beneficiaries
                    </label>
                    <input
                      type="text"
                      name="beneficiaryCount"
                      value={googleProfile.beneficiaryCount}
                      onChange={handleGoogleProfileChange}
                      placeholder="e.g. 150 people"
                      className="w-full bg-white text-[#0d253d] border border-[#a8c3de] rounded-md px-3 py-2 text-sm focus:outline-none focus:border-[#533afd] focus:ring-1 focus:ring-[#533afd] transition-all"
                    />
                  </div>
                </div>
              )}

              <div className="pt-2 flex flex-col gap-2">
                <Button
                  type="submit"
                  variant="primary"
                  size="md"
                  disabled={loading}
                  className="w-full"
                  spark
                >
                  {loading ? 'Saving Profile...' : 'Complete Profile & Continue'}
                </Button>
                <button
                  type="button"
                  onClick={handleCancelGoogleProfile}
                  className="text-xs text-[#64748d] hover:text-[#0d253d] transition-colors py-1 cursor-pointer"
                >
                  Cancel and Sign Out
                </button>
              </div>
            </form>
          </div>
        ) : (
          <>
            {/* Quick Demo Login Switcher */}
            <div className="bg-white border border-[#e3e8ee] rounded-xl p-4 shadow-stripe-1">
              <p className="text-[11px] font-semibold text-[#64748d] uppercase tracking-wider mb-2.5 flex items-center gap-1.5">
                <Sparkles className="w-3.5 h-3.5 text-[#533afd]" />
                <span>Instant Demo Access</span>
              </p>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => handleDemoLogin('restaurant')}
                  className="flex items-center justify-center gap-2 px-3 py-2 rounded-full text-xs font-medium border border-[#e3e8ee] bg-[#f6f9fc] hover:bg-[#eef0ff] hover:text-[#533afd] hover:border-[#b9b9f9] transition-all text-[#0d253d] cursor-pointer"
                >
                  <Building2 className="w-3.5 h-3.5 text-[#533afd]" />
                  <span>Restaurant Demo</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleDemoLogin('shelter')}
                  className="flex items-center justify-center gap-2 px-3 py-2 rounded-full text-xs font-medium border border-[#e3e8ee] bg-[#f6f9fc] hover:bg-[#eef0ff] hover:text-[#533afd] hover:border-[#b9b9f9] transition-all text-[#0d253d] cursor-pointer"
                >
                  <Heart className="w-3.5 h-3.5 text-[#ea2261]" />
                  <span>Shelter / NGO Demo</span>
                </button>
              </div>
            </div>

            {/* Main Login Form Card */}
            <div className="bg-white border border-[#e3e8ee] rounded-xl p-6 sm:p-8 shadow-stripe-1">
              {error && (
                <div className="mb-5 p-3 rounded-md bg-rose-50 border border-rose-200 text-xs text-rose-700 flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  <span>{error}</span>
                </div>
              )}

              {/* Google Sign In Button */}
              <div className="mb-5">
                <button
                  type="button"
                  onClick={handleGoogleSignIn}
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
                  <span>Continue with Google</span>
                </button>
              </div>

              {/* Divider */}
              <div className="relative my-5">
                <div className="absolute inset-0 flex items-center">
                  <div className="w-full border-t border-[#e3e8ee]" />
                </div>
                <div className="relative flex justify-center text-xs">
                  <span className="px-2.5 bg-white text-[#64748d]">or sign in with email</span>
                </div>
              </div>

              <form onSubmit={handleSubmit} className="space-y-4">
                {/* Role selector tab */}
                <div>
                  <label className="block text-xs font-medium text-[#0d253d] mb-1.5">
                    Select Your Role
                  </label>
                  <div className="grid grid-cols-2 p-1 bg-[#f6f9fc] border border-[#e3e8ee] rounded-full">
                    <button
                      type="button"
                      onClick={() => setRole('restaurant')}
                      className={`py-1.5 text-xs font-medium rounded-full transition-all cursor-pointer ${
                        role === 'restaurant'
                          ? 'bg-white text-[#533afd] shadow-xs'
                          : 'text-[#64748d] hover:text-[#0d253d]'
                      }`}
                    >
                      Restaurant / Caterer
                    </button>
                    <button
                      type="button"
                      onClick={() => setRole('shelter')}
                      className={`py-1.5 text-xs font-medium rounded-full transition-all cursor-pointer ${
                        role === 'shelter'
                          ? 'bg-white text-[#533afd] shadow-xs'
                          : 'text-[#64748d] hover:text-[#0d253d]'
                      }`}
                    >
                      Shelter / NGO
                    </button>
                  </div>
                </div>

                {/* Email Field */}
                <div>
                  <label className="block text-xs font-medium text-[#0d253d] mb-1">
                    Account Email
                  </label>
                  <input
                    type="email"
                    required
                    data-testid="login-email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder={
                      role === 'restaurant'
                        ? 'contact@royalkitchen.com'
                        : 'info@anandamfoundation.org'
                    }
                    className="w-full bg-white text-[#0d253d] border border-[#a8c3de] rounded-md px-3 py-2 text-sm focus:outline-none focus:border-[#533afd] focus:ring-1 focus:ring-[#533afd] transition-all"
                  />
                </div>

                {/* Password Field */}
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="text-xs font-medium text-[#0d253d]">
                      Password
                    </label>
                    <Link
                      to="/forgot-password"
                      className="text-xs text-[#533afd] hover:underline"
                    >
                      Forgot password?
                    </Link>
                  </div>
                  <input
                    type="password"
                    required
                    data-testid="login-password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="••••••••"
                    className="w-full bg-white text-[#0d253d] border border-[#a8c3de] rounded-md px-3 py-2 text-sm focus:outline-none focus:border-[#533afd] focus:ring-1 focus:ring-[#533afd] transition-all"
                  />
                </div>

                <div className="pt-2">
                  <Button
                    type="submit"
                    variant="primary"
                    size="md"
                    disabled={loading}
                    className="w-full"
                    spark
                    data-testid="login-submit"
                  >
                    {loading ? 'Authenticating...' : 'Sign In'}
                  </Button>
                </div>
              </form>

              <div className="mt-6 pt-5 border-t border-[#e3e8ee] text-center">
                <p className="text-xs text-[#64748d]">
                  Don't have an account yet?{' '}
                  <Link to="/register" className="text-[#533afd] font-medium hover:underline">
                    Register here
                  </Link>
                </p>
              </div>
            </div>
          </>
        )}
      </div>
    </div>
  );
};

export default LoginPage;

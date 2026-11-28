import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { sendPasswordResetEmail } from 'firebase/auth';
import { auth } from '../../config/firebase.js';
import { Button } from '../../components/common/Button';
import { UtensilsCrossed, ArrowLeft, CheckCircle2, AlertCircle } from 'lucide-react';

export const ForgotPasswordPage = () => {
  const [email, setEmail] = useState('');
  const [submitted, setSubmitted] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');

    const trimmedEmail = email.trim();
    if (!trimmedEmail || !trimmedEmail.includes('@')) {
      setError('Please provide a valid registered email address.');
      return;
    }

    setLoading(true);
    try {
      if (auth) {
        await sendPasswordResetEmail(auth, trimmedEmail);
      }
      setSubmitted(true);
    } catch (err) {
      switch (err.code) {
        case 'auth/invalid-email':
          setError('Please provide a valid email address.');
          break;
        case 'auth/user-not-found':
          // In environments with email enumeration protection enabled, Firebase might not throw this.
          // For security, show recovery submitted view to not reveal user existence.
          setSubmitted(true);
          break;
        case 'auth/too-many-requests':
          setError('Access temporarily blocked due to too many attempts. Please try again later.');
          break;
        case 'auth/network-request-failed':
          setError('Network connection failed. Please check your internet connection.');
          break;
        default:
          setError(err.message || 'Unable to send recovery email. Please try again.');
          break;
      }
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-[80vh] flex items-center justify-center py-12 px-4 sm:px-6 lg:px-8 bg-[#f6f9fc]">
      <div className="max-w-md w-full space-y-6">
        <div className="text-center">
          <div className="inline-flex items-center justify-center w-12 h-12 rounded-full bg-[#533afd] text-white shadow-sm mb-3">
            <UtensilsCrossed className="w-6 h-6" />
          </div>
          <h2 className="text-2xl sm:text-3xl font-light text-[#0d253d] tracking-tight">
            Reset Password
          </h2>
          <p className="mt-1 text-xs sm:text-sm text-[#64748d] font-light">
            Enter your registered email and we'll send a password recovery link.
          </p>
        </div>

        <div className="bg-white border border-[#e3e8ee] rounded-xl p-6 sm:p-8 shadow-stripe-1">
          {submitted ? (
            <div className="text-center space-y-4">
              <div className="w-12 h-12 rounded-full bg-emerald-50 text-emerald-600 flex items-center justify-center mx-auto border border-emerald-200">
                <CheckCircle2 className="w-6 h-6" />
              </div>
              <h3 className="text-base font-normal text-[#0d253d]">
                Recovery Email Sent
              </h3>
              <p className="text-xs text-[#64748d] font-light leading-relaxed">
                If an account exists for <strong className="text-[#0d253d]">{email}</strong>, you will receive password reset instructions shortly.
              </p>
              <div className="pt-2">
                <Link to="/login">
                  <Button variant="secondary" size="md" className="w-full">
                    Return to Login
                  </Button>
                </Link>
              </div>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-4">
              {error && (
                <div className="p-3 rounded-md bg-rose-50 border border-rose-200 text-xs text-rose-700 flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  <span>{error}</span>
                </div>
              )}

              <div>
                <label className="block text-xs font-medium text-[#0d253d] mb-1">
                  Registered Email Address
                </label>
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="name@organization.com"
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
                >
                  {loading ? 'Sending link...' : 'Send Recovery Link'}
                </Button>
              </div>

              <div className="pt-4 text-center">
                <Link
                  to="/login"
                  className="inline-flex items-center gap-1.5 text-xs text-[#533afd] hover:underline"
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                  <span>Back to login</span>
                </Link>
              </div>
            </form>
          )}
        </div>
      </div>
    </div>
  );
};

export default ForgotPasswordPage;

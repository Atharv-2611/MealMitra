import React, { createContext, useContext, useState, useEffect, useRef } from 'react';
import {
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  signInWithPopup,
  signOut,
  onAuthStateChanged
} from 'firebase/auth';
import { auth, googleProvider } from '../config/firebase.js';
import { getMe, registerUserProfile } from '../services/api.js';

const AuthContext = createContext(null);

export const DEMO_USERS = {
  restaurant: {
    id: 'user-rest-101',
    name: 'Vikram Sethi',
    email: 'contact@royalkitchen.com',
    role: 'restaurant',
    organizationName: 'The Royal Kitchen & Caterers',
    phone: '+91 98201 44521',
    address: '42 Senapati Bapat Marg, Lower Parel, Mumbai, Maharashtra 400013',
    location: {
      type: 'Point',
      coordinates: [72.8295, 18.9986] // [longitude, latitude]
    },
    fssaiLicense: '11521018000452',
    openingHours: '10:00 AM - 11:30 PM',
    createdAt: '2026-01-15',
    isDemo: true,
    isProfileComplete: true
  },
  shelter: {
    id: 'user-shel-202',
    name: 'Priya Sharma',
    email: 'info@anandamfoundation.org',
    role: 'shelter',
    organizationName: 'Anandam Food Relief Shelter',
    phone: '+91 99302 77810',
    address: 'Plot 18, Near King Circle Railway Station, Matunga, Mumbai 400019',
    location: {
      type: 'Point',
      coordinates: [72.8561, 19.0269]
    },
    ngoRegistration: 'NGO-MH-2022-0941',
    beneficiaryCount: '150-200 daily meals',
    vehicleAvailable: true,
    operatingHours: '08:00 AM - 10:00 PM',
    darpanId: 'MH/2022/0319482',
    fssaiRegistration: '21522023000812',
    storageFacilities: 'Commercial Cold Room (4°C) & Insulated Hot Cambros',
    serviceRadius: '12 km coverage across Central & South Mumbai',
    createdAt: '2026-02-01',
    isDemo: true,
    isProfileComplete: true
  }
};

export const AuthProvider = ({ children }) => {
  // Synchronously initialize user from localStorage if present
  const [user, setUser] = useState(() => {
    try {
      const saved = typeof localStorage !== 'undefined' ? localStorage.getItem('mealmitra_user') : null;
      if (saved) {
        const parsed = JSON.parse(saved);
        if (parsed.role === 'restaurant' && parsed.id === DEMO_USERS.restaurant.id && !parsed.location) {
          parsed.location = DEMO_USERS.restaurant.location;
        }
        if (parsed.role === 'shelter' && parsed.id === DEMO_USERS.shelter.id && !parsed.location) {
          parsed.location = DEMO_USERS.shelter.location;
        }
        // Explicitly maintain isDemo flag on demo fixtures
        if (parsed.id === DEMO_USERS.restaurant.id || parsed.id === DEMO_USERS.shelter.id) {
          parsed.isDemo = true;
          parsed.isProfileComplete = true;
        }
        return parsed;
      }
      return null;
    } catch {
      return null;
    }
  });

  // Track initial Firebase session restoration and async action states
  const [authLoading, setAuthLoading] = useState(true);
  const [actionLoading, setActionLoading] = useState(false);
  const isDemoRef = useRef(Boolean(user?.isDemo));

  // Sync isDemoRef whenever user changes
  useEffect(() => {
    isDemoRef.current = Boolean(user?.isDemo);
  }, [user]);

  // Keep localStorage synchronized with active user state
  useEffect(() => {
    try {
      if (typeof localStorage !== 'undefined') {
        if (user) {
          localStorage.setItem('mealmitra_user', JSON.stringify(user));
        } else {
          localStorage.removeItem('mealmitra_user');
        }
      }
    } catch (e) {
      console.error('[AuthContext] Storage error:', e);
    }
  }, [user]);

  // ==========================================
  // 1. Firebase Session Lifecycle (onAuthStateChanged)
  // ==========================================
  useEffect(() => {
    if (!auth) {
      setAuthLoading(false);
      return;
    }

    const unsubscribe = onAuthStateChanged(auth, async (firebaseUser) => {
      // If currently in an explicit demo session, Firebase null-events must not discard the demo user
      if (isDemoRef.current && !firebaseUser) {
        setAuthLoading(false);
        return;
      }

      if (firebaseUser) {
        try {
          // Fetch authoritative profile from MongoDB backend using Firebase ID token
          const profile = await getMe();
          const completeUser = {
            ...profile,
            id: profile.id || firebaseUser.uid,
            uid: firebaseUser.uid,
            email: profile.email || firebaseUser.email,
            isProfileComplete: true,
            isDemo: false
          };
          setUser(completeUser);
        } catch (err) {
          // Detect unregistered Firebase user (e.g., initial Google sign-in)
          if (err.response?.data?.detail?.code === 'USER_NOT_REGISTERED') {
            const incompleteUser = {
              id: firebaseUser.uid,
              uid: firebaseUser.uid,
              email: firebaseUser.email,
              displayName: firebaseUser.displayName || null,
              role: null, // Strictly do not assign default role
              isProfileComplete: false,
              needsRegistration: true,
              isDemo: false
            };
            setUser(incompleteUser);
          } else {
            console.warn('[AuthContext] Profile restoration fallback notice:', err.message);
            // On network failure, retain existing user state if UID matches
            setUser((prev) => {
              if (prev && (prev.uid === firebaseUser.uid || prev.id === firebaseUser.uid)) {
                return prev;
              }
              return {
                id: firebaseUser.uid,
                uid: firebaseUser.uid,
                email: firebaseUser.email,
                role: prev?.role || null,
                isProfileComplete: Boolean(prev?.role),
                isDemo: false
              };
            });
          }
        }
      } else {
        // No Firebase user and not demo: clear session
        if (!isDemoRef.current) {
          setUser(null);
        }
      }

      setAuthLoading(false);
    });

    return () => unsubscribe();
  }, []);

  // ==========================================
  // 2. Email / Password Login
  // ==========================================
  const login = async (email, password, selectedRole = 'restaurant') => {
    setActionLoading(true);
    try {
      // 1. Authenticate with Firebase Email/Password
      const userCredential = await signInWithEmailAndPassword(auth, email, password);
      const firebaseUser = userCredential.user;

      // 2. Retrieve authoritative MongoDB user profile via getMe()
      try {
        const profile = await getMe();
        const completeUser = {
          ...profile,
          id: profile.id || firebaseUser.uid,
          uid: firebaseUser.uid,
          email: profile.email || firebaseUser.email,
          isProfileComplete: true,
          isDemo: false
        };
        setUser(completeUser);
        return completeUser;
      } catch (profileErr) {
        if (profileErr.response?.data?.detail?.code === 'USER_NOT_REGISTERED') {
          const incompleteUser = {
            id: firebaseUser.uid,
            uid: firebaseUser.uid,
            email: firebaseUser.email,
            displayName: firebaseUser.displayName || null,
            role: null,
            isProfileComplete: false,
            needsRegistration: true,
            isDemo: false
          };
          setUser(incompleteUser);
          const customErr = new Error('Authenticated with Firebase, but MealMitra profile is not registered.');
          customErr.code = 'USER_NOT_REGISTERED';
          customErr.user = incompleteUser;
          throw customErr;
        }
        throw profileErr;
      }
    } finally {
      setActionLoading(false);
    }
  };

  // ==========================================
  // 3. User Registration (Email/Password + MongoDB)
  // ==========================================
  const register = async (formData) => {
    setActionLoading(true);
    try {
      let firebaseUser = auth?.currentUser;

      // Create Firebase account if no active Firebase session matches target email
      if (!firebaseUser || firebaseUser.email !== formData.email) {
        try {
          const userCredential = await createUserWithEmailAndPassword(
            auth,
            formData.email,
            formData.password
          );
          firebaseUser = userCredential.user;
        } catch (fbErr) {
          // If account already exists in Firebase, sign in to establish valid token session for profile retry
          if (fbErr.code === 'auth/email-already-in-use') {
            if (!firebaseUser) {
              const signinCred = await signInWithEmailAndPassword(
                auth,
                formData.email,
                formData.password
              );
              firebaseUser = signinCred.user;
            }
          } else {
            throw fbErr;
          }
        }
      }

      // Prepare request payload matching backend UserRegisterRequest schema
      const payload = {
        role: formData.role,
        name: (formData.name || '').trim(),
        organizationName: (formData.organizationName || '').trim(),
        phone: (formData.phone || '').trim(),
        address: (formData.address || '').trim(),
        fssaiLicense: formData.role === 'restaurant' && formData.fssaiLicense ? formData.fssaiLicense.trim() : null,
        ngoRegistration: formData.role === 'shelter' && formData.ngoRegistration ? formData.ngoRegistration.trim() : null,
        beneficiaryCount: formData.role === 'shelter' && formData.beneficiaryCount ? formData.beneficiaryCount.trim() : null
      };

      // Register MealMitra profile document in backend MongoDB
      try {
        const registeredProfile = await registerUserProfile(payload);
        const completeUser = {
          ...registeredProfile,
          id: registeredProfile.id || firebaseUser.uid,
          uid: firebaseUser.uid,
          email: registeredProfile.email || firebaseUser.email,
          isProfileComplete: true,
          isDemo: false
        };
        setUser(completeUser);
        return completeUser;
      } catch (apiErr) {
        // Backend registration failed: preserve Firebase session and mark profile incomplete
        const incompleteUser = {
          id: firebaseUser.uid,
          uid: firebaseUser.uid,
          email: firebaseUser.email,
          displayName: firebaseUser.displayName || formData.name,
          role: null,
          isProfileComplete: false,
          needsRegistration: true,
          isDemo: false
        };
        setUser(incompleteUser);
        console.error('[AuthContext] Backend profile registration failed; Firebase session preserved for retry:', apiErr.message);
        throw apiErr;
      }
    } finally {
      setActionLoading(false);
    }
  };

  // ==========================================
  // 4. Google OAuth Sign-In (signInWithPopup)
  // ==========================================
  const loginWithGoogle = async () => {
    setActionLoading(true);
    try {
      // 1. Google sign-in popup via Firebase client SDK
      const result = await signInWithPopup(auth, googleProvider);
      const firebaseUser = result.user;

      // 2. Fetch authoritative profile from MongoDB backend
      try {
        const profile = await getMe();
        const completeUser = {
          ...profile,
          id: profile.id || firebaseUser.uid,
          uid: firebaseUser.uid,
          email: profile.email || firebaseUser.email,
          isProfileComplete: true,
          isDemo: false
        };
        setUser(completeUser);
        return { user: completeUser, needsRegistration: false };
      } catch (apiErr) {
        // Detect unregistered Firebase user (404 USER_NOT_REGISTERED)
        if (apiErr.response?.data?.detail?.code === 'USER_NOT_REGISTERED') {
          const incompleteUser = {
            id: firebaseUser.uid,
            uid: firebaseUser.uid,
            email: firebaseUser.email,
            displayName: firebaseUser.displayName || null,
            role: null, // Strictly do not assign default role
            isProfileComplete: false,
            needsRegistration: true,
            isDemo: false
          };
          // Keep Firebase session active and mark account as profile-incomplete
          setUser(incompleteUser);
          return { user: incompleteUser, needsRegistration: true };
        }
        throw apiErr;
      }
    } finally {
      setActionLoading(false);
    }
  };

  // ==========================================
  // 5. Demo Login Isolation
  // ==========================================
  const loginDemo = (role) => {
    // If a Firebase session exists when switching to demo, safely sign out first
    if (auth && auth.currentUser) {
      signOut(auth).catch((signOutErr) => {
        console.warn('[AuthContext] Notice: signing out Firebase session before demo login:', signOutErr.message);
      });
    }

    const template = DEMO_USERS[role] || DEMO_USERS.restaurant;
    const demoUser = {
      ...template,
      isDemo: true,
      isProfileComplete: true
    };

    isDemoRef.current = true;
    setUser(demoUser);
    try {
      if (typeof localStorage !== 'undefined') {
        localStorage.setItem('mealmitra_user', JSON.stringify(demoUser));
      }
    } catch (e) {
      console.error('[AuthContext] Storage error:', e);
    }
    return demoUser;
  };

  // ==========================================
  // 6. User Profile Update (Local & Context)
  // ==========================================
  const updateProfile = (updates) => {
    setUser((prev) => {
      if (!prev) return null;
      // Guarantee role cannot be modified via updateProfile
      const { role: ignoredRole, ...safeUpdates } = updates;
      const updated = { ...prev, ...safeUpdates };
      return updated;
    });
  };

  // ==========================================
  // 7. Logout
  // ==========================================
  const logout = async () => {
    setActionLoading(true);
    try {
      if (user?.isDemo) {
        // Demo session: clear state without Firebase network request
        isDemoRef.current = false;
        setUser(null);
        if (typeof localStorage !== 'undefined') {
          localStorage.removeItem('mealmitra_user');
        }
      } else {
        // Real session: sign out of Firebase
        if (auth && auth.currentUser) {
          await signOut(auth);
        }
        isDemoRef.current = false;
        setUser(null);
        if (typeof localStorage !== 'undefined') {
          localStorage.removeItem('mealmitra_user');
        }
      }
    } catch (err) {
      console.error('[AuthContext] Error during logout:', err);
      // Guarantee local session is purged even on error
      isDemoRef.current = false;
      setUser(null);
      if (typeof localStorage !== 'undefined') {
        localStorage.removeItem('mealmitra_user');
      }
    } finally {
      setActionLoading(false);
    }
  };

  const isProfileComplete = Boolean(user && user.isProfileComplete !== false && user.role);
  const isAuthenticated = Boolean(user && isProfileComplete);

  return (
    <AuthContext.Provider
      value={{
        user,
        role: user?.role || null,
        isAuthenticated,
        isProfileComplete,
        needsProfileRegistration: Boolean(user?.needsRegistration),
        loading: authLoading || actionLoading,
        authLoading,
        actionLoading,
        login,
        loginWithGoogle,
        loginDemo,
        register,
        updateProfile,
        logout,
        DEMO_USERS
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
};

export default AuthContext;

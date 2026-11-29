# MealMitra — Complete Project Context & Architecture Specification (`context.md`)

> **Single Source of Truth**
> *Last Updated: November 2026*
> *Active Branch: `frontend` (merged features from backend phases)*
> *Target System: MealMitra Commercial Food Waste Reduction & Shelter Relief Network*

---

## 1. Project Overview

### 1.1 Mission & Problem Statement
In urban India, vast quantities of fresh, high-grade surplus food from commercial kitchens, catering banquets, corporate cafeterias, and restaurants are discarded daily, while community shelters, orphanages, and food banks struggle to supply nutritious daily meals to vulnerable populations.

**MealMitra** bridges this distribution gap through a hyperlocal, geospatial matching platform. Commercial food donors (Restaurants, Caterers, Hotels) can list excess edible food within minutes. Registered community shelters and NGOs can discover nearby available surplus batches, reserve them, and verify handoffs using secure 4-digit verification pins.

### 1.2 Core Architectural Objectives
- **Hyperlocal Precision**: Filter food donations by geospatial proximity using MongoDB `2dsphere` indexes and OpenStreetMap geocoding.
- **Rapid Handoff Cycles**: Food batches have strict preparation and expiry timestamps to prevent spoilage and guarantee food hygiene.
- **Role-Segregated Workflows**: Specialized user journeys for **Restaurants** (donors) and **Shelters/NGOs** (recipients).
- **Fraud & Dispute Mitigation**: Handoffs are verified on-site through one-time 4-digit pickup verification codes generated at reservation.
- **High-Aesthetic UI**: Interface styled with modern corporate fintech standards (Stripe-inspired clean typography, soft container borders, interactive Leaflet maps, and ReactBits animations).

### 1.3 Tech Stack Matrix

| Layer | Technologies / Libraries | Purpose |
| :--- | :--- | :--- |
| **Frontend Framework** | React 19.3.1, Vite 8.3.6 | Component tree, fast HMR, and bundling |
| **Styling & Design** | Tailwind CSS v4.3.4, `@tailwindcss/vite` | Modern utility-first CSS engine |
| **Routing** | React Router DOM v7.18.5 | Client-side routing, protected layouts, role guards |
| **Geospatial & Maps** | Leaflet 1.9.4, React-Leaflet 5.0.0 | Interactive map picker, markers, location radius view |
| **External Geocoding** | Nominatim (OpenStreetMap API) | Reverse geocoding & forward address search |
| **Icons & Visuals** | Lucide React v1.69.0, ReactBits motion effects | Iconography, micro-interactions, spotlight cards |
| **HTTP Client** | Axios v1.21.0 | REST communication with backend endpoints |
| **Backend Framework** | FastAPI (Python 3.10+ / 3.14) | Asynchronous RESTful API backend |
| **ASGI Server** | Uvicorn (Standard) | High-concurrency async web server |
| **Database** | MongoDB Atlas Cluster (PyMongo 4.x / Motor) | Document store with native GeoJSON `2dsphere` support |
| **Data Validation** | Pydantic v2 | Request/response data models & type enforcement |
| **Authentication** | Client Session Context + PBKDF2/JWT & Firebase Auth | Multi-tier session, demo auth, and Google OAuth ready |

---

## 2. Complete Project Directory Hierarchy

```
d:\Project MealMitra\
├── .env                                  # Root environment variables
├── .gitignore                            # Git ignore rules for node_modules, pycache, .env
├── context.md                            # Single Source of Truth architecture and project context
├── DESIGN.md                             # UI/UX design specifications (Stripe-inspired aesthetic)
│
├── backend/
│   ├── .env                              # Backend environment secrets (MongoDB Atlas URI, DB Name)
│   ├── requirements.txt                  # Python package requirements (fastapi, uvicorn, pymongo, etc.)
│   └── app/
│       ├── __init__.py                   # App module initializer
│       ├── main.py                       # FastAPI entrypoint, CORS configuration, router mounting
│       ├── database/
│       │   ├── __init__.py               # Database module initializer
│       │   ├── connection.py             # MongoDB client setup, database accessor, 2dsphere index init
│       │   └── test_connection.py        # Database connectivity test endpoint and verification script
│       ├── models/
│       │   └── __init__.py               # MongoDB ODM / document models placeholder
│       ├── routes/
│       │   ├── __init__.py               # Routes module initializer
│       │   ├── auth.py                   # User registration, me endpoint, and Firebase token auth
│       │   ├── donations.py              # Food donation CRUD, nearby geospatial search, claim & verify endpoints
│       │   ├── notifications.py          # Persistent notifications CRUD, unread count, read markers
│       │   └── profile.py                # Restaurant & Shelter profile management and location update endpoints
│       ├── schemas/
│       │   ├── __init__.py               # Schema exports
│       │   ├── common.py                 # GeoJSON Point, coordinates schema, standard response models
│       │   ├── donation.py               # DonationCreate, DonationClaim, DonationVerify, DonationResponse models
│       │   ├── notification.py           # NotificationResponse, NotificationListResponse, UnreadCountResponse models
│       │   └── profile.py                # ProfileLocationUpdate, UserProfile, Role models
│       └── utils/
│           ├── __init__.py               # Utility functions initializer
│           ├── crypto.py                 # AES-256-GCM authenticated encryption & HMAC-SHA256 PIN verification
│           ├── firebase_auth.py          # Firebase Bearer token verification and dependency injections
│           └── notifications.py          # Reusable lifecycle notification triggers and authoritative UID resolution
│
└── frontend/
    ├── index.html                        # HTML entry point with Leaflet CSS link & viewport meta
    ├── package.json                      # Node dependencies, scripts (dev, build, lint, preview)
    ├── package-lock.json                 # Locked dependency tree
    ├── vite.config.js                    # Vite configuration with Tailwind CSS v4 and React plugins
    ├── .env                              # Frontend environment config (VITE_API_URL, Firebase tokens)
    ├── public/                           # Static assets served as-is
    └── src/
        ├── App.css                       # Application root styling
        ├── App.jsx                       # Master Router, Route configurations, Context Providers
        ├── index.css                     # Tailwind v4 directives, custom font imports, stripe card styles
        ├── main.jsx                      # React 19 root DOM render entrypoint
        ├── assets/                       # Image assets (hero.png, react.svg, vite.svg)
        ├── components/
        │   ├── ProtectedRoute.jsx        # Role-based route authorization guard
        │   ├── common/
        │   │   ├── Badge.jsx             # Status badge, category pill, freshness indicator
        │   │   ├── Button.jsx            # Styled action button with variant, size, and spark effects
        │   │   ├── LocationPickerMap.jsx # Interactive Leaflet map with click-to-pin & reverse geocoding
        │   │   ├── MetricCard.jsx        # Dashboard statistic widget with trends and icon containers
        │   │   └── Modal.jsx             # Accessible modal dialog with backdrop blur & action triggers
        │   ├── layout/
        │   │   ├── AppLayout.jsx         # Global page wrapper with Navbar and Footer
        │   │   ├── Navbar.jsx            # Dynamic 3-state navigation (Unauthenticated, Restaurant, Shelter)
        │   │   └── Footer.jsx            # Comprehensive footer with links, copyright, compliance info
        │   └── reactbits/                # Curated UI motion & micro-interaction components
        │       ├── BlurText.jsx          # Progressive letter/word blur-in entrance animation
        │       ├── ClickSpark.jsx        # Interactive spark explosion on click
        │       ├── CountUp.jsx           # Animated numeric statistics counter
        │       ├── Magnet.jsx            # Cursor magnetism physics wrapper
        │       ├── ShinyText.jsx         # Gradient shimmer text effect
        │       └── SpotlightCard.jsx     # Mouse-tracking radial spotlight card container
        ├── context/
        │   ├── AuthContext.jsx           # User state, role tracking, login/demo login, localStorage sync
        │   └── DonationContext.jsx       # Donations list, claims, verification codes, notifications state
        ├── pages/
        │   ├── auth/
        │   │   ├── ForgotPasswordPage.jsx# Password recovery initiation screen
        │   │   ├── LoginPage.jsx         # Sign-in form with Demo Access quick-login buttons
        │   │   └── RegisterPage.jsx      # New account registration for Restaurants & Shelters
        │   ├── public/
        │   │   └── HomePage.jsx          # Public landing page with hero, problem stats, features, impact
        │   ├── restaurant/
        │   │   ├── DonateFoodPage.jsx    # Surplus food listing form with geocoding checks
        │   │   ├── MyDonationsPage.jsx   # List of active, claimed, and fulfilled donations with OTP verification
        │   │   ├── RestaurantDashboard.jsx # Overview of donor metrics, active listings, quick actions
        │   │   └── RestaurantProfilePage.jsx # Restaurant settings, FSSAI verification, map pin update
        │   ├── shelter/
        │   │   ├── BrowseFoodPage.jsx    # Real-time food feed with category, veg filters, and search
        │   │   ├── MyRequestsPage.jsx    # Active claims tracking, 4-digit pickup codes, status timelines
        │   │   ├── ShelterDashboard.jsx  # Shelter overview, meals claimed, nearby listings summary
        │   │   └── ShelterProfilePage.jsx# Shelter credentials, Darpan ID, capacity, service radius map
        │   └── shared/
        │       ├── NotificationsPage.jsx # System alerts, pickup updates, unread indicators
        │       └── SettingsPage.jsx      # Password modification, alert channels, security audit
        └── services/
            ├── api.js                    # Axios instance, auth interceptor, profile endpoints
            ├── donationApi.js            # Secured donation lifecycle API services (create, claim, pin, verify, cancel)
            ├── geocodingService.js       # Nominatim OpenStreetMap reverse and forward geocoding
            └── notificationApi.js        # Persistent notification API services (list, unread, markRead, delete)
```

---

## 3. Frontend / UI Architecture & Screen Specifications

The frontend implements 14 distinct pages, divided across public, authentication, restaurant-specific, shelter-specific, and shared domains.

### 3.1 Public Domain

#### `HomePage.jsx` (`frontend/src/pages/public/HomePage.jsx`)
- **Route**: `/`
- **Access**: Public (Unauthenticated and Authenticated).
- **Special Behavior**: Navigating to `/` triggers a complete session logout via `Navbar.jsx` to return the application to an unauthenticated showcase state.
- **Key Sections**:
  1. *Hero Section*: High-impact headline with `BlurText`, `ShinyText`, call-to-action buttons ("Start Donating Food" -> `/register`, "Explore Available Food" -> `/shelter/browse`), live stat badge ("Active in Mumbai Metropolitan Area").
  2. *Live Counters*: Metrics powered by `CountUp.jsx`: Meals Rescued (`14,250+`), Commercial Donors (`85+`), Partner Shelters (`42+`), Co2 Emissions Saved (`18.4 Tons`).
  3. *Problem & Solution Visualizer*: Side-by-side contrast between food waste crisis and MealMitra's rapid distribution model.
  4. *Feature Grid*: Built with `SpotlightCard.jsx`: Real-time Hyperlocal Matching, 4-Digit Verified Handoffs, FSSAI & Hygiene Compliance, Comprehensive Impact Analytics.
  5. *Call-to-Action Banner*: Quick onboarding redirect for institutional partners.

---

### 3.2 Authentication Domain

#### `LoginPage.jsx` (`frontend/src/pages/auth/LoginPage.jsx`)
- **Route**: `/login`
- **Purpose**: Authenticate existing restaurant managers and shelter operators.
- **Interactive Controls**:
  - **Quick Demo Access Switcher**: Two pre-configured buttons (`Restaurant Demo` and `Shelter / NGO Demo`) that log in instantly without entering credentials.
  - **Account Role Selector**: Radio-style pill button selecting `Restaurant` or `Shelter / NGO`.
  - **Email Field**: Text input, type `email`, required, placeholder `name@organization.com`.
  - **Password Field**: Text input, type `password`, required, placeholder `••••••••`.
  - **Submit Button**: `<Button variant="primary">Sign In</Button>`.
  - **Links**: `Forgot password?` (`/forgot-password`), `Register here` (`/register`).
- **Feedback & States**: Form validation banner on missing credentials, loading state on submit button.

#### `RegisterPage.jsx` (`frontend/src/pages/auth/RegisterPage.jsx`)
- **Route**: `/register`
- **Purpose**: Onboard new commercial kitchens or non-profit shelters.
- **Dynamic Fields by Role**:
  - **Role Selector**: `Restaurant / Kitchen` vs `Shelter / NGO`.
  - **Shared Fields**: Full Name, Email, Password, Confirm Password, Phone Number, Organization Name, Complete Physical Address.
  - **Restaurant Specific**: FSSAI License Number (14 digits).
  - **Shelter Specific**: NGO Registration / Darpan ID, Daily Beneficiary Count.
- **Validation**: Passwords match check, minimum 6 characters length check, required address fields.
- **Navigation Post-Submit**: Redirects to `/restaurant/dashboard` or `/shelter/dashboard` based on role.

#### `ForgotPasswordPage.jsx` (`frontend/src/pages/auth/ForgotPasswordPage.jsx`)
- **Route**: `/forgot-password`
- **Purpose**: Password recovery link request.
- **Input**: Email input field.
- **State Transition**: Switches to success state showing confirmation message and "Return to Login" button upon submission.

---

### 3.3 Restaurant Domain (Donor Workflows)

#### `RestaurantDashboard.jsx` (`frontend/src/pages/restaurant/RestaurantDashboard.jsx`)
- **Route**: `/restaurant/dashboard` (Guarded: `role === 'restaurant'`)
- **Metrics Displayed**:
  - *Active Listings*: Count of available surplus batches awaiting pickup.
  - *Meals Donated*: Cumulative meal units distributed.
  - *Rescued Food Value*: Estimated market value of conserved food.
  - *Completed Pickups*: Total number of claimed batches successfully handed over.
- **Actions**:
  - "Post New Donation" primary button linking to `/restaurant/donate`.
  - "Manage All Listings" link to `/restaurant/donations`.
- **Listings Preview**: Shows the 3 most recent donations with real-time status badges (`Available`, `Claimed`, `Completed`).

#### `DonateFoodPage.jsx` (`frontend/src/pages/restaurant/DonateFoodPage.jsx`)
- **Route**: `/restaurant/donate` (Guarded: `role === 'restaurant'`)
- **Purpose**: Create and publish a surplus food donation batch.
- **Location Guard Enforcement**: Before permitting form submission, checks whether the restaurant profile has configured coordinates in `user.location.coordinates`. If missing, renders a warning banner directing the donor to configure their profile first.
- **Form Fields**:
  - `foodName`: Text, required (e.g., "Paneer Butter Masala & Rice").
  - `category`: Select dropdown (`Cooked Meals`, `Raw Groceries`, `Bakery & Bread`, `Dairy`, `Beverages`).
  - `dietary`: Radio pills (`Vegetarian`, `Non-Vegetarian`, `Vegan`).
  - `quantity`: Number, required, minimum 1.
  - `unit`: Select dropdown (`meals`, `kg`, `packs`, `litres`, `boxes`).
  - `description`: Textarea, storage conditions & contents.
  - `preparedAt`: `datetime-local` input (defaults to current time).
  - `expiresAt`: `datetime-local` input (defaults to `now + 8 hours`).
  - `pickupInstructions`: Text input (e.g., "Gate 2 Service Dock").
  - `freshnessDeclaration`: Checkbox, required legal confirmation that food was prepared under sanitary conditions and stored properly.
- **Map Preview**: Displays a Leaflet preview map centered at the restaurant's configured pickup location.
- **Submission**: Calls `addDonation(payload, user)` in `DonationContext.jsx`, which delegates to `createDonation(payload)` in `services/donationApi.js` (`POST /api/donations`). Lifecycle notifications are generated exclusively on the backend during subsequent supported transitions (claims, releases, verifications), not upon initial creation. UI redirects to `/restaurant/donations` showing the batch in `'available'` status.
  > [!NOTE]
  > **Superseded Architecture Note**: In early prototypes, frontend called `publishDonation()` in `services/api.js` and dispatched simulated client-side alerts. As of Phase 7.3, `DonateFoodPage.jsx` uses `addDonation()` via `DonationContext`. `publishDonation` is maintained strictly as a backward-compatibility export alias in `donationApi.js`.

#### `MyDonationsPage.jsx` (`frontend/src/pages/restaurant/MyDonationsPage.jsx`)
- **Route**: `/restaurant/donations` (Guarded: `role === 'restaurant'`)
- **Purpose**: Live operational dispatch console for managing listings.
- **Filter Tabs**: `All Batches`, `Available`, `Claimed / Pending Pickup`, `Completed / Handed Over`.
- **Critical Interaction — Physical Pickup Verification**:
  - For batches in `claimed` state, the card displays a **"Verify & Complete Pickup"** button.
  - Clicking opens a verification modal prompting for the **4-digit Pickup Verification Code** presented by the shelter driver.
  - Input is submitted to `POST /api/donations/{id}/verify-pickup`. If the code matches the stored keyed HMAC-SHA256 digest, backend flips database status to `picked_up` (represented in frontend UI as "Completed / Handed Over"), records `completedAt`, wipes all PIN security fields (`pinHmac`, `pinSalt`, `pinNonce`, `pinCiphertext`), and triggers a persistent `pickup_verified` notification to the shelter.
  > [!NOTE]
  > **Superseded Architecture Note**: Initial prototypes compared input against a plaintext `verificationCode` database field. In Phase 7.3, this was replaced with constant-time HMAC-SHA256 verification and attempt-limited brute force protection.

#### `RestaurantProfilePage.jsx` (`frontend/src/pages/restaurant/RestaurantProfilePage.jsx`)
- **Route**: `/restaurant/profile` (Guarded: `role === 'restaurant'`)
- **Purpose**: Manage establishment credentials, contact numbers, and geospatial coordinates.
- **Interactive Map Pinning**: Integrates `<LocationPickerMap />`. Donors can drag the marker or click anywhere in Mumbai to set coordinates `[latitude, longitude]`. Reverse geocoding automatically fills the text address input.
- **Validation**: FSSAI 14-digit format verification indicator.

---

### 3.4 Shelter / NGO Domain (Recipient Workflows)

#### `ShelterDashboard.jsx` (`frontend/src/pages/shelter/ShelterDashboard.jsx`)
- **Route**: `/shelter/dashboard` (Guarded: `role === 'shelter'`)
- **Metrics Displayed**:
  - *Active Claims*: Batches currently reserved and awaiting pickup dispatch.
  - *Meals Distributed*: Total count of meals received and served.
  - *Nearby Opportunities*: Real-time count of available donations within the shelter's operational radius.
  - *Verified Status*: NGO Darpan compliance status badge.
- **Quick Links**: "Browse Available Food" (`/shelter/browse`), "View Active Requests" (`/shelter/requests`).

#### `BrowseFoodPage.jsx` (`frontend/src/pages/shelter/BrowseFoodPage.jsx`)
- **Route**: `/shelter/browse` (Guarded: `role === 'shelter'`)
- **Purpose**: Hyperlocal marketplace discovery for unreserved surplus food.
- **Filters & Search**:
  - Search bar: Real-time substring filter on food title, restaurant name, or pickup address.
  - Category Pills: `All`, `Cooked Meals`, `Raw Groceries`, `Bakery & Bread`, `Dairy`, `Beverages`.
  - Dietary Toggle: `Vegetarian Only` checkbox.
- **Donation Cards**: Renders items with quantity badges, expiry countdown timer, preparation time, and distance calculation.
- **Claim Workflow Modal**:
  - Clicking "Claim Food" opens `<Modal />`.
  - Prompts for `estimatedArrival` (e.g., "30 minutes", "1 hour") and optional `pickupNotes` (e.g., "Sending insulated van MH-02-CD-4421").
  - On confirmation (`POST /api/donations/{id}/claim`), receives the cryptographically generated **4-digit Pickup PIN**, transitions donation to `claimed`, and opens an in-place Claim Confirmation PIN Modal displaying the PIN and reservation details. The PIN is held strictly in runtime memory (`pickupPinsRef`), never written to localStorage or sessionStorage. The shelter operator may remain on the browse feed or click "Go to My Requests" (`/shelter/requests`).
  > [!NOTE]
  > **Superseded UX Note**: Earlier UX mockups specified an immediate automatic redirect to `/shelter/requests`. In Phase 7.3, this was replaced with an in-place confirmation modal to ensure the shelter operator sees and retains the 4-digit pickup PIN without context disruption.

#### `MyRequestsPage.jsx` (`frontend/src/pages/shelter/MyRequestsPage.jsx`)
- **Route**: `/shelter/requests` (Guarded: `role === 'shelter'`)
- **Purpose**: Operational tracker for reserved food batches.
- **Pickup PIN Display**: Provides a secure "View Pickup PIN" modal action. The authorized claimant retrieves their 4-digit PIN on demand (from runtime memory or re-retrieved via `GET /api/donations/{id}/pin`) to present to the restaurant dispatcher.
- **Status Progression**: Visual timeline from `Claimed / Awaiting Pickup` -> `Completed / Verified`.
- **Cancel Claim Action**: If the shelter cannot dispatch a vehicle, allows releasing the batch back to `available` state before expiration.

#### `ShelterProfilePage.jsx` (`frontend/src/pages/shelter/ShelterProfilePage.jsx`)
- **Route**: `/shelter/profile` (Guarded: `role === 'shelter'`)
- **Purpose**: Shelter verification details, NGO Darpan ID, daily meal capacity, and operational headquarters coordinates using `<LocationPickerMap />`.

---

### 3.5 Shared Authenticated Pages

#### `NotificationsPage.jsx` (`frontend/src/pages/shared/NotificationsPage.jsx`)
- **Route**: `/notifications` (Guarded: any authenticated role)
- **Features**: List of real-time activity events (e.g., "Donation Claimed by Anandam Shelter", "New Food Batch Available in Lower Parel").
- **Controls**: Filter tabs (`All Alerts`, `Unread`), "Mark All as Read" action button.

#### `SettingsPage.jsx` (`frontend/src/pages/shared/SettingsPage.jsx`)
- **Route**: `/settings` (Guarded: any authenticated role)
- **Features**: Update password form (Current, New, Confirm), toggle notification preferences (Email Alerts, SMS Alerts, Expiry Warnings, Weekly Digest).

---

## 4. Forms & Data Inputs Master Inventory

| Form Identifier | Field Name / Key | UI Control Type | Data Type | Required | Default Value | Validation & Rules | Storage / Destination |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **AUTH_LOGIN** | `role` | Button Pill | string | Yes | `'restaurant'` | `'restaurant'` \| `'shelter'` | `AuthContext.login` |
| **AUTH_LOGIN** | `email` | `<input type="email">` | string | Yes | `''` | Valid email format | `AuthContext.login` |
| **AUTH_LOGIN** | `password` | `<input type="password">` | string | Yes | `''` | Non-empty | `AuthContext.login` |
| **AUTH_REG** | `role` | Button Pill | string | Yes | `'restaurant'` | `'restaurant'` \| `'shelter'` | `AuthContext.register` |
| **AUTH_REG** | `name` | `<input type="text">` | string | Yes | `''` | Full name, non-empty | MongoDB User / Profile |
| **AUTH_REG** | `email` | `<input type="email">` | string | Yes | `''` | Unique email address | MongoDB User / Profile |
| **AUTH_REG** | `password` | `<input type="password">` | string | Yes | `''` | Min 6 characters | Hashed / Stored |
| **AUTH_REG** | `confirmPassword` | `<input type="password">` | string | Yes | `''` | Must equal `password` | Client validation only |
| **AUTH_REG** | `phone` | `<input type="tel">` | string | Yes | `''` | Valid phone format | Profile contact |
| **AUTH_REG** | `organizationName`| `<input type="text">` | string | Yes | `''` | Organization name | Profile details |
| **AUTH_REG** | `address` | `<textarea>` | string | Yes | `''` | Complete street address | Profile address |
| **AUTH_REG** | `fssaiLicense` | `<input type="text">` | string | Restaurant | `''` | 14-digit FSSAI number | Restaurant document |
| **AUTH_REG** | `ngoRegistration`| `<input type="text">` | string | Shelter | `''` | NGO Darpan / Reg ID | Shelter document |
| **AUTH_REG** | `beneficiaryCount`| `<input type="text">` | string | Shelter | `''` | E.g., '150-200 daily' | Shelter profile |
| **REST_DONATE** | `foodName` | `<input type="text">` | string | Yes | `''` | Max 120 chars | `donations.foodName` |
| **REST_DONATE** | `category` | `<select>` | string | Yes | `'Cooked Meals'`| Cooked, Raw, Bakery, Dairy, etc. | `donations.category` |
| **REST_DONATE** | `dietary` | Radio Pills | string | Yes | `'Vegetarian'` | Veg, Non-Veg, Vegan | `donations.dietary` |
| **REST_DONATE** | `quantity` | `<input type="number">`| number | Yes | `''` | Positive number > 0 | `donations.quantity` |
| **REST_DONATE** | `unit` | `<select>` | string | Yes | `'meals'` | meals, kg, packs, litres, boxes | `donations.unit` |
| **REST_DONATE** | `description` | `<textarea>` | string | No | `''` | Storage specs, allergies | `donations.description` |
| **REST_DONATE** | `preparedAt` | `<input type="datetime-local">` | ISO string | Yes | Current datetime | Valid ISO timestamp | `donations.preparedAt` |
| **REST_DONATE** | `expiresAt` | `<input type="datetime-local">` | ISO string | Yes | `now + 8 hours` | Must be > `preparedAt` | `donations.expiresAt` |
| **REST_DONATE** | `pickupInstructions` | `<input type="text">` | string | No | `'Report to dock'` | Gate, contact person | `donations.pickupInstructions`|
| **REST_DONATE** | `freshnessDeclaration`| `<input type="checkbox">` | boolean | Yes | `false` | Must be `true` | Legal declaration |
| **SHEL_CLAIM** | `estimatedArrival` | `<select>` | string | Yes | `'30 minutes'` | 15m, 30m, 1h, 2h | `donations.claimDetails` |
| **SHEL_CLAIM** | `pickupNotes` | `<textarea>` | string | No | `''` | Driver info, vehicle number | `donations.claimDetails` |
| **REST_VERIFY** | `verificationCode`| `<input type="text">` | string | Yes | `''` | Exactly 4 numeric digits | Verified via keyed HMAC-SHA256 |
| **PROFILE_GEO** | `latitude` | Map Marker Click | float | Yes | `19.0760` (Mumbai)| -90.0 to +90.0 | `location.coordinates[1]`|
| **PROFILE_GEO** | `longitude` | Map Marker Click | float | Yes | `72.8777` (Mumbai)| -180.0 to +180.0 | `location.coordinates[0]`|

---

## 5. Backend Architecture & REST API Specifications

The backend is built with **FastAPI** using an asynchronous application factory pattern mounted at `/api`.

### 5.1 Mounted Routers & Endpoints

#### Authentication Endpoints (`backend/app/routes/auth.py`)
- **`POST /api/auth/register`**
  - **Security**: Requires `Authorization: Bearer <firebase_id_token>`.
  - **Purpose**: Creates verified MealMitra user profile after client authenticates with Firebase (Email/Password or Google Sign-In).
  - **Request Body**:
    ```json
    {
      "role": "restaurant",
      "name": "Vikram Sethi",
      "organizationName": "The Royal Kitchen & Caterers",
      "phone": "+91 98201 44521",
      "address": "42 Senapati Bapat Marg, Lower Parel, Mumbai",
      "fssaiLicense": "11521018000452",
      "ngoRegistration": null,
      "beneficiaryCount": null
    }
    ```
  - **Validation & Business Logic**:
    - Validates Firebase ID token signature, expiry, issuer (`https://securetoken.google.com/<projectId>`), and audience (`FIREBASE_PROJECT_ID`).
    - Validates role strictly against `Literal["restaurant", "shelter"]` (rejects invalid roles with HTTP 422).
    - Checks for duplicate registration by `uid` or normalized email in MongoDB `users` (rejects duplicates with HTTP 409 Conflict).
    - Writes to MongoDB `users` and the corresponding `restaurants` or `shelters` collection. Uses MongoDB multi-document transactions when supported; falls back to safe sequential write with compensating rollback on failure.
  - **Response**: Created `UserProfileResponse` (HTTP 201 Created).

- **`GET /api/auth/me`**
  - **Security**: Requires `Authorization: Bearer <firebase_id_token>`.
  - **Purpose**: Retrieves the authenticated user's profile and immutable role.
  - **Responses**:
    - **Registered User**: Returns `HTTP 200 OK` with full user profile document.
    - **Unregistered Firebase User** (e.g. first-time Google sign-in): Returns `HTTP 404 Not Found` with standardized JSON payload:
      ```json
      {
        "detail": {
          "code": "USER_NOT_REGISTERED",
          "message": "Authenticated with Firebase but MealMitra profile is not yet registered.",
          "uid": "<firebase_uid>",
          "email": "<user_email>",
          "needs_registration": true
        }
      }
      ```
      This structured payload is reliably recognized by frontend client state to trigger role selection modal.

---

#### Base & Health
- **`GET /api/health`**
  - **Purpose**: System health monitor and MongoDB Atlas connectivity check.
  - **Response Body**:
    ```json
    {
      "status": "healthy",
      "database": "connected",
      "timestamp": "2026-11-22T22:00:00Z"
    }
    ```

- **`GET /api/database/test-connection`**
  - **Purpose**: Diagnostic probe executing `ping` command against MongoDB cluster.
  - **Response**: Confirms database connectivity, active collection names, and server round-trip latency.

---

#### Profile Endpoints (`backend/app/routes/profile.py`)
- **`GET /api/profile/{user_id}`**
  - **Path Parameters**: `user_id` (string).
  - **Response Body**: Returns `UserProfile` including name, organizationName, address, contact, license, and GeoJSON `location`.
  - **Fallback**: If MongoDB is unreachable or record is not yet synced, delivers mock demographic fixture matching user ID.

- **`PUT /api/profile/{user_id}/location` (and `PUT /api/profile/{user_id}`)**
  - **Security**: Requires `Authorization: Bearer <firebase_id_token>`.
  - **Authorization Enforcement**: Validates that `current_user["uid"] == user_id`. If user A attempts to update user B's profile, returns `HTTP 403 Forbidden`.
  - **Purpose**: Update latitude, longitude, and physical street address.
  - **Strict Role Immutability**: `role` is strictly excluded from `update_fields` and cannot be modified post-registration. The user's role is queried directly from MongoDB.
  - **Request Body**:
    ```json
    {
      "address": "42 Senapati Bapat Marg, Lower Parel, Mumbai, Maharashtra 400013",
      "location": {
        "type": "Point",
        "coordinates": [72.8295, 18.9986]  // GeoJSON order: [lon, lat]
      },
      "organizationName": "The Royal Kitchen & Caterers",
      "phone": "+91 98201 44521"
    }
    ```
  - **Database Logic**: Updates document in `users` and the corresponding role collection (`restaurants` or `shelters`). Returns updated `UserProfile`.


---

#### Donations Endpoints (`backend/app/routes/donations.py`)

> [!NOTE]
> **Implementation Status (Phase 7.2 Completed)**: All donation lifecycle endpoints are fully implemented and verified with automated test suites. Creation, claiming, pickup verification, claim release/cancellation, and PIN re-retrieval are secured with Firebase ID tokens and MongoDB role validation.

- **`GET /api/donations`** *(Implemented)*
  - **Query Parameters**:
    - `restaurant_id` (optional): Filter by restaurant ID.
    - `status_filter` (optional): Filter by `'all'`, `'available'`, `'claimed'`, `'picked_up'`.
    - `category` (optional): Filter by food category.
    - `dietary` (optional): Filter by dietary classification.
  - **Security**: Public.
  - **Business Logic**: Automatically excludes expired donations from `'available'` listings. Strips all internal PIN hashes, salts, and attempt counters.
  - **Response**: Array of `DonationResponse` objects.

- **`POST /api/donations`** *(Implemented & Hardened)*
  - **Security**: Requires `Authorization: Bearer <firebase_id_token>` with role `'restaurant'`.
  - **Purpose**: Publish new surplus food batch.
  - **Business Logic**:
    - Derives restaurant ownership (`restaurantId`, `restaurantName`) strictly from authenticated MongoDB profile; ignores client-supplied values.
    - Validates that `expiresAt` is later than the current UTC time and later than `preparedAt`.
    - Validates GeoJSON coordinate range: longitude `[-180, 180]`, latitude `[-90, 90]`.
    - Generates unique ID (`DON-2026-XXXXXX`) and initializes status `'available'`.
  - **Response**: Created `DonationResponse` (HTTP 201 Created).

- **`GET /api/donations/nearby`** *(Implemented)*
  - **Query Parameters**:
    - `latitude` (float, required): -90.0 to 90.0.
    - `longitude` (float, required): -180.0 to 180.0.
    - `radius_km` (float, optional, default: 10.0, max: 100.0).
  - **Security**: Public / Authenticated.
  - **Backend Logic**: Executes MongoDB `$nearSphere` geospatial query on `pickupLocation` using the native `2dsphere` index. Filters `status == 'available'` and `expiresAt > now_utc`. Excludes expired and claimed items.
  - **Response**: Array of `DonationResponse` objects within the specified radius.

- **`GET /api/donations/{donation_id}`** *(Implemented)*
  - **Path Parameters**: `donation_id` (string).
  - **Security**: Public.
  - **Business Logic**: Returns single donation document. If expired while available, status is reported as `'expired'`. Strips internal PIN fields.
  - **Response**: `DonationResponse` (HTTP 200 OK) or HTTP 404 Not Found.

- **`POST /api/donations/{donation_id}/claim`** *(Implemented)*
  - **Security**: Requires `Authorization: Bearer <firebase_id_token>` with role `'shelter'`.
  - **Purpose**: Shelter claims an available surplus food donation batch.
  - **Request Body**: `DonationClaimRequest` (`pickupNotes: Optional[str]`, `estimatedArrival: Optional[str]`).
  - **Business Logic**:
    - Validates shelter role from MongoDB `users`. Derives `shelterId`, `shelterName`, and `contactPhone` strictly from profile.
    - Atomic reservation: executes MongoDB `find_one_and_update` on `{"id": donation_id, "status": "available", "expiresAt": {"$gt": now_iso}}` to eliminate concurrent claim race conditions.
    - Returns HTTP 409 Conflict if already claimed, cancelled, or expired.
    - Generates cryptographically secure 4-digit numeric PIN (`generate_pickup_pin()`).
    - Generates a fresh unique `claimSessionId` (e.g., `'cs-XXXXXXXXXXXX'`) to ensure distinct notification idempotency for this claim session.
    - Computes keyed HMAC-SHA256 digest with a fresh 16-byte random salt (`pinHmac`, `pinSalt`) and encrypts the PIN using AES-256-GCM with a fresh 12-byte nonce and AAD binding (`pinNonce`, `pinCiphertext`).
    - Dispatches a persistent `'claim'` notification to the donor restaurant.
  - **Response**: `DonationClaimResponse` containing all donation details plus `pickupPin: str` delivered exclusively to the claimant.

- **`GET /api/donations/{donation_id}/pin`** *(Implemented)*
  - **Security**: Requires `Authorization: Bearer <firebase_id_token>`.
  - **Purpose**: Allows the claiming shelter to re-retrieve its 4-digit pickup PIN upon page refresh.
  - **Business Logic**: Validates that caller is the registered claiming shelter (`current_user["uid"] == donation.claimedBy.shelterId` or profile ID). Rejects unauthorized shelters or restaurants with HTTP 403 Forbidden. Decrypts `pinCiphertext` via AES-256-GCM using stored `pinNonce` and bound AAD (`donation_id:shelter_id`), returning `{"donationId": id, "pickupPin": pin, "status": "claimed"}`.

- **`POST /api/donations/{donation_id}/verify-pickup`** *(Implemented)*
  - **Security**: Requires `Authorization: Bearer <firebase_id_token>` with role `'restaurant'`.
  - **Purpose**: Donor restaurant verifies the 4-digit pickup PIN presented by the shelter driver at physical handoff.
  - **Request Body**: `PickupVerifyRequest` (`verificationCode: str`).
  - **Business Logic**:
    - Validates that caller is the original donor restaurant owner (`restaurantId == current_user["uid"]` or profile ID). Rejects non-owners with HTTP 403.
    - Verifies status is `'claimed'` and donation has not expired (HTTP 409 if invalid).
    - Enforces rate limiting: max 5 failed attempts per donation (`pinFailedAttempts >= 5` returns HTTP 429 Too Many Requests).
    - Constant-time hash verification using `hmac.compare_digest` with keyed HMAC-SHA256. On incorrect PIN, atomically increments failed attempts and returns HTTP 400 Bad Request with remaining attempts.
    - On valid PIN: sets `status = "picked_up"`, records `completedAt`, sets `pinVerified = True`, invalidates all PIN security fields (`pinHmac: None`, `pinSalt: None`, `pinNonce: None`, `pinCiphertext: None`), and dispatches a persistent `'pickup_verified'` notification to the claiming shelter.
  - **Response**: Updated `DonationResponse` with `status: "picked_up"`.

- **`POST /api/donations/{donation_id}/cancel`** *(Implemented)*
  - **Security**: Requires `Authorization: Bearer <firebase_id_token>`.
  - **Purpose**: Cancel a donation listing or release an active reservation.
  - **Request Body**: `DonationCancelRequest` (`reason: Optional[str]`).
  - **Business Logic**:
    - Completed donations (`status == "picked_up"`) cannot be cancelled (HTTP 400).
    - If caller is donor restaurant: marks `status = "cancelled"`, stores cancellation reason and timestamp, invalidates PIN.
    - If caller is claiming shelter: releases reservation (`claimedBy: None`, invalidates PIN). Returns `status = "available"` if unexpired, or `"expired"` if past `expiresAt`.
    - Third parties receive HTTP 403 Forbidden.
  - **Response**: Updated `DonationResponse`.

---

## 6. Database Architecture & Schema Specifications

The database engine is **MongoDB Atlas**. Database name defaults to `mealmitra`.

### 6.1 Coordinate Convention Standard
> **CRITICAL GEOSPATIAL DISTINCTION**:
> - **MongoDB & GeoJSON (RFC 7946)**: Array order MUST be `[longitude, latitude]`.
>   Example: `[72.8295, 18.9986]` (Mumbai).
> - **Leaflet UI & Nominatim**: Array order is `[latitude, longitude]`.
>   Example: `[18.9986, 72.8295]`.
> The frontend and backend explicitly translate between these conventions at API and Map boundary layers.

---

### 6.2 Collections Breakdown

#### Collection: `restaurants`
- Stores commercial kitchen donor profiles.
- **Fields**:
  - `_id`: ObjectId.
  - `id`: string (e.g., `'user-rest-101'`).
  - `name`: string (Contact person name).
  - `organizationName`: string (Business/Restaurant name).
  - `email`: string (Unique index).
  - `phone`: string.
  - `address`: string.
  - `fssaiLicense`: string (14-digit legal food safety identifier).
  - `location`: GeoJSON Point Object:
    - `type`: string (`"Point"`).
    - `coordinates`: array of floats `[longitude, latitude]`.
  - `openingHours`: string.
  - `createdAt`: ISO datetime string.
- **Indexes**:
  - `email`: `{ unique: true }`
  - `location`: `"2dsphere"`

#### Collection: `shelters`
- Stores verified NGOs, orphanages, and food distribution charities.
- **Fields**:
  - `_id`: ObjectId.
  - `id`: string (e.g., `'user-shel-202'`).
  - `name`: string.
  - `organizationName`: string.
  - `email`: string (Unique index).
  - `phone`: string.
  - `address`: string.
  - `ngoRegistration`: string (Govt registration or NGO Darpan number).
  - `beneficiaryCount`: string.
  - `serviceRadius`: string.
  - `location`: GeoJSON Point Object (`[longitude, latitude]`).
  - `vehicleAvailable`: boolean.
  - `storageFacilities`: string.
  - `createdAt`: ISO datetime string.
- **Indexes**:
  - `email`: `{ unique: true }`
  - `location`: `"2dsphere"`

#### Collection: `donations`
- Stores individual surplus food batch postings.
- **Fields**:
  - `_id`: ObjectId.
  - `id`: string (e.g., `'DON-2026-081'`, unique).
  - `restaurantId`: string (Firebase UID / profile ID of donor restaurant).
  - `restaurantName`: string.
  - `foodName`: string.
  - `category`: string (`'Cooked Meals'`, `'Raw Groceries'`, `'Bakery & Bread'`, `'Dairy'`, `'Beverages'`).
  - `dietary`: string (`'Vegetarian'`, `'Non-Vegetarian'`, `'Vegan'`).
  - `quantity`: integer/float.
  - `unit`: string (`'meals'`, `'kg'`, `'packs'`, `'litres'`, `'boxes'`).
  - `description`: string.
  - `preparedAt`: ISO datetime string.
  - `expiresAt`: ISO datetime string.
  - `pickupAddress`: string.
  - `pickupLocation`: GeoJSON Point Object (`[longitude, latitude]`).
  - `pickupInstructions`: string.
  - `freshnessDeclaration`: boolean.
  - `status`: string (`'available'` | `'claimed'` | `'picked_up'` | `'cancelled'` | `'expired'`). Note: Backend database and API use `'picked_up'`; frontend display label is "Completed / Handed Over".
  - `claimedBy`: object (Embedded subdocument, nullable). For real registered users, `shelterId` corresponds to their authentic Firebase UID (legacy demo fixtures may use mock IDs). Contains:
    - `shelterId`: string (Claimant Firebase UID)
    - `shelterName`: string (Registered organization name)
    - `contactPhone`: string (Contact telephone number)
    - `notes`: string (Volunteer or vehicle logistics notes)
    - `expectedPickupTime`: string (Estimated arrival window, default `'30 minutes'`)
  - `claimedAt`: ISO datetime string (nullable).
  - `claimSessionId`: string (Unique UUID per claim session, e.g. `'cs-XXXXXXXXXXXX'`; enables transition-specific notification idempotency across repeated claims/releases).
  - `pinHmac`: string (Keyed HMAC-SHA256 hex digest, nullable; wiped upon completion/cancellation).
  - `pinSalt`: string (Random 16-byte hex salt, nullable; wiped upon completion/cancellation).
  - `pinNonce`: string (12-byte fresh nonce hex for AES-256-GCM, nullable; wiped upon completion/cancellation).
  - `pinCiphertext`: string (AES-256-GCM encrypted PIN hex bound to `donation_id:shelter_id` AAD, nullable).
  - `pinFailedAttempts`: integer (0 to 5, atomic brute-force protection counter).
  - `maxPinAttempts`: integer (Constant 5).
  - `pinVerified`: boolean (True upon verified handoff).
  - `estimatedArrival`: string (nullable).
  - `pickupNotes`: string (nullable).
  - `completedAt`: ISO datetime string (nullable).
  - `cancellationReason`: string (nullable).
  - `createdAt`: ISO datetime string.
- **Indexes**:
  - `pickupLocation`: `"2dsphere"`
  - `status`: 1
  - `restaurantId`: 1
  - `expiresAt`: 1
  - `[("status", 1), ("expiresAt", 1)]`: compound index for active listing queries
  - `id`: `{ unique: true }`
> [!NOTE]
> **Superseded Security Note**: In early prototypes, a plaintext `verificationCode` field was stored in the database. In Phase 7.3, this was replaced with dual-layer cryptography (keyed HMAC-SHA256 for verification and AES-256-GCM for claimant recovery) and `claimSessionId` was added in Phase 7.4.3.1.

#### Collection: `notifications`
- Stores persistent transactional and broadcast notices for authenticated users.
- **Fields**:
  - `id`: unique string (`notif-{uuid}`).
  - `recipientId`: string (Firebase UID of intended recipient).
  - `donationId`: string or null (Associated donation identifier for lifecycle events).
  - `idempotencyKey`: string or null (Transition-specific idempotency key, e.g. `{donationId}:claim:{claimSessionId}`).
  - `type`: string (`'claim'`, `'food_available'`, `'pickup_verified'`, `'donation_cancelled'`, `'claim_released'`, `'donation_expired'`, `'system'`, `'info'`, `'success'`).
  - `title`: string (2-120 chars).
  - `message`: string (2-500 chars).
  - `link`: string or null (safe internal route link, e.g. `/shelter/requests`).
  - `read`: boolean (default `false`).
  - `createdAt`: ISO 8601 UTC datetime string.
- **Indexes**:
  - `[("recipientId", 1), ("createdAt", -1)]` (fast newest-first paginated retrieval per recipient)
  - `[("recipientId", 1), ("read", 1)]` (fast unread-count aggregation per recipient)
  - `[("id", 1)]` (`unique=True`, duplicate-free verified uniqueness)
  - `[("recipientId", 1), ("idempotencyKey", 1)]` (`unique=True`, `sparse=True`, ensures duplicate-free notification dispatch even during concurrent retries)
> [!NOTE]
> **Idempotency Architecture**: Notification triggers use `claimSessionId` to generate distinct idempotency keys across repeated claim/release cycles for the same donation batch (e.g. `DON-081:claim:cs-abc123`), preventing legitimate subsequent claims by other shelters from being suppressed.

---

## 7. Maps, Geolocation & Hyperlocal Matching Engine

### 7.1 Map Framework Implementation
- Integrated using **Leaflet 1.9.4** and **React-Leaflet 5.0.0**.
- Component: `LocationPickerMap.jsx` (`frontend/src/components/common/LocationPickerMap.jsx`).
- Leaflet CSS loaded globally in `frontend/index.html`:
  ```html
  <link rel="stylesheet" href="https://unpkg.com/leaflet@1.9.4/dist/leaflet.css" />
  ```
- Tile Layer: OpenStreetMap standard tiles (`https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png`).
- Interactive Features:
  - Draggable Pin: User drags marker to set pickup point.
  - Click-to-Pin: Clicking anywhere on map repositions marker.
  - Current Geolocation: "Use My Current Location" button invoking browser `navigator.geolocation.getCurrentPosition`.

### 7.2 Geocoding Service (`geocodingService.js`)
- Communicates with **Nominatim OpenStreetMap REST API**.
- **Reverse Geocoding** (`reverseGeocode(lat, lon)`): Translates coordinates into human-readable street addresses:
  ```
  GET https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat={lat}&lon={lon}
  ```
- **Forward Geocoding** (`searchAddress(query)`): Autocompletes addresses when user types:
  ```
  GET https://nominatim.openstreetmap.org/search?format=jsonv2&q={query}&countrycodes=in&limit=5
  ```

### 7.3 Distance Calculation (Haversine Formula)
Implemented in Python (`backend/app/routes/donations.py`) and JavaScript (`frontend/src/context/DonationContext.jsx`):
$$d = 2r \arcsin\left(\sqrt{\sin^2\left(\frac{\Delta \phi}{2}\right) + \cos(\phi_1)\cos(\phi_2)\sin^2\left(\frac{\Delta \lambda}{2}\right)}\right)$$
Where $r = 6371\text{ km}$, $\phi$ is latitude in radians, and $\lambda$ is longitude in radians.

---

## 8. Cards, Tables, Modals & Data Displays

### 8.1 Metric Widgets (`MetricCard.jsx`)
- Container styled with Stripe-inspired borders (`border-[#e3e8ee]`, `shadow-stripe-1`).
- Displays: Title, large numerical value (often animated with `CountUp`), subtext trend indicator, and colored icon container.

### 8.2 Surplus Food Listing Cards (`BrowseFoodPage.jsx`, `MyDonationsPage.jsx`)
- Interactive cards built with `SpotlightCard.jsx` to trace cursor radial gradient.
- Visual Badges:
  - Category Badge (`Cooked Meals` -> Amber, `Dairy` -> Sky, `Raw` -> Emerald).
  - Dietary Indicator (`Veg` -> Green dot, `Non-Veg` -> Red dot).
  - Expiry Warning: Turns amber when `< 3 hours` remaining, red when `< 1 hour`.
- Actions:
  - Shelter view: "Claim Food" button opens Claim Confirmation Modal.
  - Restaurant view: "Verify Pickup" button opens OTP Verification Modal.

### 8.3 Modals (`Modal.jsx`)
- Built with accessible backdrop blur (`bg-slate-900/40 backdrop-blur-xs`).
- Transitions smoothly; supports ESC key close and outside click dismissal.

---

## 9. Complete End-to-End Application Workflows

### 9.1 Workflow: Restaurant Food Donation Creation
```
[Restaurant Manager]
       │
       ▼
1. Navigates to /restaurant/donate
       │
       ▼
2. System checks user.location.coordinates in AuthContext
   ├── Missing Coordinates -> Render warning & block submission
   └── Coordinates Exist -> Load form & render Leaflet pickup map preview
       │
       ▼
3. Donor inputs food details, quantity, expiry time, checks Freshness Declaration
       │
       ▼
4. Submits form
       │
       ▼
5. Frontend calls addDonation(payload, user) in DonationContext.jsx -> createDonation() in services/donationApi.js -> POST /api/donations
       │
       ▼
6. Backend validates expiry > prepared, constructs GeoJSON Point, inserts into MongoDB, and returns sanitized DonationResponse
       │
       ▼
7. UI redirects to /restaurant/donations showing batch in 'available' status (lifecycle notifications are not dispatched upon initial posting; they occur on subsequent claims/releases)
```
> [!NOTE]
> **Superseded Architecture Note**: Earlier drafts indicated `publishDonation()` in `services/api.js` dispatched simulated client-side push alerts to nearby shelters. As implemented in Phase 7.3 and 7.4, `DonateFoodPage.jsx` delegates to `DonationContext.addDonation()` and backend creates notifications only during subsequent lifecycle events (claim, release, verify).

---

### 9.2 Workflow: Shelter Surplus Discovery & Claiming
```
[Shelter Operator]
       │
       ▼
1. Navigates to /shelter/browse
       │
       ▼
2. Filters by category ('Cooked Meals') and checks 'Vegetarian Only'
       │
       ▼
3. Clicks "Claim Food" on donation card
       │
       ▼
4. Claim Modal prompts for Estimated Arrival ('30 minutes') & Pickup Notes
       │
       ▼
5. Clicks "Confirm Reservation"
       │
       ▼
6. Frontend calls POST /api/donations/{id}/claim via donationApi.claimDonation()
       │
       ▼
7. Backend:
   - Validates batch is still 'available' and unexpired
   - Generates cryptographically secure 4-digit numeric PIN (e.g., '8294')
   - Generates fresh claimSessionId for transition idempotency
   - Computes keyed HMAC-SHA256 (pinHmac, pinSalt) and AES-256-GCM cipher (pinNonce, pinCiphertext)
   - Atomically updates status = 'claimed' with claimedBy subdocument
   - Dispatches persistent 'claim' notification to donor restaurant
   - Returns DonationClaimResponse containing plaintext pickupPin
       │
       ▼
8. BrowseFoodPage displays in-place Claim Confirmation PIN Modal with '8294' (held in runtime memory pickupPinsRef, never written to localStorage). Operator may continue browsing or navigate to /shelter/requests
```
> [!NOTE]
> **Superseded UX Note**: Early mockups specified an immediate automatic redirect to `/shelter/requests`. In Phase 7.3, this was replaced with an in-place confirmation modal to guarantee the shelter operator sees and can copy the 4-digit pickup PIN without page context disruption.

---

### 9.3 Workflow: Physical Handoff & Code Verification
```
[Shelter Driver arrives at Restaurant Kitchen Dock]
       │
       ▼
1. Driver presents 4-digit verification code ('8294') to Kitchen Dispatcher
       │
       ▼
2. Restaurant Manager opens /restaurant/donations
       │
       ▼
3. Clicks "Verify & Complete Pickup" on claimed batch
       │
       ▼
4. Verification Modal prompts for 4-digit code
       │
       ▼
5. Manager enters '8294' -> calls POST /api/donations/{id}/verify-pickup with { "verificationCode": "8294" }
       │
       ▼
6. Backend verifies PIN via keyed HMAC-SHA256 in constant time:
   ├── Mismatch -> Atomically increments pinFailedAttempts. If attempts < 5, returns HTTP 400 Bad Request with remaining attempts. If attempts >= 5, locks verification and returns HTTP 429 Too Many Requests.
   └── Match -> Sets status = 'picked_up', records completedAt, sets pinVerified = true, clears all PIN security fields (pinHmac, pinSalt, pinNonce, pinCiphertext), and dispatches 'pickup_verified' notification to claiming shelter.
       │
       ▼
7. Batch moves to 'Completed / Handed Over' tab (database status: 'picked_up'); cumulative meal impact metrics increment
```
> [!NOTE]
> **Superseded Security Note**: Storing plaintext `verificationCode` in the database and checking via simple equality was superseded in Phase 7.3 by constant-time keyed HMAC-SHA256 verification, brute-force lockout, and post-verification PIN wiping.

---

## 10. Authentication, Authorization & Security Architecture

### 10.1 Client-Side Session State
- State managed globally by `AuthContext.jsx`.
- Persists user object to `localStorage` key `'mealmitra_user'`.
- Two built-in demo profiles for instant demonstration:
  - `DEMO_USERS.restaurant` (`contact@royalkitchen.com`, The Royal Kitchen & Caterers).
  - `DEMO_USERS.shelter` (`info@anandamfoundation.org`, Anandam Food Relief Shelter).

### 10.2 Role-Based Route Protection (`ProtectedRoute.jsx`)
- Wrapped around private routes in `App.jsx` (`/restaurant/*`, `/shelter/*`, `/notifications`, `/settings`).
- **Multi-Tier Route Protection Lifecycle**:
  1. *Loading & Session Restoration Gate*: While `loading || authLoading` is true, displays a security credentials verification spinner (`Verifying security credentials...`) to avoid briefly exposing protected content before authentication and role verification finish.
  2. *Incomplete Profile Protection*: If `needsProfileRegistration || user.needsRegistration || !isProfileComplete`, prevents dashboard access and redirects the user to `/login` with `state: { from: location, needsProfileRegistration: true }`. The active Firebase session is retained without logging out.
  3. *Unauthenticated Redirection*: If `!isAuthenticated || !user`, redirects the user to `/login` preserving the target path in `state: { from: location }`.
  4. *Role-Based Boundary Enforcement*: If `allowedRole && role !== allowedRole`, automatically bounces the user to their authorized dashboard (`/restaurant/dashboard` for restaurants, `/shelter/dashboard` for shelters). Role is derived exclusively from the authoritative MongoDB profile, never client input.
  5. *Demo Account Compatibility*: Demo accounts (`isDemo: true`) are fully authenticated and governed by the same role boundary checks.
  6. *Public Route Exemption*: Landing page (`/`), Login (`/login`), Register (`/register`), and Forgot Password (`/forgot-password`) are registered outside `ProtectedRoute` and remain publicly accessible.

### 10.3 Dynamic Navbar Lifecycle (`Navbar.jsx`)
- 3 distinct visual states:
  1. *Unauthenticated*: Shows Features, Impact, About, Login, and "Join Network" CTA.
  2. *Restaurant Authenticated*: Shows Dashboard, Donate Food, My Donations, Profile, Notifications, and Org Pill.
  3. *Shelter Authenticated*: Shows Dashboard, Browse Food, My Claims, Profile, Notifications, and Org Pill.
- **Auto-Logout Trigger**: Visiting the public landing page (`/`) automatically resets user state to unauthenticated to facilitate public stakeholder demonstrations.

### 10.4 Security & Firebase Token Verification Architecture
- **Dual-Mode Firebase Token Verifier** (`backend/app/utils/firebase_auth.py`):
  - Primary Mode: Uses `firebase_admin.auth.verify_id_token` when initialized with a service account file or ADC.
  - Zero-Secret Fallback Mode: Uses `google.oauth2.id_token.verify_firebase_token` with Google's public x509 certs when running locally without a service account JSON.
  - Strictly validates token signature, expiry timestamp, audience (`FIREBASE_PROJECT_ID`), and issuer (`https://securetoken.google.com/<projectId>`).
  - Missing, expired, or tampered tokens return `HTTP 401 Unauthorized`.
- **Role Immutability Enforcement**:
  - `role` (`restaurant` or `shelter`) is established during `POST /api/auth/register` and cannot be modified by ordinary profile update calls.
- **Data Consistency & Compensating Rollback**:
  - Atomic multi-document transactions used when MongoDB replica sets support sessions.
  - If transactions are unsupported (e.g. standalone or fallback mode), safe sequential dual-writes execute with compensating rollback (deletes the newly created `users` document if role collection write fails).
- **CORS Middleware** (`backend/app/main.py`):
  - Allowed Origins: `http://localhost:5173`, `http://127.0.0.1:5173`, `http://localhost:3000`.
  - Allowed Methods: `GET`, `POST`, `PUT`, `PATCH`, `DELETE`, `OPTIONS`.
  - Allowed Headers: `*`, with `allow_credentials=True`.
- **Environment Secrets Isolation**: No credentials or private keys committed to Git. `*serviceAccountKey*.json` and `*firebase*.json` are explicitly ignored in `.gitignore`.

### 10.5 Frontend Firebase Authentication Architecture & Integration Roadmap
- **Phase 1: Firebase Client Configuration & Dependencies (COMPLETED)**:
  - Installed and declared `"firebase": "^13.3.0"` in `frontend/package.json`.
  - Created `frontend/src/config/firebase.js`:
    - Singleton application initialization using `getApps().length === 0 ? initializeApp(firebaseConfig) : getApp()`.
    - Instantiates and exports `app`, `auth` (`getAuth(app)`), and `googleProvider` (`new GoogleAuthProvider()`).
    - Configured Google OAuth provider with `prompt: 'select_account'` for account switching flexibility.
    - Environment validation ensures required keys (`VITE_FIREBASE_API_KEY`, `VITE_FIREBASE_AUTH_DOMAIN`, `VITE_FIREBASE_PROJECT_ID`, `VITE_FIREBASE_APP_ID`) are non-empty.
    - Dual runtime environment fallback (`import.meta?.env` with fallback to `process.env`) prevents runtime breakage in standalone Node / test runners.
    - Production build verification: `npm run build` completed cleanly in 8.35s with zero bundling or syntax warnings.
- **Phase 2: Axios Interceptor & Authentication API Services (COMPLETED)**:
  - Refactored `frontend/src/services/api.js`:
    - **Axios Request Interceptor**: Explicitly checks `config.requiresAuth`. Automatically fetches Firebase ID token dynamically on-demand using `auth.currentUser.getIdToken()` and sets `Authorization: Bearer <token>`.
    - **Zero LocalStorage Token Storage**: Tokens are strictly managed in memory/IndexedDB by the Firebase Client SDK; never written to `localStorage`.
    - **Resilient Fallback**: Missing Firebase sessions (`auth.currentUser === null`) and token refresh exceptions are handled without crashing the frontend.
    - **Strict Demo Mode Isolation**: `isDemoSession(config)` inspects `config.isDemo`, header markers, and `localStorage` (`user.isDemo`, `user-rest-101`, `user-shel-202`). Demo requests are strictly stripped of Bearer credentials even if a Firebase user is logged into the browser session.
    - **Auth API Helpers**:
      - `getMe(config)`: `GET /api/auth/me` with `requiresAuth: true`. Preserves response and error structures, including `error.response.data.detail.code === "USER_NOT_REGISTERED"`.
      - `registerUserProfile(profileData, config)`: `POST /api/auth/register` with `requiresAuth: true`.
    - **Existing Helper Audit**:
      - `saveRestaurantLocation`: Marked with `requiresAuth: true` to match backend `PUT /api/profile/{user_id}/location`.
      - `saveShelterLocation`: Marked with `requiresAuth: true` to match backend `PUT /api/profile/{user_id}/location`.
      - `getRestaurantProfile`, `getShelterProfile`, `publishDonation`, `getDonations`: Preserved as public endpoints (`requiresAuth: false`).
    - **Verification**: All 6 interceptor, auth, and demo-isolation unit tests passed in `verify_phase2_api.mjs`. Production build passed in 5.70s (`✓ 2634 modules transformed`).
- **Phase 3: AuthContext Refactoring & Authentication Session Lifecycle (COMPLETED)**:
  - Refactored `frontend/src/context/AuthContext.jsx`:
    - **Firebase Session Hydration**: Listens to `onAuthStateChanged(auth, ...)` and retrieves the authoritative MongoDB profile via `getMe()`. Uses the MongoDB profile as the single source of truth for role, organization, and permissions. Preserves Firebase UID as user ID.
    - **Email/Password Login**: Refactored `login(email, password)` to authenticate with Firebase (`signInWithEmailAndPassword`) followed by `getMe()`. Correctly propagates credentials errors and `USER_NOT_REGISTERED` states.
    - **Resilient Registration & Retry**: Refactored `register(formData)` to create Firebase account (`createUserWithEmailAndPassword`) and persist profile (`registerUserProfile(payload)`). If backend registration fails, the Firebase session is preserved, and subsequent retries reuse the existing Firebase account without duplicate creation attempts.
    - **Google OAuth Sign-In**: Added `loginWithGoogle()` using `signInWithPopup(auth, googleProvider)`. Distinguishes registered accounts (`needsRegistration: false`) from first-time sign-ins (`needsRegistration: true`, `role: null`, `isProfileComplete: false`) without assigning arbitrary default roles or redirecting prematurely.
    - **Strict Demo Mode Isolation**: `loginDemo(role)` safely dispatches `signOut(auth)` to terminate any active Firebase session, sets `isDemo: true`, and operates strictly in frontend simulation mode.
    - **Unified Logout**: `logout()` executes `signOut(auth)` for real accounts, and purges state/localStorage instantly for demo accounts.
    - **Verification**: 6/6 mock/unit tests passed in `verify_phase3_authcontext.mjs`, Phase 2 interceptor tests re-verified (7/7 passed), and Vite production build succeeded in 6.73s.
- **Phase 4: Login, Registration & Forgot Password UI Integration (COMPLETED)**:
  - Refactored `frontend/src/pages/auth/LoginPage.jsx`:
    - Connected email/password submission to `login(email, password)`. Authoritative MongoDB role dictates navigation to `/restaurant/dashboard` or `/shelter/dashboard`.
    - Added "Continue with Google" popup authentication button (`loginWithGoogle`).
    - Handled first-time Google user flow (`needsRegistration: true`): renders an in-place organization profile completion form collecting role (`restaurant` | `shelter`), representative name, organization name, phone, address, and license fields without assigning a default role or redirecting prematurely.
    - Preserved Instant Demo Access buttons (`Restaurant Demo` and `Shelter / NGO Demo`).
    - Handled standard Firebase error codes (`auth/invalid-credential`, `auth/invalid-email`, `auth/too-many-requests`, `auth/network-request-failed`).
  - Refactored `frontend/src/pages/auth/RegisterPage.jsx`:
    - Connected registration form to AuthContext `register(formData)`.
    - Added "Register with Google" button: authenticates with Google first, hides password fields, pre-fills verified email and name, and collects organization details.
    - Preserved restaurant/shelter role selector and validated fields against backend Pydantic `UserRegisterRequest` schema.
    - Resilient retry handling: retains existing Firebase session if backend profile registration fails, avoiding duplicate Firebase creation errors.
  - Refactored `frontend/src/pages/auth/ForgotPasswordPage.jsx`:
    - Connected recovery form to Firebase `sendPasswordResetEmail(auth, email)`.
    - Handles email validation, `auth/invalid-email`, `auth/too-many-requests`, and `auth/network-request-failed` while preserving original recovery sent confirmation UI.
  - **Verification**: 5/5 UI integration mock tests passed in `verify_phase4_ui.mjs`, and Vite production build passed cleanly in 4.69s.
- **Phase 5: Protected Routes & Session Security (COMPLETED)**:
  - Refactored `frontend/src/components/ProtectedRoute.jsx`:
    - **Credential Restoration Gate**: Renders verification spinner (`Verifying security credentials...`) while `loading || authLoading` is true, preventing content flashes or premature redirects during session restoration.
    - **Incomplete Profile Defense**: Blocks Firebase-authenticated users with `needsProfileRegistration` or `!isProfileComplete` from reaching either dashboard, redirecting to `/login` with `state: { from: location, needsProfileRegistration: true }` without invalidating their Firebase session.
    - **Strict Authentication Guard**: Unauthenticated users are redirected to `/login` preserving `location.state.from`.
    - **Authoritative Role Isolation**: Restricts restaurant routes to `role === 'restaurant'` and shelter routes to `role === 'shelter'`. Cross-role attempts are automatically redirected to the user's own authorized dashboard. Roles are derived solely from the MongoDB user profile.
    - **Demo Compatibility**: Demo accounts (`isDemo: true`) are verified against role boundaries, allowing restaurant demos to access only restaurant pages and shelter demos to access only shelter pages.
    - **Public Route Accessibility**: Public pages (`/`, `/login`, `/register`, `/forgot-password`) remain accessible without authentication.
  - **Verification**: All 11/11 Phase 5 routing, session, and security scenarios passed in `verify_phase5_protected_routes.mjs`. Full backend suite passed (10/10 in 2.68s) and Vite production build passed cleanly in 4.27s.
- **Phase 6: Real Authentication Integration Testing (COMPLETED)**:
  - Verified live multi-tier configuration: Project IDs matched (`mealmitra-188e2`), MongoDB Atlas cluster verified online, CORS allowed development origins (`http://localhost:5173`, `http://127.0.0.1:5173`).
  - **Real Firebase Registration & Token Issuance**: Registered real accounts against Firebase Authentication REST API, receiving genuine Google-signed RS256 Firebase ID tokens.
  - **FastAPI Token Cryptographic Validation**: Validated token signatures, expiry timestamps, audience (`mealmitra-188e2`), and issuer against Google's live public certs via `POST /api/auth/register`.
  - **MongoDB Atlas Dual-Collection Insertion**: Verified persistent creation of user documents in `users` and role documents in `restaurants` / `shelters`.
  - **Session Hydration**: Verified `GET /api/auth/me` returns the authoritative MongoDB profile and role using real tokens.
  - **Security Defenses Verified Live**: Missing/forged tokens rejected with HTTP 401; cross-user profile mutations blocked with HTTP 403 Forbidden; role immutability strictly enforced against payload tampering; duplicate registrations safely returned HTTP 409 Conflict.
  - **Failure Recovery Verified**: Resilient retry preserves Firebase session on backend failure and avoids duplicate Firebase user creations.
  - **Password Recovery**: Verified Firebase accepts password reset dispatch requests for real registered accounts.
  - **All test artifacts cleanly purged** from MongoDB Atlas and Firebase Auth upon test completion.

---

## 11. Configuration, Dependencies & Environment Specifications

### 11.1 Frontend Dependencies (`frontend/package.json`)
```json
{
  "dependencies": {
    "@tailwindcss/vite": "^4.3.4",
    "axios": "^1.21.0",
    "firebase": "^13.3.0",
    "leaflet": "^1.9.4",
    "lucide-react": "^1.69.0",
    "motion": "^14.12.0",
    "react": "^19.3.1",
    "react-dom": "^19.3.1",
    "react-leaflet": "^5.0.0",
    "react-router-dom": "^7.18.5",
    "tailwindcss": "^4.3.4"
  },
  "devDependencies": {
    "@types/react": "^19.3.0",
    "@types/react-dom": "^19.3.0",
    "@vitejs/plugin-react": "^6.1.2",
    "oxlint": "^1.90.0",
    "vite": "^8.3.6"
  }
}
```

### 11.2 Backend Dependencies (`backend/requirements.txt`)
```
fastapi
uvicorn[standard]
pymongo[srv]
python-dotenv
pydantic
email-validator
python-multipart
firebase-admin
google-auth
cryptography
```

### 11.3 Environment Variables Reference

| Variable Name | Environment File | Layer | Description |
| :--- | :--- | :--- | :--- |
| `MONGODB_URL` | `backend/.env`, `.env` | Backend | Full MongoDB Atlas connection URI with credentials and cluster host |
| `DATABASE_NAME` | `backend/.env`, `.env` | Backend | Target MongoDB database name (default: `mealmitra`) |
| `FIREBASE_PROJECT_ID` | `backend/.env`, `.env` | Backend | Firebase application project identifier for token verification |
| `FIREBASE_SERVICE_ACCOUNT_KEY`| `backend/.env` (optional)| Backend | Optional relative path to local service account JSON key file |
| `VITE_API_URL` | `frontend/.env` | Frontend | Base URL for FastAPI backend (default: `http://127.0.0.1:8000/api`) |
| `VITE_FIREBASE_API_KEY` | `frontend/.env` | Frontend | Client Firebase API key for OAuth authentication |
| `VITE_FIREBASE_AUTH_DOMAIN` | `frontend/.env` | Frontend | Firebase auth domain for Google popup login |
| `VITE_FIREBASE_PROJECT_ID` | `frontend/.env` | Frontend | Client Firebase project identifier |
| `VITE_FIREBASE_STORAGE_BUCKET`| `frontend/.env`| Frontend | Storage bucket name |
| `VITE_FIREBASE_MESSAGING_SENDER_ID`| `frontend/.env`| Frontend | Messaging sender identifier |
| `VITE_FIREBASE_APP_ID` | `frontend/.env` | Frontend | Firebase application identifier |
| `VITE_FIREBASE_MEASUREMENT_ID` | `frontend/.env` | Frontend | Firebase analytics identifier |

### 11.4 Development Execution Commands

#### Frontend Start:
```powershell
cd "d:\Project MealMitra\frontend"
npm run dev
# Server binds to http://localhost:5173
```

#### Backend Start:
```powershell
cd "d:\Project MealMitra"
uvicorn backend.app.main:app --reload --host 127.0.0.1 --port 8000
# API docs available at http://127.0.0.1:8000/docs
```

#### Backend Test Suite:
```powershell
cd "d:\Project MealMitra"
$env:PYTHONPATH="backend"
python backend/test_auth_suite.py
```

---

## 12. Current Status, Technical Debt & Synchronization Protocol

### 12.1 Completed Features
- **Backend Firebase Authentication & Profile Security Engine**: Fully implemented and audited:
  - `POST /api/auth/register` with duplicate UID/email check, strict role validation (`restaurant` | `shelter`), and transactional / compensating rollback safe write.
  - `GET /api/auth/me` with immutable role retrieval and structured 404 response (`code: "USER_NOT_REGISTERED"`, `needs_registration: true`) for new Google users.
  - `PUT /api/profile/{user_id}/location` secured with Firebase authentication and owner authorization check (`current_user["uid"] == user_id`). Rejects unauthorized modifications with `HTTP 403 Forbidden`.
  - **Strict Role Immutability**: Role is excluded from all profile updates and cannot be altered post-registration.
  - **Dual-Mode Firebase Token Verifier** (`backend/app/utils/firebase_auth.py`): Supports both service account certificates and Google public x509 cert validation without local secrets.
  - **Database Unique Indexes**: Live indexes verified on MongoDB Atlas for `users.id` (unique), `users.uid` (unique, sparse), `users.email` (unique, sparse), `restaurants.id`, and `shelters.id`.
  - **Automated Security Test Suite** (`backend/test_auth_suite.py`): **10/10 tests passed in 5.43s**.
- **Frontend Firebase Client & Dependencies (Phase 1 Completed)**:
  - Added `"firebase": "^13.3.0"` to `frontend/package.json`.
  - Created `frontend/src/config/firebase.js` exporting singleton `app`, `auth`, and `googleProvider` (`select_account`).
  - Verified all 7 frontend Firebase environment variables exist in `frontend/.env`.
  - Executed `npm run build` cleanly (zero compile or bundling errors).
- **Frontend Axios Interceptor & Auth API Services (Phase 2 Completed)**:
  - Refactored `frontend/src/services/api.js` with Axios request interceptor injecting dynamic Firebase ID tokens via `auth.currentUser.getIdToken()`.
  - Guarded strictly by `config.requiresAuth`. Never attaches tokens to public endpoints.
  - Implemented `isDemoSession` to strictly isolate demo sessions (`user.isDemo`, `user-rest-101`, `user-shel-202`) and prevent demo users from carrying Firebase credentials.
  - Added Auth API helpers: `getMe()` (`GET /api/auth/me`) and `registerUserProfile()` (`POST /api/auth/register`) preserving full backend response/error payloads.
  - Updated `saveRestaurantLocation` and `saveShelterLocation` with `requiresAuth: true`.
  - Preserved `getRestaurantProfile`, `getShelterProfile`, `publishDonation`, and `getDonations` as public calls.
  - Verified with 6/6 automated interceptor tests and clean Vite production build.
- **Frontend AuthContext & Session Lifecycle (Phase 3 Completed)**:
  - Refactored `frontend/src/context/AuthContext.jsx` with full Firebase Authentication and session lifecycle management.
  - `onAuthStateChanged` restores active sessions and hydrates MongoDB profiles via `getMe()`.
  - `login(email, password)` authenticates with Firebase and populates MongoDB profile as source of truth for user role.
  - `register(formData)` creates Firebase account, calls `registerUserProfile()`, and safely supports retries without creating duplicate Firebase accounts if backend registration initially fails.
  - `loginWithGoogle()` triggers popup authentication and detects `USER_NOT_REGISTERED` (404) for first-time Google sign-ins, maintaining active session with `role: null` and `isProfileComplete: false`.
  - `loginDemo(role)` safely signs out active Firebase accounts, activates isolated demo state with `isDemo: true`, and never calls protected backend endpoints.
  - `logout()` executes `signOut(auth)` for real accounts and instant session wipe for demo accounts.
  - Verified with 6/6 mock/unit tests and clean Vite production build.
- **Frontend UI Login & Registration Integration (Phase 4 Completed)**:
  - Refactored `LoginPage.jsx`: email/password login, Google popup sign-in, profile completion card for first-time Google sign-ins without assigning default roles, error feedback, and instant demo access.
  - Refactored `RegisterPage.jsx`: email/password registration, Google registration flow hiding passwords and prefilling data, and registration retry resilience without duplicate Firebase calls.
  - Refactored `ForgotPasswordPage.jsx`: real Firebase password reset email dispatch via `sendPasswordResetEmail(auth, email)` with full error formatting and confirmation screen.
  - Verified with 5/5 UI integration mock tests and clean Vite production build (4.69s).
- **Frontend Protected Routes & Session Security (Phase 5 Completed)**:
  - Refactored `ProtectedRoute.jsx`:
    - Loading gate prevents UI flashing or premature redirection during Firebase session hydration.
    - Incomplete profile protection redirects to `/login` preserving session and location.
    - Unauthenticated redirection to `/login` with target location preserved.
    - Role-based boundary enforcement redirects cross-role requests to authorized dashboard.
    - Demo account compatibility strictly enforced for restaurant and shelter demo accounts.
    - Public pages (`/`, `/login`, `/register`, `/forgot-password`) remain accessible.
  - Verified with all 11/11 Phase 5 routing scenarios, full backend auth suite (10/10), and Vite production build.
- **Real Authentication Integration Testing (Phase 6 Completed)**:
  - Validated live multi-tier architecture using genuine Google-signed Firebase ID tokens (RS256) issued by Firebase Auth for project `mealmitra-188e2`.
  - Verified cryptographic token verification in FastAPI against Google public x509 certificates and persistent record insertion in MongoDB Atlas (`users` & `restaurants`/`shelters`).
  - Verified session hydration via `GET /api/auth/me`, security boundary enforcement (401 invalid/missing tokens, 403 cross-user updates), strict role immutability, duplicate collision protection (409 Conflict), and password reset dispatch.
  - Test accounts cleanly purged from MongoDB Atlas and Firebase Authentication. Zero unresolved issues.

- **Donation Lifecycle Audit (Phase 7.1 Completed)**:
  - Conducted comprehensive, read-only security and architecture audit across backend routes (`donations.py`, `main.py`, `connection.py`), frontend services (`api.js`, `DonationContext.jsx`), restaurant pages (`DonateFoodPage.jsx`, `MyDonationsPage.jsx`, `RestaurantDashboard.jsx`), and shelter pages (`BrowseFoodPage.jsx`, `MyRequestsPage.jsx`, `ShelterDashboard.jsx`, `NotificationsPage.jsx`).
  - **Identified Core Implementation Gaps**:
    - Backend implements only 3 endpoints: `POST /api/donations`, `GET /api/donations`, and `GET /api/donations/{id}`.
    - `POST /api/donations` lacks Firebase authentication, role validation (`role == "restaurant"`), and client ownership validation (trusts client-provided `restaurantId`).
    - Endpoints for claiming (`/claim`), status transition, handoff verification (`/verify-pickup`), claim cancellation (`/cancel`), and geospatial proximity (`/nearby`) are currently missing from the backend router.
    - Frontend operates on a simulated client-side architecture: `BrowseFoodPage`, `MyRequestsPage`, and `MyDonationsPage` read and write to `DonationContext.jsx` in `localStorage` without calling backend endpoints for claims, cancellations, or status changes.
    - 4-digit PIN / OTP handoff verification is referenced in specifications but not implemented in code (restaurant UI features a direct "Mark Picked Up" button without code entry).
    - Database audit: MongoDB Atlas contains 17 donation documents with `pickupLocation_2dsphere` index; missing unique index on `donations.id` and indexes on `donations.status` and `notifications`.

- **Secure Backend Donation Lifecycle & Pickup PIN Cryptography (Phase 7.2 & 7.2.1 Completed)**:
  - Implemented and verified complete backend donation lifecycle in `backend/app/routes/donations.py`, schemas in `backend/app/schemas/donation.py`, indexes in `backend/app/database/connection.py`, and production-grade AEAD cryptography in `backend/app/utils/crypto.py`.
  - **Cryptographic Architecture (Phase 7.2.1 Audit & Hardening)**:
    - **PIN Generation**: Cryptographically secure 4-digit numeric string generated via `secrets.randbelow(10000)` formatted as `"0000"` to `"9999"`.
    - **Authenticated Encryption (AES-256-GCM)**: PIN is encrypted using AES-GCM via Python's `cryptography` package with a dedicated 256-bit encryption key (`PIN_ENCRYPTION_KEY`). Each encryption generates a fresh 12-byte random nonce (`secrets.token_bytes(12)`) and binds the ciphertext to the donation ID and shelter ID via Associated Authenticated Data (AAD).
    - **Keyed Verification (HMAC-SHA256)**: Rather than an ordinary salted hash (which is susceptible to 10,000-combination GPU dictionary attacks if the database is leaked), verification uses a dedicated server-side secret (`PIN_HMAC_KEY`) with a per-claim random 16-byte salt, compared in constant time via `hmac.compare_digest`. Database-only access gives zero ability to brute-force the PIN without the server secret.
    - **Strict Key Separation**: `PIN_ENCRYPTION_KEY` and `PIN_HMAC_KEY` must be configured as distinct 32-byte keys. If either is missing, invalid length, or identical, the system fails safely with `RuntimeError` rather than falling back to hardcoded defaults.
    - **Database Security**: Plaintext PIN is **never** written to MongoDB. Stored fields are `pinHmac`, `pinSalt`, `pinNonce`, `pinCiphertext`, `pinFailedAttempts`, `maxPinAttempts`, and `pinVerified`.
    - **Information Disclosure Prevention**: `_sanitize_donation()` strips all internal PIN fields, nonces, ciphertexts, and HMACs from all public and restaurant listing endpoints.
    - **Claimant Recovery**: The claiming shelter can re-retrieve its PIN on page refresh via `GET /api/donations/{id}/pin`. The backend decrypts `pinCiphertext` with authenticated AAD verification. Rivals or unauthenticated callers receive `HTTP 403 Forbidden`.
    - **Concurrency & Brute-Force Protection**: Atomic `find_one_and_update` on `{"id": id, "status": "claimed", "pinFailedAttempts": {"$lt": 5}}` ensures failed attempts are capped at 5 even under simultaneous concurrent attacks. Upon 5 failed attempts, the endpoint returns `HTTP 429 Too Many Requests`.
    - **Single-Use Invalidation**: On successful pickup verification, `status` becomes `"picked_up"`, `completedAt` is recorded, and all PIN fields are permanently wiped (`None`). Completed pickups cannot be cancelled or reopened.
  - **Database Indexes Verified**:
    - `donations.id` (unique), `donations.status`, `donations.restaurantId`, `donations.expiresAt`, compound `donations.status + expiresAt`, and `pickupLocation` `2dsphere`.
  - **Automated Verification Suites**:
    - **Expanded Donation Lifecycle & Crypto Suite (`backend/test_donation_lifecycle_suite.py`)**: **29/29 tests passed in 31.47s**.
    - **Existing Auth Suite (`backend/test_auth_suite.py`)**: **10/10 tests passed in 4.28s** (zero regressions).
    - **Frontend Build (`npm run build`)**: **2634 modules built cleanly in 9.21s** with zero frontend modifications.

- **Deployment Safety & Secret Protection Audit (Phase 7.2.2 Completed)**:
  - **Git Secret Protection Verified**:
    - Audit commands executed: `git check-ignore -v .env`, `git check-ignore -v backend/.env`, `git check-ignore -v frontend/.env`, and `git ls-files .env backend/.env frontend/.env`.
    - Both root `.env`, `backend/.env`, and `frontend/.env` are strictly ignored by line 3 of root `.gitignore` (`.env` and `.env.*`).
    - `git ls-files` returned empty output, confirming zero environment secret files have ever been staged or committed to Git.
    - Automated repository scan through all tracked files and full commit history confirmed **zero** leakage of cryptographic key variables (`PIN_ENCRYPTION_KEY`, `PIN_HMAC_KEY`) or secret values.
  - **Environment Configuration & Fail-Fast Startup**:
    - Backend secret loading evaluated: `connection.py`, `firebase_auth.py`, and `crypto.py` utilize `dotenv.load_dotenv()`.
    - When executed from project root, `load_dotenv()` loads `.env`; when executed from `backend/`, it loads `backend/.env`. Both files currently maintain synchronized keys.
    - **Canonical Standard**: `backend/.env` is established as the single canonical source of truth for backend local development secrets and container deployment variables.
    - Added modern `lifespan` handler to `backend/app/main.py`: calls `get_encryption_key()` and `get_hmac_key()` during FastAPI startup. If either key is missing, invalid length (not 32 bytes / 64 hex characters), or identical, the server immediately halts startup with a fatal `RuntimeError`, preventing the application from running in an insecure state.
    - Changing environment keys requires restarting the Uvicorn ASGI server.
  - **Existing Claimed Donation Compatibility Audit (MongoDB Atlas)**:
    - Inspected all 18 documents in MongoDB Atlas `donations` collection.
    - 2 documents currently hold `"status": "claimed"`: `DON-2026-082` (claimed 2026-11-14, expired 2026-11-15) and `DON-2026-079` (claimed 2026-11-16, expired 2026-11-16).
    - Both claimed documents are legacy seed data created before Phase 7.2 existed and have **neither** old fields (`claimantPinCipher`, `pinHash`) nor new fields (`pinCiphertext`, `pinNonce`, `pinHmac`). Total documents with old fields: 0. Total documents with new fields: 0.
    - Introducing AES-256-GCM and HMAC-SHA256 invalidated **zero** active real claims, because no previous claims had ciphertexts or hashes generated under old formats.
    - Calling `GET /api/donations/{id}/pin` for legacy claims returns `HTTP 404 Not Found` (`"Pickup PIN is no longer available or has been invalidated"`) cleanly without unhandled exceptions.
    - Calling `POST /api/donations/{id}/verify-pickup` returns `HTTP 409 Conflict` because the legacy donations are expired (`expiresAt` in the past).
    - Migration recommendation: Because both legacy claims are expired by over a week, they cannot be picked up. Once Phase 7.3/7.4 launches, shelters will claim fresh, unexpired donations from the live feed.
  - **Key Rotation & Disaster Recovery Guidelines**:
    - **Impact of Key Changes**: Changing `PIN_ENCRYPTION_KEY` renders in-flight active claims unable to decrypt PINs on page refresh (`InvalidTag` handled as 500/404); changing `PIN_HMAC_KEY` renders active claims unable to verify PINs during pickup.
    - **Preservation across Deployments**: Cloud providers (e.g., Render, Railway, Fly.io) must inject `PIN_ENCRYPTION_KEY` and `PIN_HMAC_KEY` via encrypted environment secret settings. Keys must never be generated ephemerally at runtime.
    - **Safe Key Rotation Protocol**: Because donation claims are short-lived (expiry typically 2 to 12 hours), the recommended rotation method is scheduling key rotation during a low-activity maintenance window with zero active claims. For zero-downtime rotation with active claims, an administrative migration script must be executed to decrypt active `pinCiphertext` with the retiring key and re-encrypt with the incoming key.
    - **Secure Backup**: Keys must be backed up in an encrypted team vault (e.g., 1Password, Bitwarden, or AWS Secrets Manager) and never committed to version control.
  - **Zero Regressions Verified**:
    - All 39 backend tests in `test_donation_lifecycle_suite.py` and `test_auth_suite.py` passed cleanly in 18.25s.
    - Lifespan fail-fast test verified: missing key immediately raises `RuntimeError`.
    - Frontend production build (`npm run build`) succeeded in 7.05s with 2634 modules transformed and zero errors.

- **Frontend Donation API Service Layer (Phase 7.3.1 Completed)**:
  - Created `frontend/src/services/donationApi.js` connecting React to the secured FastAPI donation endpoints using the canonical `apiClient` instance from `frontend/src/services/api.js`.
  - **Service Functions & Backend Endpoint Contracts**:
    1. `createDonation(data)`: `POST /api/donations` (Protected: `requiresAuth: true`, role `restaurant`). Publishes food batch with restaurant ownership derived from authenticated profile.
    2. `getDonations(params)`: `GET /api/donations` (Public). Supports query parameters `restaurant_id`/`restaurantId`, `status_filter`/`status`, `category`, and `dietary`.
    3. `getDonationById(id)`: `GET /api/donations/{id}` (Public). Validates non-empty ID and retrieves single sanitized donation.
    4. `getNearbyDonations(params)`: `GET /api/donations/nearby` (Public). Maps flexible geospatial parameters (`lat`/`latitude`, `lng`/`lon`/`longitude`, `radiusKm`/`radius_km`) for `2dsphere` proximity queries.
    5. `claimDonation(id, data)`: `POST /api/donations/{id}/claim` (Protected: `requiresAuth: true`, role `shelter`). Atomically reserves donation and returns `pickupPin` in memory.
    6. `getPickupPin(id)`: `GET /api/donations/{id}/pin` (Protected: `requiresAuth: true`, claimant shelter). Secure claimant PIN recovery on browser refresh.
    7. `verifyPickup(id, data)`: `POST /api/donations/{id}/verify-pickup` (Protected: `requiresAuth: true`, donor restaurant). Handoff PIN verification wiping internal security fields on success.
    8. `cancelDonation(id, data)`: `POST /api/donations/{id}/cancel` (Protected: `requiresAuth: true`, donor restaurant or claimant shelter). Cancellation or claim release.
    9. `publishDonation`: Backward-compatibility alias for `createDonation`.
  - **Security & Error Handling Integrity**:
    - Re-throws all Axios network/backend errors intact without swallowing, enabling downstream UI components to distinguish HTTP 400 (attempts remaining), 401 (unauthorized), 403 (forbidden role), 404 (not found), 409 (claim conflict/expired), and 429 (lockout).
    - Plaintext PIN values are handled strictly in memory when returned by the backend and never persisted to `localStorage` or cookies.
  - **Demo-Mode Isolation (`assertNotDemo` & `DemoModeError`)**:
    - Pre-flight guard executes before any protected mutation (`createDonation`, `claimDonation`, `getPickupPin`, `verifyPickup`, `cancelDonation`).
    - If `isDemoSession(config)` is true, throws `DemoModeError` (`isDemoBlocked: true`, `status: 403`) immediately, preventing demo accounts from ever transmitting requests or tokens to protected backend endpoints.
    - Public browsing endpoints (`getDonations`, `getDonationById`, `getNearbyDonations`) remain unblocked for demo users.
  - **Automated Verification Suites**:
    - Focused test suite `frontend/test_donation_api.mjs`: **11/11 tests passed**.
    - Phase 2 interceptor regression suite `scratch/verify_phase2_api.mjs`: **6/6 tests passed**.
    - Backend lifecycle & auth test suites: **39/39 tests passed**.
    - Frontend production build (`npm run build`): **2634 modules transformed cleanly in 3.31s** with zero errors.

- **DonationContext Refactoring & Live Synchronization (Phase 7.3.2 Completed & Correctively Verified)**:
  - Refactored and correctively verified `frontend/src/context/DonationContext.jsx` to dynamically synchronize live donation records from the FastAPI backend using `donationApi.js` while strictly preserving demo mode fixtures and interactions.
  - **Authenticated vs Demo-Mode Data Flow**:
    - **Authenticated Users (`user && !user.isDemo`)**: `donations` state hydrates directly from `getDonationsApi()`. Mutations (`addDonation`/`createDonation`, `claimDonation`, `verifyPickup`, `cancelDonation`) dispatch authenticated API calls with Firebase ID tokens. Local state updates strictly upon successful HTTP 200/201 responses. Demo fixtures are never merged into authenticated state.
    - **Unauthenticated Visitors (`!user`)**: Can view live public donation listings via `getDonationsApi()`, but mutations require login.
    - **Demo Users (`user?.isDemo`)**: Operate on local fixtures (`INITIAL_DONATIONS`, `INITIAL_NOTIFICATIONS`) and persist modifications to demo-isolated keys (`mealmitra_demo_donations`, `mealmitra_demo_notifications`). Zero network calls to protected endpoints are made.
  - **Tri-State Cancellation & Claim Release Synchronization**:
    - Synchronized `cancelDonation(donationId, reason)` with the exact backend `/api/donations/{id}/cancel` contracts:
      1. **Donor Restaurant Cancellation**: Transitions donation state to `"cancelled"`.
      2. **Shelter Release of Unexpired Claim**: Transitions donation state back to `"available"`, releasing it for other shelters to claim.
      3. **Shelter Release of Expired Claim**: Transitions donation state to `"expired"`.
    - Prefers actual backend response document; if response lacks full fields, retrieves updated donation via `getDonationByIdApi()`.
    - Clears the relevant in-memory PIN (`delete pickupPinsRef.current[donationId]`) after successful cancellation or release.
    - **API Failure Resilience**: If the network or backend returns an error (400, 401, 403, 404, 500), local state and in-memory PINs remain completely unchanged and the error is re-thrown.
  - **Asynchronous Account-Switch Protection & Stale Invalidation**:
    - Implemented monotonic request tracking (`activeRequestIdRef = useRef(0)`) and user identity tracking (`currentUserKeyRef = useRef('')`).
    - Every background feed request (`syncDonations`, `refreshDonations`) captures its request sequence token (`thisRequestId = ++activeRequestIdRef.current`) and expected user key snapshot (`expectedKey`).
    - If a user switches accounts (Account A -> Account B) or logs out while an asynchronous request is in-flight, the active request token increments and the in-flight response is discarded without overwriting the new account's state or repopulating state after logout.
    - Account switches and role switches immediately purge previous role notifications, donations, and in-memory PINs to prevent cross-account information leakage.
  - **Strict In-Memory PIN Lifecycle**:
    - Plaintext 4-digit pickup PINs returned by `claimDonationApi` or recovered via `getPickupPinApi` are stored **strictly in React runtime memory** (`pickupPinsRef.current`).
    - PINs are **never** persisted to `localStorage`, `sessionStorage`, or backend database documents.
    - Refresh recovery: When a shelter reloads the browser, in-memory PIN state begins empty; calling `getPickupPin(donationId)` calls the authenticated `GET /api/donations/{id}/pin` endpoint (decrypting the AES-256-GCM ciphertext on the server with AAD binding) and rehydrates memory.
    - PINs are wiped from memory immediately upon pickup verification (`verifyPickup`), cancellation (`cancelDonation`), logout, or account switching.
  - **State & Concurrency Protection**:
    - Tracks `loading`, `error`, and `actionLoading` with `actionInProgressRef` guard preventing duplicate in-flight form submissions.
    - Error responses (409 Conflict, 429 Lockout, 403 Forbidden) are captured and rethrown intact without falsely modifying local state. A 409 conflict automatically triggers a background feed refresh.
    - Preserved 100% backward compatibility for existing callers and explicit operation aliases: `donations`, `notifications`, `unreadCount`, `markAsRead`, `markAllAsRead`, `addDonation`, `createDonation`, `updateDonationStatus`, `claimDonation`, `cancelDonation`, `getPickupPin`, `verifyPickup`, `getDonationById`, `loadDonationDetails`, `getNearbyDonations`, `loadNearbyDonations`, `loadRestaurantDonations`.
  - **Automated Verification Suites**:
    - Focused DonationContext test suite `frontend/test_donation_context.mjs`: **10/10 tests passed** (including Vite Oxc transformation, 3-state cancellation, API failure resilience, account-switch race condition guard, pre-logout stale resolution discard, and in-memory PIN zero-storage audit).
    - Phase 7.3.1 API suite `frontend/test_donation_api.mjs`: **11/11 tests passed**.
    - Phase 2 interceptor regression suite `scratch/verify_phase2_api.mjs`: **6/6 tests passed**.
    - Backend lifecycle & auth test suites: **39/39 tests passed**.
    - Frontend production build (`npm run build`): **2635 modules transformed cleanly in 3.24s** with zero errors.

- **DonateFoodPage Backend Integration (Phase 7.3.3.1 Completed)**:
  - Connected `frontend/src/pages/restaurant/DonateFoodPage.jsx` to the authenticated FastAPI donation creation endpoint strictly through the `addDonation(data, user)` context function as the single authoritative creation entry point.
  - **Single Entry Point & Redundant Call Elimination**:
    - Removed old direct `publishDonation()` call from `services/api.js`. Eliminated the previous double-submission bug where the page called `publishDonation()` directly before calling `addDonation()`.
    - Integrated `const { addDonation, actionLoading } = useDonations()`.
  - **Schema Conformance & Ownership Security**:
    - Derived restaurant ownership and identity strictly from the authenticated Firebase user profile on the backend (`current_user["uid"]` and MongoDB `users` collection); client cannot spoof `restaurantId` or `restaurantName`.
    - Form payload strictly conforms to `DonationCreate` schema: `foodName`, `category`, `dietary`, `quantity` (float > 0), `unit`, `description`, `preparedAt`, `expiresAt`, `pickupAddress`, `pickupLocation` (RFC 7946 GeoJSON Point `[lon, lat]`), `pickupInstructions`, and `freshnessDeclaration`.
  - **Asynchronous Submission & Duplicate Protection**:
    - Disables submit button with `{isSubmitting || actionLoading ? 'Publishing...' : 'Publish Surplus Donation'}` while request is in-flight.
    - Prevents concurrent or double submissions if user rapidly clicks the action button.
    - Added localized `toDatetimeLocal` helper to avoid timezone offset mismatches in datetime-local inputs.
  - **Error Handling & State Resilience**:
    - Comprehensive client-side validation guards: required pickup address in profile, minimum 2-char food name, positive quantity, expiry later than preparation, expiry later than current time, and certified freshness declaration.
    - On API or validation failure, form inputs are strictly **preserved** so restaurant owners can correct and retry without re-entering data. Error details from backend responses (`err.response.data.detail`) are parsed and rendered in an alert banner.
    - On successful backend response, displays success feedback, resets form state to defaults, and navigates to `/restaurant/donations` with success state.
  - **Success Flash Message UX on MyDonationsPage**:
    - Connected `frontend/src/pages/restaurant/MyDonationsPage.jsx` to receive `location.state.successMessage` on navigation.
    - Initialized local `flashMessage` state and immediately consumed the navigation state with `navigate(location.pathname, { replace: true, state: {} })` in a dependency-safe `useEffect`.
    - Renders a visually consistent, dismissible green flash banner (`CheckCircle2`, dismiss `X`) at the top of the container.
    - Prevents stale message reappearance upon subsequent page reloads or browser back-navigation.
  - **Automated Verification Suites**:
    - Focused Flash Message test suite `frontend/test_my_donations_flash.mjs`: **6/6 tests passed** (including Vite Oxc syntax check, state capture, single state consumption with `replace: true`, infinite-loop prevention, dismissal, and reload non-reappearance).
    - Focused DonateFoodPage suite `frontend/test_donate_food_page.mjs`: **7/7 tests passed** (including Vite Oxc syntax check, removal of `publishDonation`, schema conformance, duplicate submission blocking, validation guards, error preservation, and demo mode compatibility).
    - Phase 7.3.2 DonationContext test suite `frontend/test_donation_context.mjs`: **10/10 tests passed**.
    - Phase 7.3.1 API suite `frontend/test_donation_api.mjs`: **11/11 tests passed**.
    - Phase 2 interceptor regression suite `scratch/verify_phase2_api.mjs`: **6/6 tests passed**.
    - Backend lifecycle & auth test suites: **39/39 tests passed**.
    - Frontend production build (`npm run build`): **2635 modules transformed cleanly in 3.37s** with zero errors.

- **BrowseFoodPage Backend Integration & PIN Display (Phase 7.3.3.2 Completed)**:
  - Replaced simulated food claiming in `frontend/src/pages/shelter/BrowseFoodPage.jsx` with real backend-powered donation lifecycle integration.
  - **Eliminated Simulated Delay & Real Async Execution**:
    - Removed `setTimeout(..., 450)` and connected the reservation action to `await claimDonation(donationId, user, pickupNotes.trim(), estimatedArrival)`.
    - Integrated real loading feedback (`isClaiming`, `actionLoading`) disabling buttons to prevent duplicate reservation clicks.
  - **Real Pickup PIN Delivery & Runtime Memory Storage**:
    - Captured plaintext 4-digit pickup PIN returned by the backend claim endpoint (`result.pickupPin`) and displayed it in a dedicated Claim Confirmation PIN modal.
    - Added "My Active Food Reservations" widget to `BrowseFoodPage.jsx` allowing the claiming shelter to re-retrieve its PIN on demand after page refresh using `getPickupPin(donation.id)`.
    - Zero persistent storage footprint: PINs are held strictly in runtime memory and never saved to `localStorage` or `sessionStorage`.
    - PIN information is strictly isolated to the claiming shelter; public visitors and other organizations receive 403 Forbidden.
  - **Comprehensive Error & Conflict Handling**:
    - HTTP 409 Conflict: detects already-claimed or expired donations, displays guidance alert, and triggers `refreshDonations()` to update the local feed.
    - HTTP 401: informs user that authentication is required.
    - HTTP 403: enforces that only registered shelter accounts can reserve food.
    - HTTP 429: detects rate limit / lockout.
  - **Automated Verification Suites**:
    - Focused BrowseFoodPage test suite `frontend/test_browse_food_page.mjs`: **7/7 tests passed** (including Vite Oxc syntax check, removal of `setTimeout`, authenticated claim and PIN delivery, PIN retrieval after refresh, 409/401/403/429 error handling, duplicate click lockout, zero storage footprint audit, and demo mode compatibility).
    - Focused Flash Message test suite `frontend/test_my_donations_flash.mjs`: **6/6 tests passed**.
    - Focused DonateFoodPage suite `frontend/test_donate_food_page.mjs`: **7/7 tests passed**.
    - Phase 7.3.2 DonationContext test suite `frontend/test_donation_context.mjs`: **10/10 tests passed**.
    - Phase 7.3.1 API suite `frontend/test_donation_api.mjs`: **11/11 tests passed**.
    - Backend lifecycle & auth test suites: **39/39 tests passed**.
    - Frontend production build (`npm run build`): **2635 modules transformed cleanly in 3.35s** with zero errors.

- **MyRequestsPage Security & Lifecycle Integration (Phase 7.3.3.3A Completed)**:
  - Eliminated cross-shelter data exposure in `frontend/src/pages/shelter/MyRequestsPage.jsx` by removing the permissive condition `['claimed', 'picked_up', 'cancelled'].includes(d.status)`.
  - Enforced strict claimant ownership for real authenticated shelter accounts: `d.claimedBy?.shelterId === user.id`. Never uses a fallback shelter ID for real accounts.
  - Preserved demo fixture isolation for demo mode (`user?.isDemo`) scoped to `user-shel-202`.
  - **Reservation Release Lifecycle**:
    - Connected release action to `await cancelDonation(id, reason)` with loading state (`isReleasing`), button disablement, and double-click submission prevention.
    - Preserved backend distinction: unexpired claim release reverts to `available` (with success banner noting return to surplus feed), while expired claim release transitions to `expired`.
    - Modal remains open on error to display backend error messages (e.g., 400 Bad Request, 403 Forbidden).
  - **Pickup PIN Recovery**:
    - Added "View PIN" action in the table and in the details modal for `claimed` donations.
    - Calls `await getPickupPin(item.id)` with defense-in-depth client-side ownership validation.
    - Renders 4-digit handover code in a dedicated monospace PIN modal with clipboard copy button.
    - Captures and maps 400, 403, 404, and network errors into a user-friendly error dialog.
    - Zero persistent storage footprint: PINs are strictly kept in React component memory, never saved to `localStorage` or `sessionStorage`.
  - **Status Filter Tabs**:
    - Added `'expired'` filter tab to the existing filter tabs: `['all', 'claimed', 'picked_up', 'cancelled', 'expired']`.
  - **Automated Verification Suites**:
    - Focused MyRequestsPage suite `frontend/test_my_requests_page.mjs`: **10/10 tests passed** (including Vite Oxc syntax check, removal of permissive status checks, strict user ID matching, zero persistent storage audit, demo mode isolation, all status filters including expired, release in-flight and duplicate lockout, failure modal persistence, unexpired vs expired release distinction, owning shelter PIN retrieval, defense-in-depth unauthorized rejection, and 400/403/404 error handling).
    - Focused BrowseFoodPage test suite `frontend/test_browse_food_page.mjs`: **7/7 tests passed**.
    - Focused Flash Message test suite `frontend/test_my_donations_flash.mjs`: **6/6 tests passed**.
    - Focused DonateFoodPage suite `frontend/test_donate_food_page.mjs`: **7/7 tests passed**.
    - Phase 7.3.2 DonationContext test suite `frontend/test_donation_context.mjs`: **10/10 tests passed**.
    - Phase 7.3.1 API suite `frontend/test_donation_api.mjs`: **11/11 tests passed**.
    - Frontend production build (`npm run build`): **2635 modules transformed cleanly in 3.36s** with zero errors.

- **MyDonationsPage Security & Pickup Verification (Phase 7.3.3.3B Completed)**:
  - Eliminated cross-restaurant data exposure in `frontend/src/pages/restaurant/MyDonationsPage.jsx` by removing permissive role-based condition `|| user?.role === 'restaurant'`.
  - Enforced strict ownership for real authenticated restaurant accounts: `d.restaurantId === user.id`. Never uses a fallback restaurant ID for real accounts.
  - Preserved demo fixture isolation for demo mode (`user?.isDemo`) scoped to `user-rest-101`.
  - **Physical Pickup Handover Verification (PIN)**:
    - Replaced simulated "Mark Picked Up" button with a real Handover Verification PIN Modal accepting the 4–10 character shelter code.
    - Connected handover verification to `await verifyPickup(donationId, verificationCode)`.
    - Integrated loading feedback (`isVerifying`), button disabled states, and in-flight duplicate submission locks.
    - On HTTP 200: updates donation state to `picked_up`, clears the PIN input, closes the modal, and renders an emerald success banner.
    - On HTTP 400: preserves the entered PIN so the restaurant can correct typos, keeps the modal open, and surfaces remaining attempt counts from backend detail message.
    - On HTTP 403: renders an authorization error banner.
    - On HTTP 409: surfaces status conflict or expiration guidance and automatically invokes `refreshDonations()` to synchronize the local list.
    - On HTTP 429: clearly communicates that maximum verification attempts have been exceeded and pickup verification is locked.
    - Zero persistent storage footprint: PINs are strictly held in component state and never stored in `localStorage` or `sessionStorage`.
  - **Cancellation Lifecycle**:
    - Connected cancellation modal to `await cancelDonation(id, reason)` with loading state (`isCancelling`), button disablement, and double-submission protection.
    - Modal remains open on error to display backend error details (e.g. 400 Bad Request if completed).
    - On success: closes modal, clears reason input, updates UI from backend response, and displays dismissible success notification.
  - **Status Filter Tabs & Badges**:
    - Added `'expired'` filter tab to the restaurant filter list: `['all', 'available', 'claimed', 'picked_up', 'cancelled', 'expired']`.
    - Status badges distinguish `available`, `claimed`, `picked_up`, `cancelled`, and `expired`.
  - **Automated Verification Suites**:
    - Focused MyDonationsPage suite `frontend/test_my_donations_page.mjs`: **11/11 tests passed** (including Vite Oxc syntax check, removal of permissive role-based filtering, strict user ID matching, zero persistent storage audit, demo mode isolation, all status filters including expired, PIN verification success HTTP 200, duplicate submission lockout, invalid PIN HTTP 400 attempt tracking & PIN preservation, rate limit HTTP 429 lockout, conflict HTTP 409 feed refresh & HTTP 403 forbidden, and cancellation lifecycle success/failure).
    - Full frontend test suite: **62/62 tests passed** across all 7 test files.
    - Frontend production build (`npm run build`): **2635 modules transformed cleanly in 4.95s** with zero errors.

- **Backend Notification Infrastructure (Phase 7.4.2 Completed)**:
  - Implemented persistent, authenticated notification schemas, MongoDB collection indexes, and REST API endpoints under `/api/notifications`.
  - **Data Model & Schemas (`backend/app/schemas/notification.py`)**:
    - `NotificationResponse`, `NotificationCreate`, `UnreadCountResponse`, `MarkAllReadResponse`, `NotificationDeleteResponse`.
    - Strict validation on field lengths, UTC ISO 8601 timestamps, and supported event types (`claim`, `food_available`, `pickup_verified`, `donation_cancelled`, `claim_released`, `donation_expired`, `system`, `info`, `success`).
    - Robust response sanitization stripping MongoDB internal `_id` and any potential cryptographic secrets.
  - **Database Collection & Indexes (`backend/app/database/connection.py`)**:
    - Added `notifications` collection to database initialization.
    - Compound indexes: `[("recipientId", 1), ("createdAt", -1)]` and `[("recipientId", 1), ("read", 1)]`.
    - Unique index: `[("id", 1)]` with duplicate verification pipeline.
  - **Notification REST API (`backend/app/routes/notifications.py`) mounted in `backend/app/main.py`**:
    - `GET /api/notifications`: Paginated (limit 1-100, skip >= 0), newest-first, unread-only filtering, strictly scoped to authenticated Firebase UID (`recipientId == current_user["uid"]`).
    - `GET /api/notifications/unread-count`: Returns `{ "unreadCount": number }` for the caller's Firebase UID.
    - `PATCH /api/notifications/{id}/read`: Marks notification as read, returning 404 for missing or foreign-owned items.
    - `POST /api/notifications/read-all`: Marks all unread notifications for the caller as read, returning `{ "modifiedCount": number }`.
    - `DELETE /api/notifications/{id}`: Deletes notification for the owner, returning 404 for missing or foreign-owned items.
  - **Security & Authorization**:
    - Recipient identity derived exclusively from verified Firebase Bearer token (`current_user["uid"]`). Never trusts client-provided recipient IDs.
    - Strict ownership-constrained queries ensure 0 cross-account data leakage.
    - Defensively purges sensitive crypto fields (`pin`, `pinHmac`, etc.) from all responses.

- **Phase 7.4.3 & 7.4.3.1: Donation Lifecycle Notification Triggers & Transition-Specific Idempotency (COMPLETED)**:
  - **Transition-Specific Idempotency Architecture (`claimSessionId`)**:
    - Generates a fresh, server-side `claimSessionId` (`cs-<uuid>`) during every atomic donation claim update.
    - Preserved in the donation document while claimed; cleared (`None`) on claim release.
    - Subsequent claims after releases receive brand-new, distinct claim session IDs, allowing legitimate recurring claim-and-release cycles on the same donation listing without suppression.
    - Deterministic transition keys:
      - Claim: `{donation_id}:claim:{claimSessionId}`
      - Claim Released: `{donation_id}:claim_released:{claimSessionId}`
      - Donation Expired Release: `{donation_id}:donation_expired:{claimSessionId}`
      - Pickup Verification: `{donation_id}:pickup_verified:{claimSessionId}`
      - Cancellation: `{donation_id}:donation_cancelled:{claimSessionId}`
  - **Database Index & Concurrency Safety (`backend/app/database/connection.py`)**:
    - Unique sparse compound index on `notifications`: `("recipientId", 1), ("idempotencyKey", 1)`.
    - Handles concurrent `DuplicateKeyError` gracefully, safely fetching and returning the already persisted notification without raising errors or altering donation state transitions.
  - **Notification Helper Module (`backend/app/utils/notifications.py`)**:
    - `resolve_firebase_uid(profile_or_role_id, role, db)`: Authoritatively maps restaurant or shelter profile identifiers to the recipient's verified Firebase UID by querying `users`, `restaurants`, and `shelters` collections (with fallback store support). Prevents client-side recipient spoofing.
    - `create_lifecycle_notification(recipient_uid, actor_uid, notif_type, title, message, link, donation_id, idempotency_key, db)`:
      - Enforces `recipient_uid != actor_uid` guard to prevent self-notifications.
      - Enforces transition-specific deduplication via `idempotencyKey` matching against MongoDB and in-memory fallback stores.
      - Strict sanitization: purges MongoDB internal `_id` and all security/crypto fields (`pin`, `pinHmac`, `pinSalt`, `pinNonce`, `pinCiphertext`, `verificationCode`).
      - Fault tolerance: wrapped in exception handlers; notification persistence failures are logged without failing or reversing already successful donation state transitions.
  - **Lifecycle Triggers & Guards in `backend/app/routes/donations.py`**:
    - `POST /api/donations/{id}/claim`: On successful atomic claim, sets `claimSessionId` and dispatches `"claim"` notification with transition key `{id}:claim:{claimSessionId}` to the donor restaurant (`"Donation Reserved"`).
    - `POST /api/donations/{id}/verify-pickup`: On PIN match, dispatches `"pickup_verified"` notification with key `{id}:pickup_verified:{claimSessionId}` to the claiming shelter (`"Pickup Verified & Complete"`).
    - `POST /api/donations/{id}/cancel`:
      - Donor restaurant cancels a claimed donation: dispatches `"donation_cancelled"` to claimant shelter with key `{id}:donation_cancelled:{claimSessionId}`. Unclaimed cancellations send 0 notifications.
      - If donation is already cancelled, rejects repeated requests with HTTP 400 Bad Request (`"This donation has already been cancelled."`).
      - Shelter releases unexpired claim: resets `claimSessionId` to `None` and dispatches `"claim_released"` with key `{id}:claim_released:{claimSessionId}` to donor restaurant.
      - Shelter releases expired claim: resets `claimSessionId` to `None` and dispatches `"donation_expired"` with key `{id}:donation_expired:{claimSessionId}` to donor restaurant.
  - **Automated Verification Suites**:
    - Lifecycle Notification Suite (`backend/test_lifecycle_notification_suite.py`): **17/17 tests passed in 43.11s** (successful claim notification, unexpired release notification, expired release notification, donor cancellation of claimed listing, unclaimed cancellation 0 notifications, pickup verification notification, failed claim 0 notifications, failed cancellation 0 notifications, failed pickup PIN 0 notifications, recipient UID resolution from DB, secret sanitization audit, idempotency duplicate prevention on repeated triggers, **complete 4-step multi-transition cycle yielding 4 distinct notifications**, concurrent duplicate key graceful handling, repeated cancellation rejection, full lifecycle parity, notification insertion failure fault tolerance).
    - Backend Notification Suite (`backend/test_notification_suite.py`): **14/14 tests passed in 9.48s**.
    - Backend Donation Lifecycle Suite (`backend/test_donation_lifecycle_suite.py`): **29/29 tests passed in 32.75s**.
    - Backend Auth Suite (`backend/test_auth_suite.py`): **10/10 tests passed in 2.16s**.
    - Total Backend Tests: **70/70 tests passed**.
    - Frontend production build (`npm run build`): **2635 modules transformed cleanly in 6.05s** with zero errors.

- **Phase 7.4.4: Frontend Notification API Service Layer & Context Sync (COMPLETED)**:
  - **Notification API Service (`frontend/src/services/notificationApi.js`)**:
    - `getNotifications(params, config)`: Fetches paginated notifications (`GET /api/notifications`) with `requiresAuth: true`, cleanly mapping frontend camelCase `unreadOnly` to backend `unread_only`.
    - `getUnreadNotificationCount(config)`: Fetches caller's unread count (`GET /api/notifications/unread-count`) with `requiresAuth: true`.
    - `markNotificationAsRead(id, config)`: Marks single notification as read (`PATCH /api/notifications/:id/read`) with `requiresAuth: true`.
    - `markAllNotificationsAsRead(config)`: Marks all caller notifications as read (`POST /api/notifications/read-all`) with `requiresAuth: true`.
    - `deleteNotification(id, config)`: Deletes notification (`DELETE /api/notifications/:id`) with `requiresAuth: true`.
    - **Demo Session Isolation (`assertNotDemo()`)**: All 5 notification API methods invoke `assertNotDemo()`, throwing a `DemoModeError` (`status: 403`, `code: 'DEMO_MODE_BLOCKED'`) before any network dispatch if invoked under demo sessions or explicit `isDemo: true`.
  - **DonationContext Integration (`frontend/src/context/DonationContext.jsx`)**:
    - **Exposed Notification State & Actions**: `notifications`, `unreadCount`, `markAsRead`, `markNotificationAsRead`, `markAllAsRead`, `markAllNotificationsAsRead`, `deleteNotification`, and `refreshNotifications`.
    - **Backend Single Source of Truth for Real Users**: `syncDonations()` fetches live notifications and unread count from the backend; `markAsRead`, `markAllAsRead`, and `deleteNotification` invoke `notificationApi` endpoints while keeping local state and `serverUnreadCount` synchronized.
    - **Strict Demo Mode Isolation**: Demo sessions retain existing demo notification fixtures and `mealmitra_demo_notifications` localStorage persistence without ever calling backend notification APIs.
    - **Zero Storage Leak for Real Users**: Real authenticated user notifications are strictly in-memory and NEVER written to localStorage or sessionStorage.
    - **Account Switch & Logout Protection**: Account switches and logouts immediately increment `activeRequestIdRef`, reset notifications and unread count to 0, and discard any stale in-flight asynchronous responses.
    - **Public User Safety**: Unauthenticated users (`user === null`) receive public donations only; notifications and unread count are set to empty/0 without attempting protected API calls.
    - **Human-Readable Timestamp Normalization (`formatNotificationTimestamp`)**: Automatically formats backend ISO 8601 UTC timestamps to relative labels (`"Just now"`, `"5m ago"`, `"2h ago"`, `"Yesterday"`, `"3d ago"`) matching `NotificationsPage.jsx` UI expectations without modifying page components.
  - **Automated Frontend Test Suites**:
    - Notification API Service Suite (`frontend/test_notification_api.mjs`): **8/8 tests passed** (endpoints, param mapping, unread count, single read, all read, deletion, demo session pre-network block, explicit `isDemo` block, error propagation).
    - DonationContext Notification Suite (`frontend/test_notification_context.mjs`): **All tests passed** (AST syntax validation, format helper accuracy, real user lifecycle sync/unread/read/delete, demo isolation with zero backend calls, account switch cleanup, logout reset, stale async response discard).
    - Regression Suites: Phase 7.3.1 Donation API tests (11/11 passed), Phase 7.3.3.3A MyRequestsPage tests (10/10 passed), Vite production build (0 errors, exit code 0).

- **Phase 7.4.5: Notifications UI Integration & Navbar Badge (COMPLETED)**:
  - **NotificationsPage Integration (`frontend/src/pages/shared/NotificationsPage.jsx`)**:
    - Connected directly to `useDonations()` context methods (`notifications`, `unreadCount`, `markAsRead`, `markAllAsRead`, `deleteNotification`, `refreshNotifications`, `loading`, `error`).
    - **Safe Link Navigation (`isSafeInternalLink`)**: Strictly validates notification navigation targets. Admits valid internal relative paths (e.g. `/shelter/browse`, `/restaurant/donations`, `/shelter/requests`) while rejecting external URLs (`https://`, `http://`), protocol-relative links (`//`), embedded script schemes (`javascript:`), and malformed strings.
    - **In-Flight Action Locking**: Tracks `actionLoadingId` to prevent duplicate submissions or concurrent actions while an operation (mark as read, mark all as read, delete, refresh) is in flight.
    - **Error Handling & Non-Optimistic Safety**: If an API mutation fails, notifications are preserved in local state; displays a contextual error banner with an inline "Retry" button that invokes `refreshNotifications()`.
    - **UI State Coverage**:
      - Loading: Displays `Loader2` spinner and status text when initial notifications are being retrieved.
      - Empty All Alerts: Displays clear zero-state graphic and helpful message when all alerts list is empty.
      - Empty Unread Alerts: Displays check icon and "No unread alerts" with a quick-switch button to "View All Alerts".
      - Success feedback: Displays non-intrusive auto-dismissing toast notifications on deletion or mark-all.
      - Relative timestamps & read/unread badge styling: Unread notifications display an accent background and a distinct unread indicator dot; read notifications display clean white backgrounds.
  - **Navbar Integration (`frontend/src/components/layout/Navbar.jsx`)**:
    - Connected directly to `unreadCount` from `DonationContext`.
    - **Dynamic Badge Display**: Shows current unread count; hides badge completely when `unreadCount <= 0`; caps counts exceeding 99 to `'99+'`.
    - **Accessibility & Navigation**: Notification icon links directly to `/notifications` across both desktop action bar and mobile header bar with dynamic `title` and `aria-label` tags.
    - **Mobile Drawer Support**: Displays count badge alongside Notifications drawer navigation item for both restaurant and shelter roles.
  - **Demo & Account Isolation**:
    - Neither `NotificationsPage.jsx` nor `Navbar.jsx` contains direct `localStorage` or `sessionStorage` accesses.
    - Relies strictly on `DonationContext` for role and demo isolation, ensuring that account switches or logouts immediately clear notifications and badge counters.
  - **Automated Verification Suites**:
    - Notifications UI & Navbar Suite (`frontend/test_notifications_ui.mjs`): **13/13 test areas passed** (AST transforms, link safety whitelist/blacklist, badge computation & 99+ cap, rendering, mark as read, delete, mark all as read, mutation failure safety, retry action, duplicate action prevention, filter tabs, demo isolation).
    - Frontend Regression Suites: `test_notification_api.mjs` (8/8 passed), `test_notification_context.mjs` (all passed), `test_donation_api.mjs` (11/11 passed), `test_my_requests_page.mjs` (10/10 passed).
    - Production build (`npm run build`): **2636 modules transformed cleanly in 12.71s** with zero errors.

- **Phase 7.4.6: Smart Notification Refresh & Event-Driven Synchronization (COMPLETED)**:
  - **Smart Refresh Architecture in `DonationContext.jsx`**:
    - **Visibility & Focus Triggers**: Automatically syncs notifications on browser tab visibility restoration (`document.addEventListener('visibilitychange')` when `document.visibilityState === 'visible'`) and window focus (`window.addEventListener('focus')`).
    - **Cooldown Throttling (`NOTIFICATION_REFRESH_COOLDOWN_MS = 30000`)**: Prevents redundant network calls by enforcing a 30-second cooldown threshold (`now - lastNotificationRefreshTimeRef.current < 30000`). If a successful refresh occurred within 30 seconds, subsequent automatic events return the cached notifications immediately.
    - **Manual Refresh Cooldown Bypass**: Manual refresh actions (e.g. from NotificationsPage or lifecycle mutations like claim, verify, cancel) pass `{ bypassCooldown: true }` to immediately dispatch network requests regardless of the cooldown timer.
    - **Concurrency Locking**: Utilizes `isRefreshingNotificationsRef` to block overlapping automatic or simultaneous requests. When both `visibilitychange` and `focus` fire concurrently, exactly one backend request is dispatched.
    - **Failure Fault Tolerance**: If a refresh fails, the error is logged/propagated without updating `lastNotificationRefreshTimeRef`, ensuring that future retry attempts are never blocked by a false cooldown.
    - **Role, Demo & Public Isolation**:
      - Event listeners are attached strictly for authenticated real users (`user && !user.isDemo`).
      - Public visitors (`user === null`) and demo users (`user.isDemo === true`) never attach window/document listeners and never dispatch backend notification requests.
    - **Session & Account Transition Cleanup**:
      - On account switch or logout, listeners are detached cleanly in `useEffect` cleanup.
      - User key changes reset `lastNotificationRefreshTimeRef.current = 0`, `isRefreshingNotificationsRef.current = false`, and clear state immediately.
      - Active request token tracking (`activeRequestIdRef`) rejects any in-flight asynchronous responses from previous sessions.
  - **NotificationsPage Integration (`frontend/src/pages/shared/NotificationsPage.jsx`)**:
    - `handleRefresh` manual button passes `{ bypassCooldown: true }` to guarantee immediate live synchronization and error reporting.
  - **Automated Verification Suites**:
    - Smart Notification Refresh Suite (`frontend/test_smart_notification_refresh.mjs`): **10/10 test areas passed** (AST transforms, 30s constant export, initial session sync, cooldown throttling, manual refresh bypass, failure cooldown preservation, visibility/focus triggers, simultaneous event deduplication, public/demo isolation, account switch/logout cleanup).
    - Full Frontend Regression Suites: `test_notifications_ui.mjs` (13/13 passed), `test_notification_api.mjs` (8/8 passed), `test_notification_context.mjs` (all passed), `test_donation_api.mjs` (11/11 passed), `test_my_requests_page.mjs` (10/10 passed).
    - Production build (`npm run build`): **2636 modules transformed cleanly in 4.26s** with zero errors.

- **Phase 7.4.6.1: Smart Refresh Concurrency Corrections (COMPLETED)**:
  - **Identified Defects & Root Cause Analysis**:
    1. *Stale Lock Ownership Leak*: In `refreshNotifications`, when User A started a refresh and then switched to User B while Request A was pending, Request A's `finally` block unconditionally executed `isRefreshingNotificationsRef.current = false;`, prematurely releasing User B's active refresh lock while Request B was still in-flight.
    2. *Manual Refresh Stale Cache Return*: When an automatic refresh was already in flight, a manual refresh (`bypassCooldown: true`) immediately returned the stale `notificationsRef.current` without waiting for the in-flight network request.
  - **Architectural Corrections in `DonationContext.jsx`**:
    - **Request-Specific Lock Ownership (`activeRefreshPromiseRef` & `notificationRefreshIdRef`)**:
      - Each refresh invocation acquires a monotonically incremented `refreshId` (`++notificationRefreshIdRef.current`).
      - An in-flight request record `{ id, requestId, userKey, promise }` is tracked in `activeRefreshPromiseRef.current`.
      - In `finally`, lock release is strictly guarded: `if (activeRefreshPromiseRef.current?.id === refreshId) { activeRefreshPromiseRef.current = null; isRefreshingNotificationsRef.current = false; }`.
      - Stale requests from prior accounts or earlier tokens cannot release, modify, or interfere with a newer request's concurrency lock.
      - Failed requests still release their own lock safely via the same ID check.
    - **In-Flight Promise Awaiting for Same-Account Refreshes**:
      - If a manual or concurrent refresh occurs while an active refresh for the same user account is already in flight (`activeRefreshPromiseRef.current.userKey === currentUserKeyRef.current`), the caller receives and awaits `activeRefreshPromiseRef.current.promise`.
      - Ensures `NotificationsPage.jsx` action loading spinner stays active until fresh network data arrives, returning the real fresh result or propagating network errors to the caller.
      - Never reuses an in-flight promise belonging to a different user account.
    - **Account Switching & Concurrency Guarantees**:
      - Account switches immediately invalidate `activeRefreshPromiseRef.current = null` and reset `isRefreshingNotificationsRef.current = false`.
      - Subsequent automatic events during in-flight requests do not dispatch redundant duplicate HTTP calls.
  - **Automated Verification Suites**:
    - **Smart Notification Refresh & Concurrency Suite (`frontend/test_smart_notification_refresh.mjs`)**: **All 16 test areas passed (100% success)**:
      - AST syntax transforms, 30s constant export.
      - Subtests 3A–3J: Initial session sync, cooldown throttling, manual refresh bypass, failure cooldown preservation, visibility/focus triggers, simultaneous event deduplication, public/demo isolation, account switch/logout cleanup.
      - Subtests 4A–4F: Concurrency regression tests covering all 12 required scenarios (stale A resolves while B pending, stale A rejects while B pending, B lock remains active after A resolves/rejects, deduplication during B in-flight, manual refresh awaits existing automatic request, manual refresh propagates errors, manual refresh for B never reuses A's promise, successful/failed refresh releases only its own lock, 30s cooldown preservation, account-switch data isolation).
    - **Frontend Regression Suites**:
      - Notification API Service Suite (`test_notification_api.mjs`): **8/8 passed**.
      - DonationContext Notification Suite (`test_notification_context.mjs`): **All passed**.
      - Notifications UI Suite (`test_notifications_ui.mjs`): **13/13 passed**.
      - DonationContext Lifecycle Suite (`test_donation_context.mjs`): **All passed**.
      - MyDonationsPage Suite (`test_my_donations_page.mjs`): **11/11 passed**.
      - MyRequestsPage Suite (`test_my_requests_page.mjs`): **10/10 passed**.
      - BrowseFoodPage Suite (`test_browse_food_page.mjs`): **All passed**.
      - DonateFoodPage Suite (`test_donate_food_page.mjs`): **All passed**.
      - Donation API Suite (`test_donation_api.mjs`): **11/11 passed**.
      - MyDonations Flash Banner Suite (`test_my_donations_flash.mjs`): **All passed**.
    - **Backend Test Suites**:
      - Notification Suite (`backend/test_notification_suite.py`): **14/14 tests passed in 27.29s**.
      - Lifecycle Notification Suite (`backend/test_lifecycle_notification_suite.py`): **17/17 tests passed in 37.41s**.
      - Donation Lifecycle Suite (`backend/test_donation_lifecycle_suite.py`): **29/29 tests passed in 41.48s**.
      - Authentication Suite (`backend/test_auth_suite.py`): **10/10 tests passed in 6.55s**.
    - **Production Build (`npm run build`)**: **2636 modules transformed cleanly with 0 errors**.
    - **Production Realism & Demo Cleanup (November 2026)**:
      - **Phase 1 (Security & Tenant Isolation)**: Eliminated cross-tenant data leaks and fallback mock IDs (`user-rest-101`, `user-shel-202`) across `RestaurantDashboard`, `ShelterDashboard`, `MyDonationsPage`, `BrowseFoodPage`, `MyRequestsPage`, `RestaurantProfilePage`, and `ShelterProfilePage`. Filtered dashboard metrics strictly by authenticated user ID.
      - **Phase 2 (Removal of Demo Subsystem)**: Removed demo login buttons from `LoginPage`, eliminated `loginDemo` and `DEMO_USERS` definitions from `AuthContext`, purged all mock fixture data (`INITIAL_DONATIONS`, `INITIAL_NOTIFICATIONS`), mock PINs (`4829`), and `localStorage` mock overrides from `DonationContext`. All operations now route through real backend APIs.
      - **Phase 3 (Fabricated Information Removal & Real Ecosystem Stats)**: Replaced fake profiles with real synchronized profile data. Added `@router.get("/impact-stats")` to `donations.py` counting only completed (`picked_up`) rescues and verified partners from MongoDB. Updated `HomePage.jsx` to display real-time live metrics, live listings, and empty network readiness states (completely removing CO2 metric and mock simulation cards).
      - **Phase 4 (Genuine Settings Functionality)**: Updated `SettingsPage.jsx` with real Firebase Auth password modification (`reauthenticateWithCredential` + `updatePassword`), Google Single Sign-On account guidance, and persistent notification preferences wired to backend `PUT /api/profile/{userId}/preferences`.
      - **Phase 5 (Production Backend Reliability & Fail-Fast Gate)**: Implemented `check_fail_fast_db()` across all API routes (`auth.py`, `donations.py`, `notifications.py`, `profile.py`). In production mode (`MEALMITRA_MODE=production`), any MongoDB unavailability immediately returns `HTTP 503 Service Unavailable` rather than silently degrading into in-memory dictionaries.
      - **Phase 6 (Production Cleanup Corrections - November 2026)**:
        - **Backend Demo Profile Purge**: Emptied `_FALLBACK_PROFILES = {}` in `backend/app/routes/profile.py`, purging all fabricated individuals (Vikram Sethi, Priya Sharma), organizations (Royal Kitchen, Anandam Shelter), and mock contact details. Removed fabricated `"Partner Organization"` fallback responses; missing profiles return genuine `404 Not Found`. Purged `_FALLBACK_DONATIONS = []` in `donations.py`.
        - **Secure Profile Retrieval**: `GET /api/profile/{user_id}` strictly requires valid Firebase authentication (`current_user = Depends(get_current_firebase_user)`). Cross-user access is blocked with `HTTP 403 Forbidden`. Nonexistent profiles return `HTTP 404 Not Found`. Updated `frontend/src/services/api.js` (`getRestaurantProfile`, `getShelterProfile`) to send `requiresAuth: true`.
        - **Strict Database Fail-Fast & Exception Handling**: Added `fail_fast_on_exception(e)` to `connection.py`. Wrapped all MongoDB queries in `auth.py`, `donations.py`, `notifications.py`, and `profile.py` with `fail_fast_on_exception(e)` to prevent silent exception swallowing. In production mode (`MEALMITRA_MODE=production`), database disconnection or driver exceptions immediately return `HTTP 503 Service Unavailable` and completely block in-memory fallback stores (`_FALLBACK_PROFILES`, `_FALLBACK_USERS`, `_FALLBACK_DONATIONS`, `_FALLBACK_NOTIFICATIONS`).
        - **Profile & Preference Persistence**: Verified genuine MongoDB write on `PUT /api/profile/{user_id}/preferences` and `PUT /api/profile/{user_id}/location` with strict ownership checks (`HTTP 403 Forbidden` on UID mismatch).
        - **Production Security Test Suite (`backend/test_production_security_suite.py`)**: Added 9 comprehensive automated tests validating unauthenticated profile rejection (401), cross-user profile rejection (403), nonexistent profile rejection (404), cross-user profile update rejection (403), cross-user preference update rejection (403), MongoDB outage in production (503), MongoDB driver exceptions in production (503), in-memory fallback blocking in production (503/404), and successful authenticated persistence.
        - **Full Regression Verification**: All 99 backend unit tests passed (100% success), all 11 standalone frontend suites passed (100% success), and frontend production build transformed 2636 modules in 32.28s with zero errors.
      - **Phase 7 (Final Backend Reliability and Authorization Review - November 2026)**:
        - **Fail-Fast Startup & Real-Time Live Status**:
          - Synchronized `global is_connected` in `backend/app/database/connection.py` so `check_database_connection()` always reflects the latest live ping state.
          - Updated `lifespan` in `backend/app/main.py`: in production mode (`MEALMITRA_MODE=production`), backend immediately fails fast and raises `RuntimeError` on startup if MongoDB Atlas is unreachable.
          - Health endpoint `GET /health` explicitly reports `503 Service Unavailable` with `status: "unhealthy"` if database is down when fail-fast is enabled, preventing load balancers from routing traffic to a disconnected backend.
          - Differentiated required index errors (critical, triggers fail-fast in production) from optional index duplicate key warnings. Redacted all connection credentials in logs.
        - **Tenant Isolation & Authorization Hardening**:
          - `backend/app/routes/donations.py`: Integrated `get_optional_firebase_user`: `list_donations` blocks Restaurant A from supplying or querying Restaurant B's `restaurant_id` (`HTTP 403 Forbidden`); queries without `restaurant_id` by authenticated restaurants automatically bind to caller's ID. Non-available donation statuses require authentication (`HTTP 401 Unauthorized`).
          - Sanitization: Non-owners viewing claimed donations have private details (`contactPhone`, `notes`) stripped from `claimedBy`; cryptographic secrets and PIN values (`pinHmac`, `pinSalt`, `pinNonce`, `pinCiphertext`, `pickupPin`, `pinFailedAttempts`) are completely absent from all public donation schemas.
          - Claiming & Verification Guards: Purged fake default shelter contacts (`+91 99999 99999`, `Shelter Partner`). PIN recovery (`GET /api/donations/{id}/pin`) strictly restricted to the registered shelter claimant (`HTTP 403`). Physical pickup verification (`POST /api/donations/{id}/verify-pickup`) strictly restricted to donor restaurant owner (`HTTP 403`). Cancellation (`POST /api/donations/{id}/cancel`) restricted to donor restaurant owner or claiming shelter (`HTTP 403`).
        - **Database Error Resilience & True HTTP Semantics**:
          - `backend/app/routes/auth.py`: Duplicate-check exception handling during registration now immediately raises `HTTP 503 Service Unavailable` instead of treating an error as `existing_user = None` (preventing accidental duplicate creation or downstream crashes).
          - `backend/app/routes/profile.py`: Updating location (`PUT /api/profile/{id}/location`) or preferences (`PUT /api/profile/{id}/preferences`) verifies user existence prior to update; if record is missing or `matched_count == 0`, raises `HTTP 404 Not Found` (never inventing data). Database driver exceptions return `HTTP 503`.
          - `backend/app/routes/donations.py` & `backend/app/routes/notifications.py`: All database driver failures in `claim_donation`, `verify_pickup`, `cancel_donation`, `get_donation`, and notification operations explicitly raise `HTTP 503 Service Unavailable`, never masking driver errors as misleading `404 Not Found`, `409 Conflict`, or `429 Too Many Requests`.
        - **Automated Verification**:
          - Production security test suite (`backend/test_production_security_suite.py`): 10/10 tests passed.
          - Full backend test discovery suite (`python -m unittest discover -s backend -p "test_*.py"`): 100/100 tests passed.
          - Standalone frontend test suites (`test_*.mjs`): 11/11 suites passed.
          - Frontend production build (`npm --prefix frontend run build`): 2636 modules transformed cleanly with 0 errors.
      - **Phase 8 (Final Donation Authorization and Database Reliability Review - November 2026)**:
        - **Firebase Authentication on Frontend API Requests**:
          - Updated Axios request interceptor in `frontend/src/services/api.js`: automatically attaches Firebase Bearer token whenever `auth.currentUser` exists (unless `config.skipAuth === true` or explicit demo session).
          - Preserves genuinely public browsing for unauthenticated visitors (requests dispatched without Authorization header).
          - Preserves explicit `requiresAuth: true` on protected operations (`createDonation`, `claimDonation`, `getPickupPin`, `verifyPickup`, `cancelDonation`).
        - **Donation Listing Authorization (`list_donations` in `backend/app/routes/donations.py`)**:
          - Unauthenticated callers: restricted strictly to available, unexpired donations. Any `status_filter` other than `"available"` returns `401 Unauthorized`. If `restaurant_id` is supplied, status is still strictly restricted to available/unexpired.
          - Authenticated shelters: restricted strictly to available, unexpired donations in general browsing. Requesting private statuses (`status_filter=all` or `claimed`) returns `403 Forbidden`.
          - Authenticated restaurants: can browse all donation statuses belonging strictly to their own restaurant. Querying another restaurant's `restaurant_id` returns `403 Forbidden`.
        - **Single Donation Retrieval Privacy (`get_donation` in `backend/app/routes/donations.py`)**:
          - Unauthenticated visitors and unrelated shelters can retrieve only available, unexpired donations (200).
          - Owning donor restaurant can retrieve its own records across all statuses (200).
          - Claiming shelter can retrieve its own active claimed record (200).
          - Inaccessible private records (claimed, picked_up, cancelled, or expired) return `404 Not Found` for unrelated/anonymous callers to prevent leaking existence.
        - **Authoritative Ownership Resolution & Contact Privacy**:
          - Replaced loose ID comparisons in `donations.py` with authoritative helpers `_is_donor_restaurant` and `_is_claiming_shelter`. Resolves Firebase UID, profile ID, role collection ID, and database links.
          - Hardened `resolve_firebase_uid` in `backend/app/utils/notifications.py` to verify that queried document matches `profile_or_role_id` before returning, defending against query leakage and mock collisions.
          - Updated `_sanitize_donation`: preserves claimant contact phone for the owning restaurant and notes for the claiming shelter, while masking contact info for unrelated users and stripping all internal PIN and cryptographic fields (`pinHmac`, `pinSalt`, `pinNonce`, `pinCiphertext`, etc.).
        - **Database Connection Ordering & Fail-Fast Hardening (`backend/app/database/connection.py`)**:
          - Resolved module-level definition ordering: defined `is_fail_fast_enabled()`, `check_fail_fast_db()`, and `fail_fast_on_exception()` prior to MongoClient and index initialization to prevent `NameError`.
          - Required index creation failures in production mode now explicitly raise `RuntimeError` on startup.
          - `fail_fast_on_exception(e)` reliably raises `503 Service Unavailable` on database driver exceptions, preventing accidental in-memory fallback.
        - **Cancellation & Claim Release Concurrency Hardening (`cancel_donation` in `backend/app/routes/donations.py`)**:
          - Implemented conditional MongoDB compare-and-set updates in `cancel_donation`: constructed `cancel_filter` requiring original `status`, and for claimed donations, strict matching of `claimSessionId` and `claimedBy.shelterId`.
          - If `find_one_and_update` returns `None` due to a concurrent state change, returns `HTTP 409 Conflict` with `"Donation state changed. Please refresh and try again."` instead of 404, preventing stale cancellations from overwriting active claims or completed handoffs.
          - In-memory fallback branch now clones `old_doc = copy.deepcopy(doc)` before mutating `doc`, ensuring `_dispatch_cancellation_notification` receives accurate pre-mutation state for recipient resolution.
        - **MongoDB Client Resource Cleanup & FastAPI Lifespan Integration (`backend/app/database/connection.py`, `backend/app/main.py`)**:
          - Eliminated Python 3.14 `ResourceWarning: Unclosed MongoClient` emitted when module-level global client was not explicitly closed upon application shutdown or process exit.
          - Implemented safe, idempotent `close_database_connection()` in `backend/app/database/connection.py` that closes `client`, resets `client = None`, `db = None`, `is_connected = False`, and catches network/socket teardown exceptions safely.
          - Integrated cleanup into FastAPI lifespan (`lifespan(app: FastAPI)` in `backend/app/main.py`) via `try / finally: close_database_connection()`, guaranteeing client is closed upon server shutdown and on startup failures.
          - Registered `atexit.register(close_database_connection)` for clean exit of standalone test runners and CLI scripts.
          - Added reload guard in `connection.py` (`globals().get("client")`) and pre-reload cleanup in `test_15` to ensure `importlib.reload(conn_mod)` does not orphan open connections.
          - Preserved shared module-level client across unit tests, with targeted test isolation in `backend/test_database_cleanup_suite.py` and `backend/test_e2e_safety_suite.py`.
        - **Deployment-Readiness Audit & Cloud Hosting Configuration (Render + Vercel)**:
          - **Backend Production CORS Enhancement (`backend/app/main.py`)**: Configured dynamic CORS supporting `CORS_ORIGINS` (comma-separated list of exact production domains, e.g. `https://mealmitra.vercel.app`) and optional `CORS_ORIGIN_REGEX` (for preview branch domains), while preserving local development origins (`localhost:5173`, `127.0.0.1:5173`, `localhost:3000`). If `CORS_ORIGIN_REGEX` is omitted, production CORS is restricted strictly to the exact domains in `CORS_ORIGINS`.
          - **Frontend Single Page Application Routing (`frontend/vercel.json`)**: Added standard SPA rewrite rule (`"rewrites": [{"source": "/(.*)", "destination": "/"}]`) to prevent HTTP 404 on deep links and browser page refreshes on Vercel.
          - **React Hook Rules Compliance (`frontend/src/context/DonationContext.jsx`)**: Replaced conditional `try/catch` invocation around `useAuth()` with unconditional `useContext(AuthContext)`, safely defaulting to `null` outside provider contexts and eliminating linter errors.
        - **Verified Cloud Deployment Settings**:
          - **Render (FastAPI Backend)**:
            - Root Directory: `backend`
            - Build Command: `pip install -r requirements.txt`
            - Start Command: `uvicorn app.main:app --host 0.0.0.0 --port $PORT`
            - Health Check Path: `/health`
            - Required Environment Variables: `MEALMITRA_MODE=production`, `MONGODB_URL`, `DATABASE_NAME=mealmitra`, `FIREBASE_PROJECT_ID=mealmitra-188e2`, `PIN_ENCRYPTION_KEY`, `PIN_HMAC_KEY`, `CORS_ORIGINS` (optional: `CORS_ORIGIN_REGEX`, `FAIL_FAST_ON_DB_DISCONNECT=true`).
          - **Vercel (React + Vite Frontend)**:
            - Root Directory: `frontend`
            - Build Command: `npm run build`
            - Output Directory: `dist`
            - Install Command: `npm install`
            - Required Environment Variables: `VITE_API_URL=https://<your-render-app>.onrender.com/api`, `VITE_FIREBASE_API_KEY`, `VITE_FIREBASE_AUTH_DOMAIN`, `VITE_FIREBASE_PROJECT_ID`, `VITE_FIREBASE_APP_ID`.
            - Optional Environment Variables: `VITE_FIREBASE_STORAGE_BUCKET` (from Firebase Console), `VITE_FIREBASE_MESSAGING_SENDER_ID`, `VITE_FIREBASE_MEASUREMENT_ID`.
          - **Firebase Console Manual Configuration**: Add Vercel deployment domain to **Authentication -> Settings -> Authorized Domains**.
        - **Automated Verification**:
          - Dedicated MongoDB cleanup suite (`backend/test_database_cleanup_suite.py`): **6/6 passed**.
          - Donation Lifecycle Suite (`backend/test_donation_lifecycle_suite.py`): **32/32 passed**.
          - Full backend test discovery suite (`python -W default -m unittest discover -s backend -p "test_*.py"`): **107/107 passed** across all 8 test suites with **ZERO** `ResourceWarning: Unclosed MongoClient`.
          - Standalone frontend test suites (`test_*.mjs`): **11/11 passed**.
          - Frontend production build (`npm --prefix frontend run build`): **2636 modules transformed cleanly with 0 errors**.

### 12.2 Remaining Integration Roadmap
1. **Production Deployment & Remote Hosting**: Deploy FastAPI backend to cloud host (e.g., Render/Railway/Fly) and Vite frontend to Vercel/Netlify.
2. **WebSockets for Real-Time Dispatch**: Planned live WebSocket router for instant push notifications between restaurants and shelters.

---

## 13. CONTINUOUS AUTOMATIC SYNCHRONIZATION PROTOCOL

> [!IMPORTANT]
> **MANDATORY CONTEXT INTEGRITY CONTRACT**
> `context.md` is the project's single source of truth and must **NEVER** become outdated.
>
> On **EVERY** subsequent turn or user request where you:
> - Add a new feature or endpoint
> - Modify an existing page, layout, or component
> - Add, rename, or remove form fields or validation rules
> - Update database schemas, collections, or indexes
> - Modify navigation flows, authentication guards, or role permissions
> - Install or remove package dependencies or environment variables
> - Fix bugs that alter application behavior
>
> You **MUST** update `context.md` as part of the exact same task turn before concluding your response.
>
> **Rules for Updating**:
> 1. Update the affected section immediately.
> 2. Remove obsolete or replaced functionality.
> 3. Verify that documented file paths, component names, and endpoints match the actual filesystem and codebase.
> 4. Summarize changes made to `context.md` in your user response.

# CareSync Backend API

Production-grade, modular **Node.js + Express.js + TypeScript + MongoDB (Mongoose)** REST API backend for **CareSync — Next-Gen Telehealth & Specialist Care Booking Platform**.

## Live Deployment
- **Backend API URL:** [https://caresync-backend-peach.vercel.app](https://caresync-backend-peach.vercel.app)
- **Frontend URL:** [https://caresync-frontend-rho.vercel.app](https://caresync-frontend-rho.vercel.app)
- **Health Check:** [https://caresync-backend-peach.vercel.app/api/health](https://caresync-backend-peach.vercel.app/api/health)

## Folder Structure

```text
src/
├── config/       # env.ts, db.ts
├── controllers/  # Request handlers matching exact frontend contracts
├── middleware/   # auth.ts (JWT + RBAC), errorHandler.ts, validate.ts, rateLimiters.ts
├── models/       # User, Doctor, TimeSlot, Appointment, Transaction, SupportTicket, Review, Department
├── routes/       # Express routers mounted under /api/*
├── seed/         # Idempotent seed script (npm run seed)
├── services/     # ai.service.ts, payment.service.ts, analytics.service.ts
├── types/        # Express Request augmentation
├── utils/        # AppError, asyncHandler, jwt, invoicePdf
├── app.ts        # Express app configuration
└── server.ts     # Server bootstrap & graceful shutdown
```

## Setup

1. Install dependencies:
   ```bash
   npm install
   ```
2. Create `.env` from `.env.example` and configure `MONGODB_URI`, `JWT_SECRET`, `CLIENT_URL`, `GOOGLE_CLIENT_ID`, `SSLCOMMERZ_STORE_ID`, `SSLCOMMERZ_STORE_PASS`, and `GEMINI_API_KEY`.
3. Seed the database (idempotent):
   ```bash
   npm run seed
   ```
4. Run locally:
   ```bash
   npm run dev
   ```
5. Build & start for production:
   ```bash
   npm run build
   npm start
   ```

## Seeded Test Credentials

| Role | Email | Password |
| :--- | :--- | :--- |
| **Admin** | `superadmin@caresync.health` | `CareSync#9284!` |
| **Doctor / Operator** | `farhana.rahman@caresync.com` | `Doctor@1234` |
| **Patient (`user`)** | `patient@caresync.com` | `Patient@1234` |

## REST API Endpoints

### Auth (`/api/auth`)
- `POST /register` → `{ token, user }` (creates pending `Doctor` record if `role === "operator"`)
- `POST /login` → `{ token, user }`
- `POST /google` → verifies Google ID token → `{ token, user }`
- `GET /me` *(auth)* → `{ user }`
- `POST /logout` → clears auth cookie

### Users (`/api/users`, auth required)
- `PATCH /profile` → updates `name`, `phone`, `bio`, `avatar`, `clinicAffiliation`, `location` (blocks `email`/`role`)
- `GET /saved-doctors` → `{ doctors }`
- `PATCH /saved-doctors/:doctorId` → `{ savedDoctors, saved }`

### Doctors (`/api/doctors` — Challenge 4)
- `GET /?search=&department=&location=&minFee=&maxFee=&sort=rating_desc|fee_asc|fee_desc|experience_desc&page=1&limit=9&verifiedOnly=true` → `{ items, total, page, limit, totalPages }`
- `GET /me` *(operator | admin)* → logged-in doctor's application & verification status
- `PUT /me` *(operator | admin)* → submit or update doctor verification application
- `GET /:id` → `{ doctor }`

### Time Slots (`/api/slots`)
- `GET /?doctorId=...` → `{ slots }`
- `GET /my` *(operator | admin)* → `{ slots }`
- `POST /` *(operator | admin)* → session-injected doctor metadata + HTTP `409` overlap prevention → `{ slot }`
- `DELETE /:id` *(operator | admin)* → deletes only if `status === "Available"` and owned

### Appointments (`/api/appointments` — Challenge 2 & 3)
- `POST /` *(auth)* → collision-checked & atomic slot reservation (HTTP `409` on double-book) → `{ appointment }`
- `GET /my` *(auth)* → `{ appointments }`
- `GET /operator` *(operator | admin)* → `{ appointments }`
- `GET /:id` *(auth: owner | doctor | admin)* → `{ appointment }`
- `GET /:id/invoice` *(auth: owner | doctor | admin)* → downloadable PDF invoice
- `PATCH /:id/cancel` *(auth)* → cancels `Pending` booking & releases slot → `{ appointment }`
- `PATCH /:id/status` *(operator | admin)* → updates `status` & `attendance` → `{ appointment }`
- `PATCH /:id/notes` *(operator | admin)* → saves `consultationNotes` & `prescription[]` → `{ appointment }`

### Payments (`/api/payments` — SSLCommerz)
- `POST /init` *(auth)* → `{ paymentUrl, transactionId }`
- `POST|GET /success` → validates via SSLCommerz, marks `Paid`/`Confirmed`/`Booked`, redirects to client
- `POST|GET /fail` → marks failed, redirects to client
- `POST|GET /cancel` → marks cancelled & releases slot, redirects to client
- `POST /ipn` → idempotent server-to-server SSLCommerz webhook
- `GET /my` *(auth)* → `{ transactions }`

### Analytics (`/api/analytics` — Challenge 1)
- `GET /operator` *(operator | admin)* → `$match`/`$group`/`$project` pipeline → `{ totalAppointments, completedAppointments, cancelledAppointments, totalRevenue, averageRating, uniquePatients, monthlyVolume, modeBreakdown }`

### Admin (`/api/admin`, admin only)
- `GET /analytics` → `{ totalRevenue, totalUsers, totalDoctors, verifiedDoctors, pendingVerifications, activeAppointments, totalTransactions, monthlyRevenue, topSpecialties }`
- `GET /doctors` → `{ doctors }`
- `PATCH /doctors/:id/verify` → `{ verificationStatus, isVerified }`
- `GET /users` → `{ users }`
- `PATCH /users/:id/role` → `{ role }`
- `PATCH /users/:id/status` → ban/unban any user (`{ isActive }`) with self-ban protection
- `GET /transactions` → `{ transactions }`

### AI Health Assistant (`/api/ai`)
- `POST /chat` *(rate-limited)* → `{ reply, recommendedDepartment, urgencyLevel, suggestedDoctors, disclaimer }`

### Support Tickets (`/api/support`)
- `POST /tickets` → validates & saves ticket in MongoDB → `{ ticket }`

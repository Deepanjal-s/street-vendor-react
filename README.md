# 🍔 HyperLocal Food Delivery Platform

[![CI](https://github.com/Deepanjal-s/street-vendor-react/actions/workflows/ci.yml/badge.svg)](https://github.com/Deepanjal-s/street-vendor-react/actions/workflows/ci.yml)

**A MERN app where customers order from local street-food stalls, vendors run their menu and orders, and delivery
riders pick up and deliver, with role checks, server-side pricing and an order state machine enforced by the API.**

🔗 **Live:** https://street-vendor-react-ctae.vercel.app/ (frontend on Vercel, API on Render)

## Architecture

```mermaid
flowchart LR
  C[React + Vite client] -->|JWT, Idempotency-Key| A[Express API]
  A --> M[(MongoDB via Mongoose)]
  C -->|guest checkout| O[OTP request / verify] --> A
  V[Vendor dashboard] -->|menu, accept, prepare, ready| A
  R[Rider dashboard] -->|claim ready order, picked, delivered| A
```

Login, register and both OTP endpoints sit behind a per-IP rate limiter. Every order status change goes through one
state machine (`backend/utils/orderStatus.js`) as a single conditional database update.

## Security & reliability fixes

Each API fix has a regression test in `backend/test/`.

| Issue | Fix | Test |
|---|---|---|
| NoSQL injection at login: a query object such as `{"$ne": ""}` was accepted as the email | Credentials must be strings, else 400 | `hardening.test.js` (login and register only accept text credentials) |
| Two parallel status changes (e.g. cancel + accept) could both succeed | Status set by one conditional update; the losing request gets **409** (tested for cancel vs accept) | `hardening.test.js` (order status changes are atomic) |
| Two parallel verifications could both get a token from one OTP code, and a verification racing a resend could consume the new code | Code consumed atomically by id + hash; only the newest is valid; 5-attempt lockout | `hardening.test.js`, `otp.test.js` |
| A double-clicked or retried checkout created duplicate orders | Optional `Idempotency-Key` header + a unique index per customer (built at startup); the checkout button is also disabled while submitting | `hardening.test.js` (checkout idempotency) |
| Internal error messages (e.g. from the database) leaked in 500 responses; malformed JSON or vendor ids gave 500 | 400 for malformed JSON and vendor ids; 500 bodies say only "Server error" outside development | `hardening.test.js` (bad input is a 400, not a 500) |
| Unlimited login / register / OTP attempts | Per-IP rate limit (`AUTH_RATE_LIMIT`, default 20 per 15 min), 429 | `rateLimit.test.js` |
| Vendors could edit other vendors' menus, customers could read others' orders, totals came from the client | Ownership checks and server-side pricing | `authorization.test.js` |
| Saving a user twice re-hashed the password and locked them out | Hash only when the password changes | `user.test.js` |

## Features

### Customer

* User registration and login
* Browse vendors and menus
* Add items to cart
* Place orders
* View order history

### Vendor

* Vendor registration and login
* Manage menu items (Add, Update, Delete)
* View and manage incoming orders
* Vendor dashboard

### Delivery Partner

* Delivery partner registration and login
* View assigned orders
* Update order status
* Delivery dashboard

### Authentication & Security

* JWT-based authentication
* Role-based access control with **ownership checks**: vendors can only edit their own stall and menu, customers only see their own orders, delivery partners see ready orders and the ones assigned to them
* **Server-side pricing**: order totals are recomputed from the menu in the database, never trusted from the client
* **Order state machine**: every status change is checked against who may move an order from which state (`backend/utils/orderStatus.js`), and riders claim orders atomically
* Checkout OTP with a secure random code, a 5-attempt lockout and an explicit echo switch for demos (`OTP_DEV_ECHO=true`; there is no SMS provider yet)
* Per-IP rate limiting on login, registration and OTP endpoints (`AUTH_RATE_LIMIT`, default 20 per 15 minutes)

### Order lifecycle

```
pending ──vendor──▶ accepted ──vendor──▶ preparing ──vendor──▶ ready ──rider──▶ picked ──rider──▶ delivered
   │                   │                     │
   └─customer/vendor───┴───────vendor────────┴──────────▶ cancelled
```

A vendor can also move an order straight from accepted to ready.

## Tech Stack

**Frontend**

* React.js
* Vite
* React Router DOM
* CSS

**Backend**

* Node.js
* Express.js

**Database**

* MongoDB
* Mongoose

**Authentication**

* JSON Web Token (JWT)

**Deployment**

* Frontend: Vercel
* Backend: Render

## Project Structure

```text
backend/
├── config/
├── middleware/
├── models/
├── routes/

frontend/
├── src/
│   ├── features/   (auth, customer, vendor, delivery, home, shared)
│   ├── lib/        (API client)
│   ├── pages/
│   ├── services/
│   ├── App.jsx
│   └── main.jsx
```

## Local Setup

### Clone the repository

```bash
git clone https://github.com/Deepanjal-s/street-vendor-react.git
cd street-vendor-react
```

### Backend Setup

```bash
cd backend
npm install
```

Copy `backend/.env.example` to `backend/.env` and fill in `MONGODB_URI` and `JWT_SECRET`. Set `OTP_DEV_ECHO=true` locally so guest checkout can show the OTP
(there is no SMS provider); leave it off anywhere real users exist.
The server refuses to start without `JWT_SECRET`.

Run the backend:

```bash
npm run dev
```

Run the API test suite (mongodb-memory-server downloads a MongoDB binary on first run; no database install needed):

```bash
npm test
```

39 tests (Vitest + Supertest against an in-memory MongoDB). CI runs them, plus the frontend lint and build, on every
push to `main` and every pull request (`.github/workflows/ci.yml`).

### Frontend Setup

```bash
cd frontend
npm install
```

`frontend/.env` points at the deployed API. For a local API, create `frontend/.env.local` (it overrides `.env`):

```env
VITE_API_URL=http://localhost:5000/api
```

Run the frontend:

```bash
npm run dev
```

## Future Improvements

* Payment gateway integration
* Reviews and ratings
* Image upload support
* Real-time order tracking
* Map / distance-based vendor discovery (the vendor list already filters by name, cuisine and location text)

## Author

**Deepanjal Shukla**

* GitHub: https://github.com/Deepanjal-s
* LinkedIn: https://www.linkedin.com/in/deepanjal-shukla/

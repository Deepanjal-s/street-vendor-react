# 🍔 HyperLocal Food Delivery Platform

A full-stack MERN application that connects customers with local street food vendors and delivery partners. The platform allows customers to browse vendors, place orders, while vendors can manage their menus and delivery partners can handle deliveries.

## Live Demo

🔗 **Live Application:** https://street-vendor-react-ctae.vercel.app/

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
* Role-based access control with **ownership checks**: vendors can only edit their own stall and menu, customers only see their own orders, delivery partners only see ready or assigned orders
* **Server-side pricing**: order totals are recomputed from the menu in the database, never trusted from the client
* **Order state machine**: every status change is checked against who may move an order from which state (`backend/utils/orderStatus.js`), and riders claim orders atomically
* Checkout OTP with a secure random code, a 5-attempt lockout and an explicit dev-only echo switch
* Per-IP rate limiting on login, registration and OTP endpoints (`AUTH_RATE_LIMIT`, default 20 per 15 minutes)

### Order lifecycle

```
pending ──vendor──▶ accepted ──vendor──▶ preparing ──vendor──▶ ready ──rider──▶ picked ──rider──▶ delivered
   │                   │                     │
   └─customer/vendor───┴───────vendor────────┴──────────▶ cancelled
```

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
├── controllers/
├── middleware/
├── models/
├── routes/

frontend/
├── src/
│   ├── assets/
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

Copy `backend/.env.example` to `backend/.env` and fill in `MONGODB_URI` and `JWT_SECRET`.
The server refuses to start without `JWT_SECRET`.

Run the backend:

```bash
npm run dev
```

Run the API test suite (uses an in-memory MongoDB, no setup needed):

```bash
npm test
```

The tests cover authorization (cross-vendor edits, reading other customers' orders, status changes by the wrong role), server-side order pricing, OTP brute-force lockout, and a regression for a password double-hashing bug that locked users out after their profile was saved twice.

### Frontend Setup

```bash
cd frontend
npm install
```

Create a `.env` file:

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
* Search and filtering
* Image upload support
* Real-time order tracking
* Location-based vendor discovery

## Author

**Deepanjal Shukla**

* GitHub: https://github.com/Deepanjal-s
* LinkedIn: https://www.linkedin.com/in/deepanjal-shukla/

import 'dotenv/config'; // first, so modules that read process.env at import time see .env
import connectDB from './config/db.js';
import app from './app.js';
import Order from './models/Order.js';

if (!process.env.JWT_SECRET) {
  console.error('JWT_SECRET is not set. Refusing to start.');
  process.exit(1);
}

await connectDB();
// The checkout idempotency key relies on a unique index; build it before taking requests.
await Order.init();

const PORT = process.env.PORT || 5000;
app.listen(PORT, () => {
  console.log(`Server running on port ${PORT}`);
});

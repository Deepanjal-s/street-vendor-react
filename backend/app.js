import express from 'express';
import cors from 'cors';
import userRoutes from './routes/userRoutes.js';
import vendorRoutes from './routes/vendorRoutes.js';
import menuRoutes from './routes/menuRoutes.js';
import orderRoutes from './routes/orderRoutes.js';
import authRoutes from './routes/authRoutes.js';

const app = express();

// Behind Render's (or any) reverse proxy, trust the first hop so rate limiting
// sees each visitor's real IP instead of the proxy's.
if (process.env.RENDER || process.env.TRUST_PROXY === 'true' || process.env.NODE_ENV === 'production') {
  app.set('trust proxy', 1);
}

app.use(cors());
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

app.use('/api/users', userRoutes);
app.use('/api/auth', authRoutes);
app.use('/api/vendors', vendorRoutes);
app.use('/api/menus', menuRoutes);
app.use('/api/orders', orderRoutes);

app.get('/', (req, res) => {
  res.json({ message: 'Hyperlocal Food Ordering API is running...' });
});

// eslint-disable-next-line no-unused-vars
app.use((err, req, res, next) => {
  // Client mistakes are 400s, not server errors: unparsable JSON (body-parser sets err.status) and ids that
  // aren't ObjectIds (Mongoose CastError).
  if (err.type === 'entity.parse.failed') return res.status(400).json({ message: 'Malformed JSON body' });
  if (err.name === 'CastError') return res.status(400).json({ message: `Invalid ${err.path || 'id'}` });
  if (err.name === 'ValidationError') return res.status(400).json({ message: err.message });
  const fromErr = Number.isInteger(err.status) && err.status >= 400 && err.status < 600 ? err.status : null;
  const statusCode = fromErr ?? (res.statusCode === 200 ? 500 : res.statusCode);
  const dev = process.env.NODE_ENV === 'development';
  res.status(statusCode).json({
    // Internal error details (database messages etc.) stay out of production responses.
    message: statusCode >= 500 && !dev ? 'Server error' : err.message,
    stack: dev ? err.stack : undefined,
  });
});

export default app;

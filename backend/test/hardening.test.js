import { describe, it, expect, afterEach } from 'vitest';
import Order from '../models/Order.js';
import { app, request, registerUser, vendorWithMenu } from './helpers.js';

const placeOrder = (customer, vendor, item, headers = {}) =>
  request(app)
    .post('/api/orders')
    .set({ ...customer.auth, ...headers })
    .send({
      vendorId: vendor._id,
      items: [{ menuItemId: item._id, quantity: 1 }],
      deliveryAddress: 'NIT Sikkim',
    });

const ok = (res) => res.status >= 200 && res.status < 300;

afterEach(() => {
  delete process.env.OTP_DEV_ECHO;
});

describe('login and register only accept text credentials', () => {
  it('rejects a query object as the email', async () => {
    await registerUser('customer');
    await request(app)
      .post('/api/users/login')
      .send({ email: { $ne: null }, password: 'secret123' })
      .expect(400);
  });

  it('rejects a non-string password and a query object at register', async () => {
    await request(app).post('/api/users/login').send({ email: 'a@example.com', password: { $gt: '' } }).expect(400);
    await request(app)
      .post('/api/users/register')
      .send({ name: 'x', email: { $gt: '' }, password: 'secret123' })
      .expect(400);
  });
});

describe('order status changes are atomic', () => {
  it('lets only one of a parallel cancel and accept win', async () => {
    const { owner, vendor, item } = await vendorWithMenu();
    const customer = await registerUser('customer');
    const order = (await placeOrder(customer, vendor, item).expect(201)).body;

    const [cancel, accept] = await Promise.all([
      request(app).put(`/api/orders/${order._id}/status`).set(customer.auth).send({ status: 'cancelled' }),
      request(app).put(`/api/orders/${order._id}/status`).set(owner.auth).send({ status: 'accepted' }),
    ]);
    expect([cancel, accept].filter(ok)).toHaveLength(1);
    expect([cancel.status, accept.status].filter((s) => !ok({ status: s }))).toEqual([409]);
    const winner = ok(cancel) ? 'cancelled' : 'accepted';
    expect((await Order.findById(order._id)).status).toBe(winner);
  });
});

describe('OTP codes are used once', () => {
  it('gives a token to only one of two parallel verifications', async () => {
    process.env.OTP_DEV_ECHO = 'true';
    await registerUser('customer', { phone: '9000000010' });
    const { body } = await request(app).post('/api/auth/otp/request').send({ phone: '9000000010' }).expect(200);
    const verify = () => request(app).post('/api/auth/otp/verify').send({ phone: '9000000010', otp: body.devOtp });
    const results = await Promise.all([verify(), verify(), verify()]);
    expect(results.filter(ok)).toHaveLength(1);
  });

  // The race (a resend landing between reading and consuming a code) can't be timed reliably in a test; the
  // consume step's codeHash filter covers it. This checks the sequential behaviour around a resend.
  it('accepts only the newest code after a resend', async () => {
    process.env.OTP_DEV_ECHO = 'true';
    const ask = () => request(app).post('/api/auth/otp/request').send({ phone: '9000000011' }).expect(200);
    const first = (await ask()).body.devOtp;
    const second = (await ask()).body.devOtp;
    if (first !== second) {
      await request(app).post('/api/auth/otp/verify').send({ phone: '9000000011', otp: first }).expect(400);
    }
    await request(app).post('/api/auth/otp/verify').send({ phone: '9000000011', otp: second }).expect(200);
  });
});

describe('checkout idempotency', () => {
  it('returns the same order for a repeated key, even in parallel', async () => {
    await Order.init(); // build the unique index before racing
    const { vendor, item } = await vendorWithMenu();
    const customer = await registerUser('customer');
    const key = { 'Idempotency-Key': 'checkout-123456' };
    const results = await Promise.all([1, 2, 3].map(() => placeOrder(customer, vendor, item, key)));
    expect(results.every(ok)).toBe(true);
    expect(new Set(results.map((r) => r.body._id)).size).toBe(1);
    expect(await Order.countDocuments({ userId: customer._id })).toBe(1);
  });

  it('keeps keys per customer and rejects malformed keys', async () => {
    await Order.init();
    const { vendor, item } = await vendorWithMenu();
    const a = await registerUser('customer');
    const b = await registerUser('customer');
    const key = { 'Idempotency-Key': 'shared-key-0001' };
    const one = (await placeOrder(a, vendor, item, key).expect(201)).body;
    const two = (await placeOrder(b, vendor, item, key).expect(201)).body;
    expect(one._id).not.toBe(two._id);
    await placeOrder(a, vendor, item, { 'Idempotency-Key': 'bad key!' }).expect(400);
  });

  it('still creates separate orders without a key', async () => {
    const { vendor, item } = await vendorWithMenu();
    const customer = await registerUser('customer');
    await placeOrder(customer, vendor, item).expect(201);
    await placeOrder(customer, vendor, item).expect(201);
    expect(await Order.countDocuments({ userId: customer._id })).toBe(2);
  });
});

describe('bad input is a 400, not a 500', () => {
  it('answers malformed JSON with 400', async () => {
    const res = await request(app)
      .post('/api/users/login')
      .set('Content-Type', 'application/json')
      .send('{"email": ')
      .expect(400);
    expect(res.body.message).toBe('Malformed JSON body');
  });

  it('answers a malformed vendor id with 400 and no database message', async () => {
    const res = await request(app).get('/api/vendors/not-an-id').expect(400);
    expect(res.body.message).not.toMatch(/Cast to ObjectId/);
  });
});

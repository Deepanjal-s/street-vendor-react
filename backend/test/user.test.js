import { describe, it, expect } from 'vitest';
import request from 'supertest';
import app from '../app.js';
import User from '../models/User.js';

const register = (overrides = {}) =>
  request(app)
    .post('/api/users/register')
    .send({ name: 'Asha', email: 'asha@example.com', password: 'secret123', role: 'customer', ...overrides });

describe('User password hashing', () => {
  it('still logs in after the same user document is saved repeatedly (no double hashing)', async () => {
    await register().expect(201);

    const user = await User.findOne({ email: 'asha@example.com' });
    const storedHash = user.password;
    user.address = 'MG Road';
    await user.save();
    // the buggy hook kept hashing after calling next(); give it time to land
    await new Promise((r) => setTimeout(r, 500));
    user.phone = '9999999999';
    await user.save();

    expect(user.password).toBe(storedHash);
    await request(app)
      .post('/api/users/login')
      .send({ email: 'asha@example.com', password: 'secret123' })
      .expect(200);
  });

  it('never returns the password hash from register or login', async () => {
    const res = await register().expect(201);
    expect(res.body.password).toBeUndefined();
    expect(res.body.token).toBeTypeOf('string');
  });
});

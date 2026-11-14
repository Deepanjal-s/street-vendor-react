import { describe, it, expect } from 'vitest';
import express from 'express';
import request from 'supertest';
import { authLimiter } from '../middleware/rateLimit.js';
import app from '../app.js';

describe('auth rate limiting', () => {
  it('returns 429 after the limit is reached', async () => {
    const mini = express();
    mini.post('/login', authLimiter({ limit: 3 }), (req, res) => res.status(401).json({ message: 'nope' }));
    for (let i = 0; i < 3; i += 1) await request(mini).post('/login').expect(401);
    const res = await request(mini).post('/login').expect(429);
    expect(res.body.message).toMatch(/Too many attempts/);
    expect(res.headers.ratelimit).toBeDefined();
  });

  it('is mounted on login, register and both OTP endpoints', async () => {
    for (const path of ['/api/users/login', '/api/users/register', '/api/auth/otp/request', '/api/auth/otp/verify']) {
      const res = await request(app).post(path).send({});
      expect(res.headers['ratelimit-policy'], path).toBeDefined();
    }
  });
});

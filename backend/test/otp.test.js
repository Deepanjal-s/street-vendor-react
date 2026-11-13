import { describe, it, expect, afterEach } from 'vitest';
import { app, request, registerUser } from './helpers.js';

const ask = (phone) => request(app).post('/api/auth/otp/request').send({ phone });
const verify = (phone, otp) => request(app).post('/api/auth/otp/verify').send({ phone, otp });

afterEach(() => {
  delete process.env.OTP_DEV_ECHO;
});

describe('checkout OTP', () => {
  it('does not echo the code unless OTP_DEV_ECHO=true', async () => {
    const res = await ask('9000000001').expect(200);
    expect(res.body.devOtp).toBeUndefined();
  });

  it('logs in a new guest customer with the echoed dev code', async () => {
    process.env.OTP_DEV_ECHO = 'true';
    const { body } = await ask('9000000002').expect(200);
    expect(body.devOtp).toMatch(/^\d{6}$/);
    const res = await verify('9000000002', body.devOtp).expect(200);
    expect(res.body.role).toBe('customer');
  });

  it('locks the code after 5 wrong attempts', async () => {
    process.env.OTP_DEV_ECHO = 'true';
    const { body } = await ask('9000000003').expect(200);
    const wrong = body.devOtp === '000000' ? '111111' : '000000';
    for (let i = 0; i < 5; i += 1) await verify('9000000003', wrong).expect(400);
    await verify('9000000003', body.devOtp).expect(429);
  });

  it('cannot be used to sign in to a vendor or delivery account', async () => {
    process.env.OTP_DEV_ECHO = 'true';
    await registerUser('vendor', { phone: '9000000004', location: 'Gangtok' });
    const { body } = await ask('9000000004').expect(200);
    await verify('9000000004', body.devOtp).expect(403);
  });
});

import request from 'supertest';
import app from '../app.js';

let n = 0;
export async function registerUser(role = 'customer', extra = {}) {
  n += 1;
  const res = await request(app)
    .post('/api/users/register')
    .send({ name: `${role}${n}`, email: `${role}${n}@example.com`, password: 'secret123', role, ...extra })
    .expect(201);
  return { ...res.body, auth: { Authorization: `Bearer ${res.body.token}` } };
}

export async function vendorWithMenu() {
  const owner = await registerUser('vendor', { businessName: 'Momo Stall', location: 'Gangtok' });
  const vendor = (await request(app).get(`/api/vendors/user/${owner._id}`).set(owner.auth).expect(200)).body;
  const item = (
    await request(app)
      .post('/api/menus')
      .set(owner.auth)
      .send({ vendorId: vendor._id, itemName: 'Veg Momo', price: 60 })
      .expect(201)
  ).body;
  return { owner, vendor, item };
}

export { app, request };

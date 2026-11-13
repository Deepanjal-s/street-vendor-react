import { describe, it, expect } from 'vitest';
import { app, request, registerUser, vendorWithMenu } from './helpers.js';

const placeOrder = (customer, vendor, item, body = {}) =>
  request(app)
    .post('/api/orders')
    .set(customer.auth)
    .send({
      vendorId: vendor._id,
      items: [{ menuItemId: item._id, itemName: item.itemName, price: item.price, quantity: 2 }],
      totalPrice: item.price * 2,
      deliveryAddress: 'NIT Sikkim',
      ...body,
    });

describe('menu ownership', () => {
  it('rejects a vendor editing another vendor’s menu item', async () => {
    const { item } = await vendorWithMenu();
    const rival = await registerUser('vendor', { location: 'Ravangla' });
    await request(app).put(`/api/menus/${item._id}`).set(rival.auth).send({ price: 1 }).expect(403);
    await request(app).delete(`/api/menus/${item._id}`).set(rival.auth).expect(403);
  });

  it('rejects a customer creating menu items for a vendor', async () => {
    const { vendor } = await vendorWithMenu();
    const customer = await registerUser('customer');
    await request(app)
      .post('/api/menus')
      .set(customer.auth)
      .send({ vendorId: vendor._id, itemName: 'Fake', price: 1 })
      .expect(403);
  });

  it('lets the owner set price to 0 and clear the description', async () => {
    const { owner, item } = await vendorWithMenu();
    const res = await request(app)
      .put(`/api/menus/${item._id}`)
      .set(owner.auth)
      .send({ price: 0, description: '' })
      .expect(200);
    expect(res.body.price).toBe(0);
    expect(res.body.description).toBe('');
  });
});

describe('vendor profile ownership', () => {
  it('rejects updating someone else’s vendor profile', async () => {
    const { vendor } = await vendorWithMenu();
    const rival = await registerUser('vendor', { location: 'Namchi' });
    await request(app).put(`/api/vendors/${vendor._id}`).set(rival.auth).send({ isActive: false }).expect(403);
  });
});

describe('orders', () => {
  it('computes the total on the server instead of trusting the client', async () => {
    const { vendor, item } = await vendorWithMenu();
    const customer = await registerUser('customer');
    const res = await placeOrder(customer, vendor, { ...item, price: 1 }, { totalPrice: 1 }).expect(201);
    expect(res.body.totalPrice).toBe(120);
    expect(res.body.items[0].price).toBe(60);
  });

  it('rejects items that do not belong to the vendor or are unavailable', async () => {
    const a = await vendorWithMenu();
    const b = await vendorWithMenu();
    const customer = await registerUser('customer');
    await placeOrder(customer, a.vendor, b.item).expect(400);
  });

  it('hides one customer’s orders from another', async () => {
    const { vendor, item } = await vendorWithMenu();
    const alice = await registerUser('customer');
    const mallory = await registerUser('customer');
    const order = (await placeOrder(alice, vendor, item).expect(201)).body;

    await request(app).get(`/api/orders/user/${alice._id}`).set(mallory.auth).expect(403);
    await request(app).get(`/api/orders/${order._id}`).set(mallory.auth).expect(403);
    const own = await request(app).get(`/api/orders/user/${alice._id}`).set(alice.auth).expect(200);
    expect(own.body).toHaveLength(1);
  });

  it('enforces who may move an order to which status', async () => {
    const { owner, vendor, item } = await vendorWithMenu();
    const customer = await registerUser('customer');
    const rider = await registerUser('delivery');
    const order = (await placeOrder(customer, vendor, item).expect(201)).body;
    const setStatus = (who, status) =>
      request(app).put(`/api/orders/${order._id}/status`).set(who.auth).send({ status });

    await setStatus(customer, 'delivered').expect(403);
    await setStatus(rider, 'picked').expect(403); // riders can't touch orders until they're ready
    await setStatus(owner, 'bogus').expect(400);
    await setStatus(owner, 'accepted').expect(200);
    await setStatus(owner, 'ready').expect(200);
    const picked = await setStatus(rider, 'picked').expect(200);
    expect(picked.body.deliveryPartnerId).toBe(rider._id);

    const otherRider = await registerUser('delivery');
    await setStatus(otherRider, 'delivered').expect(403);
    await setStatus(rider, 'delivered').expect(200);
  });

  it('lets a customer cancel only while the order is pending', async () => {
    const { owner, vendor, item } = await vendorWithMenu();
    const customer = await registerUser('customer');
    const o1 = (await placeOrder(customer, vendor, item).expect(201)).body;
    await request(app).put(`/api/orders/${o1._id}/status`).set(customer.auth).send({ status: 'cancelled' }).expect(200);

    const o2 = (await placeOrder(customer, vendor, item).expect(201)).body;
    await request(app).put(`/api/orders/${o2._id}/status`).set(owner.auth).send({ status: 'accepted' }).expect(200);
    await request(app).put(`/api/orders/${o2._id}/status`).set(customer.auth).send({ status: 'cancelled' }).expect(409);
  });
});

describe('auth middleware', () => {
  it('returns 401 (not a crash) when the token’s user was deleted', async () => {
    const u = await registerUser('customer');
    const User = (await import('../models/User.js')).default;
    await User.deleteOne({ _id: u._id });
    await request(app).get('/api/orders').set(u.auth).expect(401);
  });
});

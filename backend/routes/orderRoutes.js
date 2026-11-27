import express from 'express';
import mongoose from 'mongoose';
import Order from '../models/Order.js';
import Menu from '../models/Menu.js';
import { protect, requireRole } from '../middleware/auth.js';
import { checkTransition } from '../utils/orderStatus.js';
import { sameId, vendorOf } from '../utils/ownership.js';

const router = express.Router();

const MAX_QTY_PER_ITEM = 50;

/**
 * Can this user see this order? Customers see their own, vendors see orders to
 * their stall, delivery partners see orders that are ready or assigned to them.
 */
async function canView(user, order) {
  if (sameId(order.userId, user._id)) return true;
  if (user.role === 'vendor') {
    const vendor = await vendorOf(user);
    return Boolean(vendor) && sameId(order.vendorId, vendor._id);
  }
  if (user.role === 'delivery') {
    return order.status === 'ready' || sameId(order.deliveryPartnerId, user._id);
  }
  return false;
}

// POST /api/orders — place an order. Prices and the total are always taken from
// the menu in the database; client-sent prices/totals are ignored.
// Optional `Idempotency-Key` header: a retried or double-clicked checkout with the same key returns the first order
// (200) instead of creating a second one.
router.post('/', protect, async (req, res, next) => {
  const idempotencyKey = req.get('Idempotency-Key');
  try {
    const { vendorId, items, deliveryAddress, customerPhone } = req.body;
    if (idempotencyKey !== undefined && !/^[\w-]{8,100}$/.test(idempotencyKey)) {
      return res.status(400).json({ message: 'Idempotency-Key must be 8-100 letters, digits, "-" or "_"' });
    }
    if (idempotencyKey) {
      const existing = await Order.findOne({ userId: req.user._id, idempotencyKey });
      if (existing) return res.status(200).json(existing);
    }

    if (!Array.isArray(items) || items.length === 0) {
      return res.status(400).json({ message: 'No order items' });
    }
    if (!mongoose.isValidObjectId(vendorId)) {
      return res.status(400).json({ message: 'A valid vendorId is required' });
    }

    const ids = items.map((i) => i?.menuItemId);
    if (!ids.every((id) => mongoose.isValidObjectId(id))) {
      return res.status(400).json({ message: 'Every item needs a valid menuItemId' });
    }
    const menu = await Menu.find({ _id: { $in: ids }, vendorId, isAvailable: true });
    const byId = new Map(menu.map((m) => [String(m._id), m]));

    const lines = [];
    for (const { menuItemId, quantity } of items) {
      const menuItem = byId.get(String(menuItemId));
      if (!menuItem) {
        return res.status(400).json({ message: 'An item is unavailable or not sold by this vendor' });
      }
      const qty = Number(quantity);
      if (!Number.isInteger(qty) || qty < 1 || qty > MAX_QTY_PER_ITEM) {
        return res.status(400).json({ message: `Quantity must be a whole number from 1 to ${MAX_QTY_PER_ITEM}` });
      }
      lines.push({ menuItemId: menuItem._id, itemName: menuItem.itemName, price: menuItem.price, quantity: qty });
    }
    const totalPrice = lines.reduce((sum, l) => sum + l.price * l.quantity, 0);

    const order = await Order.create({
      userId: req.user._id,
      vendorId,
      items: lines,
      totalPrice,
      deliveryAddress,
      customerPhone: customerPhone || req.user.phone || '',
      status: 'pending',
      ...(idempotencyKey ? { idempotencyKey } : {}),
    });
    return res.status(201).json(order);
  } catch (error) {
    if (error.code === 11000 && idempotencyKey) {
      // A parallel request with the same key won the race: answer with its order.
      try {
        const existing = await Order.findOne({ userId: req.user._id, idempotencyKey });
        if (existing) return res.status(200).json(existing);
      } catch (lookupError) {
        return next(lookupError);
      }
    }
    if (error.name === 'ValidationError') return res.status(400).json({ message: error.message });
    return next(error);
  }
});

// GET /api/orders/user/:userId — a customer's own order history
router.get('/user/:userId', protect, async (req, res, next) => {
  try {
    if (!sameId(req.params.userId, req.user._id)) {
      return res.status(403).json({ message: 'You can only view your own orders' });
    }
    const orders = await Order.find({ userId: req.user._id }).populate('vendorId').sort({ createdAt: -1 });
    return res.json(orders);
  } catch (error) {
    return next(error);
  }
});

// GET /api/orders — role-aware list
router.get('/', protect, async (req, res, next) => {
  try {
    let filter;
    if (req.user.role === 'vendor') {
      const vendor = await vendorOf(req.user);
      if (!vendor) return res.json([]);
      filter = { vendorId: vendor._id };
    } else if (req.user.role === 'delivery') {
      // Unclaimed ready orders, plus the ones this partner has picked up.
      filter = { $or: [{ status: 'ready' }, { status: 'picked', deliveryPartnerId: req.user._id }] };
    } else {
      filter = { userId: req.user._id };
    }

    const orders = await Order.find(filter)
      .populate('userId', 'name phone address')
      .populate('vendorId')
      .sort({ createdAt: -1 });
    return res.json(orders);
  } catch (error) {
    return next(error);
  }
});

// GET /api/orders/:id
router.get('/:id', protect, async (req, res, next) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) return res.status(404).json({ message: 'Order not found' });
    const order = await Order.findById(req.params.id);
    if (!order) return res.status(404).json({ message: 'Order not found' });
    if (!(await canView(req.user, order))) return res.status(403).json({ message: 'Not your order' });

    await order.populate([
      { path: 'userId', select: 'name phone address' },
      { path: 'vendorId' },
      { path: 'deliveryPartnerId', select: 'name phone' },
    ]);
    return res.json(order);
  } catch (error) {
    return next(error);
  }
});

// PUT /api/orders/:id/status — move an order through its lifecycle
router.put('/:id/status', protect, requireRole('customer', 'vendor', 'delivery'), async (req, res, next) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) return res.status(404).json({ message: 'Order not found' });
    const order = await Order.findById(req.params.id);
    if (!order) return res.status(404).json({ message: 'Order not found' });

    const { role } = req.user;
    const next_ = req.body.status;

    // Participation check: you must be the customer, the stall, or the rider.
    let participant = false;
    if (role === 'customer') participant = sameId(order.userId, req.user._id);
    if (role === 'vendor') {
      const vendor = await vendorOf(req.user);
      participant = Boolean(vendor) && sameId(order.vendorId, vendor._id);
    }
    if (role === 'delivery') {
      participant = order.deliveryPartnerId
        ? sameId(order.deliveryPartnerId, req.user._id)
        : order.status === 'ready';
    }
    if (!participant) return res.status(403).json({ message: 'You are not part of this order' });

    const problem = checkTransition(order.status, next_, role);
    if (problem) return res.status(problem.code).json({ message: problem.message });

    if (next_ === 'picked') {
      // Atomic claim so two riders can't pick up the same order.
      const claimed = await Order.findOneAndUpdate(
        { _id: order._id, status: 'ready', deliveryPartnerId: null },
        { status: 'picked', deliveryPartnerId: req.user._id },
        { new: true },
      );
      if (!claimed) return res.status(409).json({ message: 'Order was already picked up' });
      return res.json(claimed);
    }

    // Apply the change only if nobody moved the order since we read it (e.g. a customer cancelling while the
    // vendor accepts); otherwise the later write would silently undo the earlier one.
    const updated = await Order.findOneAndUpdate(
      { _id: order._id, status: order.status },
      { status: next_ },
      { new: true, runValidators: true },
    );
    if (!updated) return res.status(409).json({ message: 'The order changed meanwhile. Reload and try again.' });
    return res.json(updated);
  } catch (error) {
    return next(error);
  }
});

export default router;

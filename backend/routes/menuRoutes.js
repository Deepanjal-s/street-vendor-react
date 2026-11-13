import express from 'express';
import mongoose from 'mongoose';
import Menu from '../models/Menu.js';
import { protect, requireRole } from '../middleware/auth.js';
import { sameId, vendorOf } from '../utils/ownership.js';

const router = express.Router();
const EDITABLE = ['itemName', 'description', 'price', 'category', 'isAvailable', 'image'];

// Loads the menu item and checks the logged-in vendor owns it.
const loadOwnedItem = async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.id)) {
    res.status(404).json({ message: 'Menu item not found' });
    return null;
  }
  const [menuItem, vendor] = await Promise.all([Menu.findById(req.params.id), vendorOf(req.user)]);
  if (!menuItem) {
    res.status(404).json({ message: 'Menu item not found' });
    return null;
  }
  if (!vendor || !sameId(menuItem.vendorId, vendor._id)) {
    res.status(403).json({ message: 'You can only manage your own menu' });
    return null;
  }
  return menuItem;
};

// POST /api/menus — create a menu item (vendor, own stall only)
router.post('/', protect, requireRole('vendor'), async (req, res, next) => {
  try {
    const vendor = await vendorOf(req.user);
    if (!vendor) return res.status(404).json({ message: 'Vendor profile not found' });
    if (req.body.vendorId && !sameId(req.body.vendorId, vendor._id)) {
      return res.status(403).json({ message: 'You can only add items to your own menu' });
    }

    const { itemName, description, price, category, isAvailable, image } = req.body;
    const menuItem = await Menu.create({
      vendorId: vendor._id,
      itemName,
      description: description ?? '',
      price,
      category: category || 'Other',
      isAvailable: isAvailable ?? true,
      image: image ?? '',
    });
    return res.status(201).json(menuItem);
  } catch (error) {
    if (error.name === 'ValidationError') return res.status(400).json({ message: error.message });
    return next(error);
  }
});

// GET /api/menus/:vendorId — public menu for a vendor
router.get('/:vendorId', async (req, res, next) => {
  try {
    if (!mongoose.isValidObjectId(req.params.vendorId)) return res.json([]);
    return res.json(await Menu.find({ vendorId: req.params.vendorId }));
  } catch (error) {
    return next(error);
  }
});

// PUT /api/menus/:id — update an item (owner only). Fields that are present are
// applied as-is, so price 0 and an empty description are valid updates.
router.put('/:id', protect, requireRole('vendor'), async (req, res, next) => {
  try {
    const menuItem = await loadOwnedItem(req, res);
    if (!menuItem) return undefined;
    for (const field of EDITABLE) {
      if (req.body[field] !== undefined) menuItem[field] = req.body[field];
    }
    return res.json(await menuItem.save());
  } catch (error) {
    if (error.name === 'ValidationError') return res.status(400).json({ message: error.message });
    return next(error);
  }
});

// DELETE /api/menus/:id — delete an item (owner only)
router.delete('/:id', protect, requireRole('vendor'), async (req, res, next) => {
  try {
    const menuItem = await loadOwnedItem(req, res);
    if (!menuItem) return undefined;
    await menuItem.deleteOne();
    return res.json({ message: 'Menu item removed' });
  } catch (error) {
    return next(error);
  }
});

export default router;

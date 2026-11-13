import Vendor from '../models/Vendor.js';

export const sameId = (a, b) => a != null && b != null && String(a._id ?? a) === String(b._id ?? b);

/** The vendor profile belonging to the logged-in user, or null. */
export const vendorOf = (user) => (user.role === 'vendor' ? Vendor.findOne({ userId: user._id }) : null);

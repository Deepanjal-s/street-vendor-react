import { describe, it, expect } from 'vitest';
import { checkTransition } from '../utils/orderStatus.js';

describe('checkTransition', () => {
  it.each([
    ['pending', 'accepted', 'vendor', null],
    ['ready', 'picked', 'delivery', null],
    ['picked', 'delivered', 'delivery', null],
    ['pending', 'cancelled', 'customer', null],
    ['pending', 'nope', 'vendor', 400],
    ['pending', 'delivered', 'customer', 403],
    ['accepted', 'cancelled', 'customer', 409],
    ['delivered', 'pending', 'vendor', 403],
    ['pending', 'picked', 'delivery', 409],
    ['cancelled', 'accepted', 'vendor', 409],
  ])('%s -> %s by %s', (from, to, role, code) => {
    expect(checkTransition(from, to, role)?.code ?? null).toBe(code);
  });
});

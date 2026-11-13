// Who may move an order from one status to another.
// Keys: current status -> { nextStatus: [roles allowed] }
export const TRANSITIONS = {
  pending: { accepted: ['vendor'], cancelled: ['vendor', 'customer'] },
  accepted: { preparing: ['vendor'], ready: ['vendor'], cancelled: ['vendor'] },
  preparing: { ready: ['vendor'], cancelled: ['vendor'] },
  ready: { picked: ['delivery'] },
  picked: { delivered: ['delivery'] },
  delivered: {},
  cancelled: {},
};

export const STATUSES = Object.keys(TRANSITIONS);

/** Returns null if allowed, otherwise { code, message }. */
export function checkTransition(from, to, role) {
  if (!STATUSES.includes(to)) return { code: 400, message: `Unknown status "${to}"` };
  // 403 if this role may never set the target status; 409 if it may, just not from here.
  const everAllowed = Object.values(TRANSITIONS).some((t) => t[to]?.includes(role));
  if (!everAllowed) return { code: 403, message: `A ${role} cannot set status ${to}` };
  if (!TRANSITIONS[from]?.[to]?.includes(role)) {
    return { code: 409, message: `Cannot move an order from ${from} to ${to}` };
  }
  return null;
}

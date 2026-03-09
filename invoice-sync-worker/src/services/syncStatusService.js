const statusByPeriod = new Map();

export function setPeriodStatus(period, payload) {
  statusByPeriod.set(period, {
    period,
    ...payload,
    updatedAt: new Date().toISOString(),
  });
}

export function getPeriodStatus(period) {
  return statusByPeriod.get(period) || {
    period,
    state: 'idle',
    updatedAt: new Date().toISOString(),
  };
}

export function okJson(res, status, payload) {
  res.status(status).json(payload);
}

export function failJson(res, error, fallbackStatus = 500) {
  const status = error?.statusCode || fallbackStatus;
  res.status(status).json({
    error: error?.message || 'Internal server error',
  });
}

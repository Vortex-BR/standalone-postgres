import type { Response } from 'express';

export function sendSuccess<T>(res: Response, data: T, status = 200): Response {
  return res.status(status).json({ success: true, data });
}

export function sendError(
  res: Response,
  status: number,
  message: string,
  code: string,
  details: Record<string, unknown> = {},
): Response {
  return res.status(status).json({
    success: false,
    message,
    code,
    details,
  });
}

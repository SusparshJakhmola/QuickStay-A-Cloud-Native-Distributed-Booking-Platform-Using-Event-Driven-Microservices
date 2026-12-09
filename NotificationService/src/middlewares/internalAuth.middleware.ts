import { NextFunction, Request, Response } from "express";
import crypto from "crypto";
import { serverConfig } from "../config";

/**
 * Only trusted internal services (that know the shared key) may use the
 * notification API; otherwise it would be an open email relay.
 * Fails closed when INTERNAL_API_KEY is not configured.
 */
export const internalAuthMiddleware = (req: Request, res: Response, next: NextFunction): void => {
  const expected = serverConfig.INTERNAL_API_KEY;
  if (!expected) {
    res.status(503).json({ success: false, message: "Internal API key not configured" });
    return;
  }

  const provided = String(req.header("x-internal-api-key") || "");
  const a = Buffer.from(provided);
  const b = Buffer.from(expected);

  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
    res.status(401).json({ success: false, message: "Unauthorized" });
    return;
  }

  next();
};


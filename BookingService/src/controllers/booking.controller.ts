import { Request, Response } from "express";
import {
  confirmBookingService,
  createBookingService,
  getBookingsById,
} from "../services/booking.service";
import { UnauthorizedError } from "../utils/errors/app.error";

// The API gateway authenticates the JWT and forwards the identity in these headers.
const getAuthUserId = (req: Request): number | undefined => {
  const raw = req.header("x-user-id");
  const id = raw ? Number(raw) : NaN;
  return Number.isInteger(id) && id > 0 ? id : undefined;
};

const requireAuthUserId = (req: Request): number => {
  const id = getAuthUserId(req);
  if (id === undefined) {
    throw new UnauthorizedError("Authentication required");
  }
  return id;
};

export const createBookingHanlder = async (req: Request, res: Response, next: Function) => {
  try {
    const userId = requireAuthUserId(req);
    const booking = await createBookingService({
      ...req.body,
      userId, // never trust a userId from the body
      userEmail: req.header("x-user-email") || req.body.userEmail,
    });
    res.status(201).json({
      bookingId: booking.bookingId,
      idempotencyKey: booking.idempotencyKey,
      bookingAmount: booking.bookingAmount,
    });
  } catch (err) {
    next(err);
  }
};

export const confirmBookingHandler = async (req: Request, res: Response, next: Function) => {
  try {
    const userId = requireAuthUserId(req);
    const booking = await confirmBookingService(req.params.idempotencyKey, userId);
    res.status(200).json({
      bookingId: booking.id,
      status: booking.status,
    });
  } catch (err) {
    next(err);
  }
};

export const getBookingsByHandler = async (req: Request, res: Response, next: Function) => {
  try {
    const booking = await getBookingsById(Number(req.params.id), getAuthUserId(req));
    res.status(200).json({
      status: "success",
      message: "Booking retrieved successfully",
      data: booking,
    });
  } catch (err) {
    next(err);
  }
};

import { CreateBookingDto } from "../dto/booking.dto";
import {
  cancelBooking,
  confirmBooking,
  createBooking,
  createIdempotencyKey,
  finalizedIdempotencyKey,
  getBookingById,
  getIdempotencyKeyWithLock,
} from "../repositories/booking.repository";
import {
  BadRequestError,
  ConflictError,
  ForbiddenError,
  InternalServerError,
  NotFoundError,
} from "../utils/errors/app.error";
import { generateIdempotencyKey } from "../utils/generateIdempotencyKey";
import prismaClient from "../prisma/client";
import { serverConfig } from "../config";
import logger from "../config/logger.config";
import { addEmailToQueue } from "../producers/email.producer";
import { redlock } from "../config/redis.config";
import {
  getAvailableRooms,
  releaseRooms,
  updateBookingIdToRooms,
} from "../api/hotel.api";

type AvailableRoom = {
  id: number;
  roomCategoryId: number;
  dateOfAvailability: string;
  price: number;
};

const DAY_MS = 24 * 60 * 60 * 1000;
// A PENDING booking must be confirmed within this window
const BOOKING_HOLD_MS =
  Number(process.env.BOOKING_HOLD_MINUTES || 15) * 60 * 1000;

const isAppError = (error: unknown) =>
  typeof (error as any)?.statusCode === "number";

export async function createBookingService(createBookingDto: CreateBookingDto) {
  const checkInDate = new Date(createBookingDto.checkInDate);
  const checkOutDate = new Date(createBookingDto.checkOutDate);

  if (isNaN(checkInDate.getTime()) || isNaN(checkOutDate.getTime())) {
    throw new BadRequestError("Invalid check-in or check-out date");
  }
  if (checkOutDate <= checkInDate) {
    throw new BadRequestError("Check-out date must be after check-in date");
  }

  const totalNights = Math.ceil(
    (checkOutDate.getTime() - checkInDate.getTime()) / DAY_MS
  );

  // Lock per hotel + room category so availability check and reservation are atomic
  const bookingResource = `lock:hotel:${createBookingDto.hotelId}:category:${createBookingDto.roomCategoryId}`;

  let lock;
  try {
    lock = await redlock.acquire([bookingResource], serverConfig.LOCK_TTL);
  } catch (error) {
    logger.error("Failed to acquire booking lock", { error });
    throw new ConflictError(
      "Room category is being booked by someone else, please retry"
    );
  }

  let bookingId: number | undefined;
  try {
    // Availability is checked INSIDE the lock to prevent double booking
    const availability = await getAvailableRooms(
      createBookingDto.roomCategoryId,
      createBookingDto.checkInDate,
      createBookingDto.checkOutDate
    );
    const rooms: AvailableRoom[] = availability?.data ?? [];

    // Need exactly one free room for every night of the stay
    const roomByDate = new Map<string, AvailableRoom>();
    for (const room of rooms) {
      const key = new Date(room.dateOfAvailability).toISOString().slice(0, 10);
      if (!roomByDate.has(key)) roomByDate.set(key, room);
    }

    const selectedRooms: AvailableRoom[] = [];
    for (let i = 0; i < totalNights; i++) {
      const key = new Date(checkInDate.getTime() + i * DAY_MS)
        .toISOString()
        .slice(0, 10);
      const room = roomByDate.get(key);
      if (!room) {
        throw new BadRequestError("No available rooms for the selected dates");
      }
      selectedRooms.push(room);
    }

    // Price is computed server-side, never trusted from the client
    const bookingAmount = selectedRooms.reduce(
      (sum, room) => sum + Number(room.price),
      0
    );

    const booking = await createBooking({
      userId: createBookingDto.userId,
      userEmail: createBookingDto.userEmail,
      hotelId: createBookingDto.hotelId,
      totalGuests: createBookingDto.totalGuests,
      bookingAmount,
      checkInDate,
      checkOutDate,
      roomCategoryId: createBookingDto.roomCategoryId,
    });
    bookingId = booking.id;

    const idempotencyKey = generateIdempotencyKey();
    await createIdempotencyKey(idempotencyKey, booking.id);

    const reserved = await updateBookingIdToRooms(
      booking.id.toString(),
      selectedRooms.map((room) => room.id)
    );
    if (Number(reserved?.data) !== selectedRooms.length) {
      throw new ConflictError("Rooms were just booked by someone else");
    }

    return {
      bookingId: booking.id,
      idempotencyKey,
      bookingAmount,
    };
  } catch (error) {
    // Compensate: cancel the booking and free any rooms already reserved
    if (bookingId !== undefined) {
      await Promise.allSettled([
        cancelBooking(bookingId),
        releaseRooms(bookingId.toString()),
      ]);
    }
    if (isAppError(error)) throw error;
    logger.error("Booking creation failed", { error });
    throw new InternalServerError("Failed to create booking");
  } finally {
    await lock.release().catch((err) =>
      logger.warn("Failed to release booking lock", { err })
    );
  }
}

export async function confirmBookingService(
  idempotencyKey: string,
  userId: number
) {
  let expired = false;

  const confirmed = await prismaClient.$transaction(async (tx) => {
    const idempotencyKeyData = await getIdempotencyKeyWithLock(
      tx,
      idempotencyKey
    );

    if (!idempotencyKeyData || !idempotencyKeyData.bookingId) {
      throw new NotFoundError("Idempotency key not found");
    }

    if (idempotencyKeyData.finalized) {
      throw new BadRequestError("Idempotency key already finalized");
    }

    const existing = await tx.booking.findUnique({
      where: { id: idempotencyKeyData.bookingId },
    });
    if (!existing) {
      throw new NotFoundError("Booking not found");
    }
    if (existing.userId !== userId) {
      throw new ForbiddenError("You cannot confirm this booking");
    }
    if (existing.status !== "PENDING") {
      throw new BadRequestError(`Booking is already ${existing.status}`);
    }

    if (Date.now() - existing.createdAt.getTime() > BOOKING_HOLD_MS) {
      expired = true;
      await tx.booking.update({
        where: { id: existing.id },
        data: { status: "CANCELLED" },
      });
      await finalizedIdempotencyKey(tx, idempotencyKey);
      return existing;
    }

    const booking = await confirmBooking(tx, existing.id);
    await finalizedIdempotencyKey(tx, idempotencyKey);

    return booking;
  });

  if (expired) {
    await releaseRooms(confirmed.id.toString()).catch((err) =>
      logger.error("Failed to release rooms of expired booking", { err })
    );
    throw new BadRequestError("Booking hold expired, please book again");
  }

  // Send a confirmation email through the Redis queue (processed by NotificationService)
  if (confirmed.userEmail) {
    addEmailToQueue({
      to: confirmed.userEmail,
      subject: "Your booking is confirmed",
      templateId: "booking_confirmation",
      params: {
        bookingId: confirmed.id,
        hotelId: confirmed.hotelId,
        checkInDate: confirmed.checkInDate.toISOString().slice(0, 10),
        checkOutDate: confirmed.checkOutDate.toISOString().slice(0, 10),
        totalGuests: confirmed.totalGuests,
        bookingAmount: confirmed.bookingAmount,
      },
    });
  }

  return confirmed;
}

/**
 * @param requesterId authenticated user (set by the gateway). When present the
 * booking must belong to them. Internal service-to-service calls omit it.
 */
export async function getBookingsById(bookingId: number, requesterId?: number) {
  const booking = await getBookingById(bookingId);

  if (!booking) {
    throw new NotFoundError("Booking not found");
  }

  if (requesterId !== undefined && booking.userId !== requesterId) {
    throw new ForbiddenError("You cannot view this booking");
  }

  return booking;
}

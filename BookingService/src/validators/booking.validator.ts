import { z } from 'zod';

export const createBookingSchema = z.object({
    userId: z.number().optional(), // ignored: taken from the authenticated gateway header
    userEmail: z.string().email({message: "User email must be a valid email"}).optional(),
    hotelId: z.number({message: "Hotel ID must be a present"}),
    totalGuests: z.number({message: "Total guests must be a present"}).min(1, {message: "Total guests must be at least 1"}),
    bookingAmount: z.number().min(0).optional(), // ignored: computed server-side
    checkInDate: z.string({message: "Check-in date must be a present"}),
    checkOutDate: z.string({message: "Check-out date must be a present"}),
    roomCategoryId: z.number({message: "Room category ID must be a present"})
});



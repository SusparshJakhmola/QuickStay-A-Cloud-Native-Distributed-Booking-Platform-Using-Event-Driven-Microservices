export type CreateBookingDto = {
    userId: number;
    userEmail?: string;
    hotelId: number;
    totalGuests: number;
    bookingAmount?: number; // ignored: price is computed server-side
    checkInDate: string;
    checkOutDate: string;
    roomCategoryId: number;
}

export type CreateBookingDto = {
    userId: number;
    userEmail?: string;
    hotelId: number;
    totalGuests: number;
    bookingAmount: number;
    checkInDate: string;
    checkOutDate: string;
    roomCategoryId: number;
}
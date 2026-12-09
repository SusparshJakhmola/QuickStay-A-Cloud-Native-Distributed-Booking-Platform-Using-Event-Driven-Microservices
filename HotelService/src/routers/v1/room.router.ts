import express from "express";
import { getAvailableRoomsHandler, releaseRoomsHandler, updateBookingIdToRoomsHandler } from "../../controllers/room.controller";
import { validateQueryParams, validateRequestBody } from "../../validators";
import {
  getAvailableRoomsSchema,
  updateBookingIdToRoomsSchema,
  releaseRoomsSchema,
} from "../../validators/room.validator";

const roomRouter = express.Router();

roomRouter.get(
  "/available",
  validateQueryParams(getAvailableRoomsSchema),
  getAvailableRoomsHandler
);
roomRouter.post(
  "/update-booking-id", 
  validateRequestBody(updateBookingIdToRoomsSchema),
  updateBookingIdToRoomsHandler
);

roomRouter.post(
  "/release",
  validateRequestBody(releaseRoomsSchema),
  releaseRoomsHandler
);

roomRouter.get('/health-check', (req, res) => {
  res.status(200).json({ message: "Room service is running" });
});

export default roomRouter;


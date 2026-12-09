import express from 'express';
import  {sendNotificationHandler}  from '../../controllers/notification.controller';

import { internalAuthMiddleware } from '../../middlewares/internalAuth.middleware';

const notificationRouter = express.Router();

notificationRouter.post('/send', internalAuthMiddleware, sendNotificationHandler);

export default notificationRouter;

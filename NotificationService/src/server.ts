import express from 'express';
import { Express } from 'express';
import { serverConfig } from './config';
import v1Router from './routers/v1/index.router';
import v2Router from './routers/v2/index.router';
import { appErrorHandler, genericErrorHandler } from './middlewares/error.middleware';
import { attachCorrelationIdMiddleware } from './middlewares/correlation.middleware';
import logger from './config/logger.config';
import { setupMailerWorker } from './processors/email.processor';
import { addEmailToQueue } from './producers/email.producer';
import { createBullBoard } from '@bull-board/api';
import { BullMQAdapter } from '@bull-board/api/bullMQAdapter';
import { ExpressAdapter } from '@bull-board/express';
import { mailerQueue } from './queues/mailer.queue';

const app: Express = express();

// Middleware to parse JSON request bodies
app.use(express.json());

const serverAdapter = new ExpressAdapter();
serverAdapter.setBasePath('/admin/queues');

createBullBoard({
    queues: [new BullMQAdapter(mailerQueue)],
    serverAdapter,
});

// Regestering all the routers and their corresponding routes with out app server object.
app.use('/admin/queues', serverAdapter.getRouter());
app.use(attachCorrelationIdMiddleware);
app.use('/api/v1', v1Router);
app.use('/api/v2', v2Router);

app.use(appErrorHandler);
// Middleware to handle errors
app.use(genericErrorHandler);

app.listen(serverConfig.PORT, async () => {
    logger.info(`Server is running on http://localhost:${serverConfig.PORT}`);
    setupMailerWorker();
    logger.info('Mailer worker setup completed');

    addEmailToQueue({
        to: serverConfig.MAIL_USER || 'aidenralph9@gmail.com',
        subject: 'Test Email',
        templateId: 'Welcome',
        params: {
            name: "Test User",
            appName: "Booking App"
        }
    })
})
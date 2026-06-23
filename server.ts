import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import morgan from 'morgan';
import rateLimit from 'express-rate-limit';
import { config } from './config/env';
import { notFoundHandler, errorHandler } from './middleware/error.middleware';

import authRoutes from './modules/auth/auth.routes';
import financeRoutes from './modules/finance/finance.routes';
import hrRoutes from './modules/hr/hr.routes';
import supplyChainRoutes from './modules/supply-chain/supply-chain.routes';
import projectRoutes from './modules/projects/project.routes';
import notificationRoutes from './modules/notifications/notification.routes';
import forecastRoutes from './modules/forecasting/forecast.routes';
import auditRoutes from './modules/audit/audit.routes';
import dashboardRoutes from './modules/dashboard.routes';

const app = express();

// ---- Security & infra middleware ----
app.use(helmet());
app.use(
  cors({
    origin: config.corsOrigin,
    credentials: true,
  })
);
app.use(express.json({ limit: '2mb' }));
app.use(morgan(config.nodeEnv === 'development' ? 'dev' : 'combined'));
app.use(
  rateLimit({
    windowMs: config.rateLimit.windowMs,
    max: config.rateLimit.max,
    standardHeaders: true,
    legacyHeaders: false,
  })
);

// ---- Health checks (F-01 / NFR observability) ----
app.get('/health/live', (_req, res) => res.json({ status: 'ok' }));
app.get('/health/ready', (_req, res) => res.json({ status: 'ready' }));

// ---- API routes ----
app.use('/api/auth', authRoutes);
app.use('/api/finance', financeRoutes);
app.use('/api/hr', hrRoutes);
app.use('/api/supply-chain', supplyChainRoutes);
app.use('/api/projects', projectRoutes);
app.use('/api/notifications', notificationRoutes);
app.use('/api/forecasting', forecastRoutes);
app.use('/api/audit', auditRoutes);
app.use('/api/dashboard', dashboardRoutes);

app.use(notFoundHandler);
app.use(errorHandler);

app.listen(config.port, () => {
  console.log(`AMDOX ERP backend listening on port ${config.port} [${config.nodeEnv}]`);
});

export default app;

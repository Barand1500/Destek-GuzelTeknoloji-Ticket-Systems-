import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import { idSchema } from '../validators/index.js';
import * as service from '../services/feedback.service.js';

export const publicFeedbackRouter = Router();
const limiter = rateLimit({ windowMs: 60_000, limit: 40, standardHeaders: 'draft-8', legacyHeaders: false,
  message: { success: false, error: { code: 'RATE_LIMITED', message: 'Çok fazla istek. Lütfen biraz bekleyin.' } } });
publicFeedbackRouter.use(limiter, (_req, res, next) => { res.set({ 'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer', 'X-Robots-Tag': 'noindex, nofollow' }); next(); });
publicFeedbackRouter.get('/:token', async (req, res) => res.json({ success: true, data: await service.publicFeedback(String(req.params.token)) }));
publicFeedbackRouter.post('/:token', async (req, res) => res.json({ success: true, data: await service.submitPublicFeedback(String(req.params.token), req.body) }));

export const feedbackRouter = Router();
feedbackRouter.use((_req, res, next) => { res.set('Cache-Control', 'no-store'); next(); });
feedbackRouter.get('/conversations/:id', async (req, res) => res.json({ success: true, data: await service.customerFeedback(req.actor, idSchema.parse(req.params.id)) }));
feedbackRouter.post('/conversations/:id', async (req, res) => res.json({ success: true, data: await service.submitCustomerFeedback(req.actor, idSchema.parse(req.params.id), req.body) }));
feedbackRouter.get('/reports', async (req, res) => res.json({ success: true, ...await service.feedbackReports(req.actor, service.feedbackReportQuery.parse(req.query)) }));
feedbackRouter.patch('/reports/:id/exclude', async (req, res) => { await service.excludeFeedback(req.actor, idSchema.parse(req.params.id), req.body); res.json({ success: true, data: null }); });

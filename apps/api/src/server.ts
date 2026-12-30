import express from 'express';
import cors from 'cors';
import { z } from 'zod';
import { RouteBlockedError, RouteStopNotFoundError } from '@scn/shared-routing';
import { RouteRequestSchema } from '@scn/shared-types';
import { createCampusRepository } from './repositories/index.js';
import { RoutingService } from './services/routingService.js';

const PORT = Number(process.env.PORT ?? 3001);
const HOST = process.env.HOST ?? '0.0.0.0';
const CORS_ORIGIN = process.env.CORS_ORIGIN ?? 'http://localhost:5173';

const repo = createCampusRepository();
const routingService = new RoutingService(repo);

const app = express();
app.use(cors({ origin: [CORS_ORIGIN, 'http://127.0.0.1:5173', 'http://localhost:5174'] }));
app.use(express.json());

app.get('/api/v1/health', async (_req, res) => {
  res.json({
    ok: true,
    service: 'scn-api',
    store: repo.backendName,
    graphVersion: await repo.getGraphVersion(),
  });
});

app.get('/api/v1/campus/bundle', async (_req, res) => {
  const bundle = await repo.getBundle();
  res.json(bundle);
});

const SearchQuerySchema = z.object({
  q: z.string().default(''),
  type: z.enum(['room', 'building', 'person', 'event']).optional(),
  category: z.string().optional(),
  accessible: z
    .string()
    .optional()
    .transform((v) => v === 'true'),
  limit: z
    .string()
    .optional()
    .transform((v) => (v ? Number(v) : 15)),
});

app.get('/api/v1/search', async (req, res) => {
  const parsed = SearchQuerySchema.safeParse(req.query);
  if (!parsed.success) {
    res.status(400).json({
      error: { code: 'INVALID_QUERY', message: 'Invalid search query parameters.', details: parsed.error.flatten() },
    });
    return;
  }

  const results = await repo.search(parsed.data.q, {
    type: parsed.data.type,
    category: parsed.data.category,
    accessible: parsed.data.accessible,
    limit: Number.isFinite(parsed.data.limit) ? parsed.data.limit : 15,
  });

  res.json({ query: parsed.data.q, results });
});

app.post('/api/v1/route', async (req, res) => {
  const parsed = RouteRequestSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({
      error: { code: 'INVALID_ROUTE_REQUEST', message: 'Invalid route request payload.', details: parsed.error.flatten() },
    });
    return;
  }

  try {
    const route = await routingService.computeRoute(parsed.data.start, parsed.data.end, parsed.data.profile);
    res.json(route);
  } catch (err) {
    if (err instanceof RouteBlockedError) {
      res.status(422).json({
        error: {
          code: err.code,
          message: err.message,
          details: {
            profile: err.profile,
            blockingClosures: err.blockingClosures,
            availableAlternatives: err.availableAlternatives,
          },
        },
      });
      return;
    }
    if (err instanceof RouteStopNotFoundError) {
      res.status(404).json({
        error: { code: err.code, message: err.message },
      });
      return;
    }
    console.error('[scn-api] Route error:', err);
    res.status(500).json({
      error: { code: 'INTERNAL_ERROR', message: 'Failed to compute route.' },
    });
  }
});

app.get('/api/v1/alerts/closures', async (_req, res) => {
  res.json({
    closures: await repo.getClosures(),
    graphVersion: await repo.getGraphVersion(),
  });
});

app.post('/api/v1/closures/:id/toggle', async (req, res) => {
  const bodySchema = z.object({ isActive: z.boolean().optional() }).optional();
  const parsed = bodySchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({
      error: { code: 'INVALID_BODY', message: 'Expected optional boolean isActive.' },
    });
    return;
  }

  const updated = await repo.toggleClosure(req.params.id, parsed.data?.isActive);
  if (!updated) {
    res.status(404).json({
      error: { code: 'CLOSURE_NOT_FOUND', message: `Closure not found: ${req.params.id}` },
    });
    return;
  }
  res.json(updated);
});

app.get('/api/v1/events', async (_req, res) => {
  res.json({ events: await repo.getEvents() });
});

app.get('/api/v1/stream', async (req, res) => {
  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache');
  res.setHeader('Connection', 'keep-alive');
  res.flushHeaders?.();

  const graphVersion = await repo.getGraphVersion();
  res.write(`event: connected\ndata: ${JSON.stringify({ graphVersion })}\n\n`);

  const unsubscribe = repo.subscribeToClosures((evt) => {
    res.write(`event: closure.updated\ndata: ${JSON.stringify(evt)}\n\n`);
  });

  const keepAlive = setInterval(() => {
    res.write(`: ping\n\n`);
  }, 20000);

  req.on('close', () => {
    clearInterval(keepAlive);
    unsubscribe();
  });
});

app.listen(PORT, HOST, () => {
  console.log(`[scn-api] Smart Campus Navigation API running on http://localhost:${PORT} (store=${repo.backendName})`);
});

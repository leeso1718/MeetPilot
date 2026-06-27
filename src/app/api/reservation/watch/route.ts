import { z } from 'zod';
import { detectPlatform } from '@/lib/playwright/check-reservation';
import { runWatch } from '@/lib/playwright/watch-reservation';
import {
  createJob,
  getJob,
  patchJob,
  stopJob,
  isStopped,
} from '@/lib/playwright/job-store';

const startSchema = z.object({
  bookingUrl: z.string().url(),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  partySize: z.number().int().min(1).max(20),
  autoBook: z.boolean().default(false),
  desiredTimes: z.array(z.string()).optional(),
  // 최종 확정 요청. RESERVATION_AUTO_CONFIRM=true 와 함께여야 실제 확정.
  confirm: z.boolean().default(false),
});

export async function POST(req: Request): Promise<Response> {
  let json: unknown;
  try {
    json = await req.json();
  } catch {
    return Response.json({ error: 'invalid json' }, { status: 400 });
  }
  const parsed = startSchema.safeParse(json);
  if (!parsed.success) {
    return Response.json(
      { error: 'invalid body', issues: parsed.error.issues },
      { status: 400 },
    );
  }

  const { bookingUrl, date, partySize, autoBook, desiredTimes, confirm } =
    parsed.data;
  const platform = detectPlatform(bookingUrl);
  if (platform === 'unsupported') {
    return Response.json({ error: 'unsupported platform' }, { status: 400 });
  }
  const job = createJob({ bookingUrl, platform });

  // 백그라운드 루프 (응답은 즉시). 로컬 단일 프로세스 전제.
  void runWatch(
    { bookingUrl, date, partySize, autoBook, desiredTimes, confirm },
    (patch) => patchJob(job.jobId, patch),
    () => isStopped(job.jobId),
  ).catch(() => patchJob(job.jobId, { state: 'error', message: '감시 중 오류' }));

  return Response.json({ jobId: job.jobId });
}

export async function GET(req: Request): Promise<Response> {
  const jobId = new URL(req.url).searchParams.get('jobId');
  if (!jobId) return Response.json({ error: 'jobId required' }, { status: 400 });
  const job = getJob(jobId);
  if (!job) return Response.json({ error: 'not found' }, { status: 404 });
  return Response.json(job);
}

export async function DELETE(req: Request): Promise<Response> {
  const jobId = new URL(req.url).searchParams.get('jobId');
  if (!jobId) return Response.json({ error: 'jobId required' }, { status: 400 });
  stopJob(jobId);
  return Response.json({ stopped: true });
}

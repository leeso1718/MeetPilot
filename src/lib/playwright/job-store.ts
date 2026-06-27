import { randomUUID } from 'node:crypto';
import type { WatchJob, ReservationPlatform } from '@/types/reservation';

const jobs = new Map<string, WatchJob>();
const stopFlags = new Set<string>();

export function createJob(init: {
  bookingUrl: string;
  platform: ReservationPlatform;
}): WatchJob {
  const now = new Date().toISOString();
  const job: WatchJob = {
    jobId: randomUUID(),
    state: 'watching',
    platform: init.platform,
    bookingUrl: init.bookingUrl,
    startedAt: now,
    updatedAt: now,
    pollCount: 0,
  };
  jobs.set(job.jobId, job);
  return job;
}

export function getJob(jobId: string): WatchJob | undefined {
  return jobs.get(jobId);
}

export function patchJob(jobId: string, patch: Partial<WatchJob>): void {
  const cur = jobs.get(jobId);
  if (!cur) return;
  jobs.set(jobId, { ...cur, ...patch, updatedAt: new Date().toISOString() });
}

export function stopJob(jobId: string): void {
  stopFlags.add(jobId);
}

export function isStopped(jobId: string): boolean {
  return stopFlags.has(jobId);
}

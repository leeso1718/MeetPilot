import { describe, it, expect } from 'vitest';
import { createJob, getJob, patchJob, stopJob, isStopped } from './job-store';

describe('job-store', () => {
  it('creates and reads a job', () => {
    const job = createJob({
      bookingUrl: 'https://catchtable.co.kr/r/1',
      platform: 'catchtable',
    });
    expect(getJob(job.jobId)?.state).toBe('watching');
  });
  it('patches state', () => {
    const job = createJob({
      bookingUrl: 'https://catchtable.co.kr/r/1',
      platform: 'catchtable',
    });
    patchJob(job.jobId, { state: 'found', slots: ['18:00'] });
    expect(getJob(job.jobId)?.state).toBe('found');
    expect(getJob(job.jobId)?.slots).toEqual(['18:00']);
  });
  it('marks stop', () => {
    const job = createJob({
      bookingUrl: 'https://catchtable.co.kr/r/1',
      platform: 'catchtable',
    });
    stopJob(job.jobId);
    expect(isStopped(job.jobId)).toBe(true);
  });
});

// @vitest-environment node
import { afterEach, describe, expect, it, vi } from 'vitest';
import { initializeDatabase, pool } from './db';

afterEach(() => {
  vi.restoreAllMocks();
});

describe('initializeDatabase', () => {
  it('creates the schema and releases the pooled client', async () => {
    const query = vi.fn().mockResolvedValue(undefined);
    const release = vi.fn();
    const connect = vi.spyOn(pool, 'connect').mockResolvedValue({ query, release } as any);

    await initializeDatabase();

    expect(connect).toHaveBeenCalledTimes(1);
    expect(query).toHaveBeenCalledTimes(1);
    expect(String(query.mock.calls[0][0])).toContain('CREATE TABLE IF NOT EXISTS projects');
    expect(String(query.mock.calls[0][0])).toContain('CREATE TABLE IF NOT EXISTS render_jobs');
    expect(String(query.mock.calls[0][0])).toContain('ALTER TABLE projects ADD COLUMN IF NOT EXISTS user_id');
    expect(release).toHaveBeenCalledTimes(1);
  });

  it('releases the pooled client when schema creation fails', async () => {
    const query = vi.fn().mockRejectedValue(new Error('schema failed'));
    const release = vi.fn();
    vi.spyOn(pool, 'connect').mockResolvedValue({ query, release } as any);

    await expect(initializeDatabase()).rejects.toThrow('schema failed');
    expect(release).toHaveBeenCalledTimes(1);
  });
});

import dotenv from 'dotenv';
import { createApp } from './app';

dotenv.config({ path: process.cwd() + '/.env.local' });
dotenv.config({ path: process.cwd() + '/.env' });

const { app, ensureDirs, initializeDatabase, port } = createApp();

async function start() {
  try {
    await ensureDirs();
    const databaseUrl = process.env.DATABASE_URL || 'postgresql://postgres:postgres@localhost:5432/video-editor';

    try {
      await initializeDatabase();
    } catch (dbError) {
      console.warn('⚠ Database connection failed. Make sure PostgreSQL is running on', databaseUrl);
      console.warn('  Error:', dbError instanceof Error ? dbError.message : String(dbError));
    }

    app.listen(port, () => {
      console.log(`\n✓ Backend running on http://localhost:${port}`);
      console.log('  Upload: POST /api/upload');
      console.log('  Render: POST /api/render');
      console.log('  Status: GET /api/render/:jobId');
      console.log('  Projects: GET|POST|PUT|DELETE /api/projects/:projectId\n');
    });
  } catch (error) {
    console.error('Failed to start server:', error);
    process.exit(1);
  }
}

start();

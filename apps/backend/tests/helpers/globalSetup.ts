import { execSync } from 'node:child_process';

const URL = process.env['TEST_DATABASE_URL'] ?? 'postgresql://ev:ev@localhost:5433/ev_test';

// Applies the real migrations to the test database once before all tests, so the tests run
// against exactly the schema and constraints that production gets.
export default function setup(): void {
  try {
    execSync('npx prisma migrate deploy', {
      stdio: 'pipe',
      env: { ...process.env, DIRECT_URL: URL },
    });
  } catch (error) {
    const output = error instanceof Error && 'stderr' in error ? String(error.stderr) : String(error);
    console.warn(
      `\nCould not migrate the test database (${URL.replace(/:[^:@/]*@/, ':***@')}).\n` +
        'Database tests will fail. Start it with "docker compose up -d --wait".\n' +
        output.split('\n').slice(0, 5).join('\n'),
    );
  }
}

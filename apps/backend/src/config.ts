import { z } from 'zod';

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().min(1).max(65535).default(3001),
  CORS_ORIGIN: z.url(),
  CARBON_API_BASE_URL: z.url().default('https://api.carbonintensity.org.uk'),
  // Pooled Neon connection used by the application (migrations use DIRECT_URL).
  DATABASE_URL: z.url({ protocol: /^postgres(ql)?$/ }),
  // Number of reverse proxies in front of the app (Render has one); needed for the real client IP.
  TRUST_PROXY: z.coerce.number().int().min(0).default(0),
  RATE_LIMIT_PER_MINUTE: z.coerce.number().int().min(1).default(120),
  // Stricter limit for creating reservations, counted per client on top of the general one.
  RESERVATION_RATE_LIMIT_PER_MINUTE: z.coerce.number().int().min(1).default(10),
});

export type Config = z.infer<typeof envSchema>;

export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const result = envSchema.safeParse(env);
  if (!result.success) {
    const details = result.error.issues
      .map((issue) => `${issue.path.join('.')}: ${issue.message}`)
      .join('; ');
    throw new Error(`Invalid environment configuration: ${details}`);
  }
  return result.data;
}

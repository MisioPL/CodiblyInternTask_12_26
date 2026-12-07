import { z } from 'zod';

const DEV_SESSION_SECRET = 'development-only-secret-do-not-use-in-production';

const envSchema = z
  .object({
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
    // Stricter limit for registering and signing in, counted per client (guessing passwords).
    AUTH_RATE_LIMIT_PER_MINUTE: z.coerce.number().int().min(1).default(10),
    // Limit for handing out anonymous tokens, counted per client. Looser than the one for
    // passwords: nothing is guessed here, but many browsers can share one address (an office).
    ANONYMOUS_RATE_LIMIT_PER_MINUTE: z.coerce.number().int().min(1).default(60),
    // Signs the session tokens of accounts. Required in production, where a leaked or guessable
    // value would let anybody sign in as anybody.
    SESSION_SECRET: z.string().min(32, 'must be at least 32 characters').optional(),
  })
  .transform((env, context) => {
    if (env.SESSION_SECRET === undefined && env.NODE_ENV === 'production') {
      context.addIssue({ code: 'custom', path: ['SESSION_SECRET'], message: 'is required in production' });
      return z.NEVER;
    }
    return { ...env, SESSION_SECRET: env.SESSION_SECRET ?? DEV_SESSION_SECRET };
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

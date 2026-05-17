type AppEnvironment = 'development' | 'staging' | 'production' | 'test'

const strictEnvironmentNames = new Set<AppEnvironment>(['staging', 'production'])

const requiredStrictEnvVars = [
  'DATABASE_URL',
  'DIRECT_URL',
  'CLERK_SECRET_KEY',
  'CORS_ORIGIN',
  'SUPABASE_PROJECT_URL',
  'SUPABASE_SERVICE_ROLE_KEY',
] as const

const optionalNumericEnvVars = [
  'PORT',
  'WA_QUERY_TIMEOUT_MS',
  'WA_CONNECT_TIMEOUT_MS',
] as const

function normalizeEnvironment(value: string | undefined): AppEnvironment {
  const normalized = value?.trim().toLowerCase()

  if (normalized === 'production' || normalized === 'prod') return 'production'
  if (normalized === 'staging' || normalized === 'stage') return 'staging'
  if (normalized === 'test') return 'test'

  return 'development'
}

function isBlank(value: string | undefined): boolean {
  return !value || value.trim().length === 0
}

function validateNumericEnv(name: string, value: string | undefined) {
  if (isBlank(value)) return

  const parsed = Number(value)
  if (!Number.isInteger(parsed) || parsed <= 0) {
    throw new Error(`[Env] ${name} must be a positive integer.`)
  }
}

export function getAppEnvironment(): AppEnvironment {
  return normalizeEnvironment(process.env.APP_ENV || process.env.NODE_ENV)
}

export function validateServerEnv() {
  const appEnv = getAppEnvironment()
  const isStrict = strictEnvironmentNames.has(appEnv)

  for (const name of optionalNumericEnvVars) {
    validateNumericEnv(name, process.env[name])
  }

  const missing = requiredStrictEnvVars.filter((name) => isBlank(process.env[name]))

  if (missing.length > 0 && isStrict) {
    throw new Error(`[Env] Missing required ${appEnv} env var(s): ${missing.join(', ')}`)
  }

  if (missing.length > 0) {
    console.warn(`[Env] Missing env var(s) in ${appEnv}: ${missing.join(', ')}. Startup will continue outside staging/production.`)
  }

  if (!isBlank(process.env.SUPABASE_ANON_KEY) && !isBlank(process.env.SUPABASE_SERVICE_ROLE_KEY)) {
    return
  }

  if (isStrict && isBlank(process.env.SUPABASE_SERVICE_ROLE_KEY)) {
    throw new Error(`[Env] SUPABASE_SERVICE_ROLE_KEY is required in ${appEnv}. Do not rely on SUPABASE_ANON_KEY for backend media storage.`)
  }
}

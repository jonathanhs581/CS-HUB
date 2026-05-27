import * as Sentry from '@sentry/node'

const sentryDsn = process.env.SENTRY_DSN?.trim()

Sentry.init({
  dsn: sentryDsn,
  enabled: Boolean(sentryDsn),
  environment: process.env.APP_ENV || process.env.NODE_ENV || 'development',
  tracesSampleRate: Number(process.env.SENTRY_TRACES_SAMPLE_RATE ?? '0.1'),
})

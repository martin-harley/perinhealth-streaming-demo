/**
 * Stripped configuration — only the keys required by the streaming pipeline.
 */
export const configuration = () => ({
  app: {
    port: parseInt(process.env.PORT || '3000', 10),
    env: process.env.APP_MODE || 'dev',
    demoApiKey: process.env.DEMO_API_KEY || undefined,
  },
  claude: {
    apiKey: process.env.ANTHROPIC_API_KEY || '',
  },
  aws: {
    region: process.env.AWS_REGION || 'us-east-1',
    credentials: {
      accessKeyId:
        process.env.AWS_PERINHEALTH_BACKEND_USER_ACCESS_ACCESS_KEY_ID ||
        process.env.AWS_ACCESS_KEY_ID ||
        '',
      secretAccessKey:
        process.env.AWS_PERINHEALTH_BACKEND_USER_ACCESS_SECRET_ACCESS_KEY ||
        process.env.AWS_SECRET_ACCESS_KEY ||
        '',
    },
    s3: {
      buckets: {
        attachments: process.env.AWS_ATTACHMENTS_BUCKET || '',
        healthscribe: process.env.AWS_HEALTHSCRIBE_BUCKET || '',
      },
    },
    dynamodb: {
      tables: {
        callHistory: process.env.APP_MODE === 'dev'
          ? 'CallHistory'
          : `CallHistory_${process.env.APP_MODE || 'dev'}`,
      },
    },
  },
});

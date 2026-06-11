declare namespace Express {
  interface Request {
    user?: {
      userId: string
      clerkUserId?: string | null
      name: string
      role: string
      email?: string
      tenantId: string
      platformRole?: string | null
    }
  }
}

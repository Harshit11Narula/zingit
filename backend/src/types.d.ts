declare global {
  namespace Express {
    interface Request {
      user?: { id: string; email: string };
      ctx?: { membershipId: string; companyId: string; role: string; spendCap: number | null };
      rawBody?: Buffer;
    }
  }
}

export {};

export class ApiError extends Error {
  constructor(
    public override message: string,
    public status: number,
    public code: string,
  ) {
    super(message)
    this.name = 'ApiError'
  }
}

export const Errors = {
  unauthorized: (msg = 'Non autorisé') => new ApiError(msg, 401, 'UNAUTHORIZED'),
  forbidden: (msg = 'Accès interdit') => new ApiError(msg, 403, 'FORBIDDEN'),
  notFound: (resource: string) => new ApiError(`${resource} introuvable`, 404, 'NOT_FOUND'),
  conflict: (msg: string) => new ApiError(msg, 409, 'CONFLICT'),
  badRequest: (msg: string) => new ApiError(msg, 400, 'BAD_REQUEST'),
  internal: (msg = 'Erreur interne du serveur') => new ApiError(msg, 500, 'INTERNAL_ERROR'),
  insufficientStock: (product: string) =>
    new ApiError(`Stock insuffisant pour : ${product}`, 400, 'INSUFFICIENT_STOCK'),
  insufficientPoints: () =>
    new ApiError('Points de fidélité insuffisants', 400, 'INSUFFICIENT_POINTS'),
  rateLimited: () =>
    new ApiError('Trop de requêtes, veuillez patienter', 429, 'RATE_LIMITED'),
}

export function isApiError(err: unknown): err is ApiError {
  return err instanceof ApiError
}

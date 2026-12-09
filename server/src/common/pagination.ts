import { z } from 'zod';

/**
 * Pagination stable (SOC-03, §7) : tri limité à une liste blanche, départage par id,
 * taille plafonnée. Réponse : { donnees, page, taille, total }.
 */
export function paginationSchema<const S extends readonly [string, ...string[]]>(sorts: S) {
  return z.object({
    page: z.coerce.number().int().min(1).max(100000).default(1),
    taille: z.coerce.number().int().min(1).max(100).default(25),
    tri: z.enum(sorts).default(sorts[0]),
    sens: z.enum(['asc', 'desc']).default('desc'),
  });
}

export function pageArgs(params: { page: number; taille: number; tri: string; sens: 'asc' | 'desc' }) {
  return {
    skip: (params.page - 1) * params.taille,
    take: params.taille,
    orderBy: [{ [params.tri]: params.sens }, { id: 'asc' as const }],
  };
}

export const page = <T>(donnees: T[], total: number, params: { page: number; taille: number }) => ({ donnees, page: params.page, taille: params.taille, total });

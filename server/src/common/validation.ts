import { PipeTransform } from '@nestjs/common';
import { z } from 'zod';
import { invalid } from './errors';

/** Validation côté serveur de toute entrée (SOC-03). */
export class Zod<T extends z.ZodTypeAny> implements PipeTransform {
  constructor(private readonly schema: T) {}
  transform(value: unknown): z.infer<T> {
    const parsed = this.schema.safeParse(value);
    if (!parsed.success) {
      throw invalid('Données invalides.', parsed.error.issues.map(issue => ({ champ: issue.path.join('.'), message: issue.message })));
    }
    return parsed.data;
  }
}

export const uuid = z.string().uuid();
export const dateIso = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'format AAAA-MM-JJ attendu').refine(value => !Number.isNaN(Date.parse(value + 'T00:00:00Z')), 'date invalide');
export const heure = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'format HH:MM attendu');
export const texte = (max = 500) => z.string().trim().min(1).max(max);
export const centimes = z.number().int().safe();

export const toDate = (value: string) => new Date(value + 'T00:00:00Z');
export const fromDate = (value: Date | null | undefined) => (value ? value.toISOString().slice(0, 10) : null);

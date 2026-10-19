import { isIsoDate } from '@chimi/shared';
import { Transform } from 'class-transformer';
import { registerDecorator, type ValidationOptions } from 'class-validator';

/** Champ texte : espaces de début et de fin supprimés ; chaîne vide → undefined. */
export function Trim(): PropertyDecorator {
  return Transform(({ value }: { value: unknown }) => {
    if (typeof value !== 'string') return value;
    const trimmed = value.trim();
    return trimmed === '' ? undefined : trimmed;
  });
}

/** Date calendaire « AAAA-MM-JJ » réelle (le 30 février est refusé). */
export function IsIsoDateOnly(options?: ValidationOptions): PropertyDecorator {
  return (target: object, propertyName: string | symbol) => {
    registerDecorator({
      name: 'isIsoDateOnly',
      target: target.constructor,
      propertyName: propertyName.toString(),
      options: { message: 'La date doit être une date valide au format AAAA-MM-JJ.', ...options },
      validator: { validate: (value: unknown) => isIsoDate(value) },
    });
  };
}

import { IsInt, IsOptional, IsString, Max, MaxLength, Min, validateSync } from 'class-validator';
import { flattenValidationErrors } from './validation.pipe.js';

class Example {
  @IsInt({ message: 'Indiquez la quantité totale en stock.' })
  @Min(0, { message: 'Le stock ne peut pas être négatif.' })
  @Max(1000)
  stockQuantity?: number;

  @IsOptional()
  @IsString()
  @MaxLength(5)
  label?: string;
}

function errorsFor(value: Partial<Record<keyof Example, unknown>>) {
  return flattenValidationErrors(validateSync(Object.assign(new Example(), value)));
}

describe('messages de validation', () => {
  it('n’affiche que le message le plus utile pour un champ vide', () => {
    expect(errorsFor({})).toEqual([
      { field: 'stockQuantity', messages: ['Indiquez la quantité totale en stock.'] },
    ]);
  });

  it('garde les messages rédigés en français', () => {
    expect(errorsFor({ stockQuantity: -1 })).toEqual([
      { field: 'stockQuantity', messages: ['Le stock ne peut pas être négatif.'] },
    ]);
  });

  it('traduit les messages par défaut de la bibliothèque', () => {
    expect(errorsFor({ stockQuantity: 5000, label: 'beaucoup trop long' })).toEqual([
      { field: 'stockQuantity', messages: ['La valeur ne peut pas dépasser 1000.'] },
      { field: 'label', messages: ['5 caractères maximum.'] },
    ]);
  });
});

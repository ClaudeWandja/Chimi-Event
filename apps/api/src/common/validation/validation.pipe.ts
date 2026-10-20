import { HttpStatus, ValidationError, ValidationPipe } from '@nestjs/common';
import { ApiError } from '../errors/api-error.js';

export interface FieldError {
  field: string;
  messages: string[];
}

/**
 * Ordre de pertinence des règles : quand plusieurs échouent pour un même champ
 * (ex. champ vide → « nombre entier », « minimum », « maximum »), on n'affiche
 * que la plus utile, pour ne pas noyer l'utilisateur sous les messages.
 */
const PRIORITY = [
  'whitelistValidation',
  'isDefined',
  'equals',
  'isNotEmpty',
  'isString',
  'isInt',
  'isNumber',
  'isBoolean',
  'isEmail',
  'isUrl',
  'isIn',
  'isEnum',
  'isIsoDateOnly',
  'isISO4217CurrencyCode',
  'isTimeZone',
  'matches',
  'isArray',
  'arrayMinSize',
  'arrayMaxSize',
  'minLength',
  'maxLength',
  'min',
  'max',
];

/** Traductions des messages par défaut de class-validator (rédigés en anglais). */
const FRENCH_DEFAULTS: Record<string, (numbers: string[]) => string> = {
  whitelistValidation: () => 'Ce champ n’est pas attendu.',
  isDefined: () => 'Ce champ est obligatoire.',
  isNotEmpty: () => 'Ce champ est obligatoire.',
  isString: () => 'Ce champ doit être un texte.',
  isInt: () => 'Indiquez un nombre entier.',
  isNumber: () => 'Indiquez un nombre.',
  isBoolean: () => 'Indiquez oui ou non.',
  isEmail: () => 'Indiquez une adresse e-mail valide.',
  isUrl: () => 'Indiquez une adresse web valide.',
  isIn: () => 'Choisissez une valeur dans la liste proposée.',
  isEnum: () => 'Choisissez une valeur dans la liste proposée.',
  isArray: () => 'Une liste est attendue.',
  arrayMinSize: ([n]) => `Ajoutez au moins ${n} élément${Number(n) > 1 ? 's' : ''}.`,
  arrayMaxSize: ([n]) => `${n} éléments au maximum.`,
  minLength: ([n]) => `${n} caractère${Number(n) > 1 ? 's' : ''} minimum.`,
  maxLength: ([n]) => `${n} caractères maximum.`,
  min: ([n]) => `La valeur doit être d’au moins ${n}.`,
  max: ([n]) => `La valeur ne peut pas dépasser ${n}.`,
  matches: () => 'Le format n’est pas valide.',
  equals: () => 'Valeur non acceptée.',
};

/** Un message par défaut de class-validator mentionne toujours le nom technique du champ. */
function toFrench(constraint: string, message: string, property: string): string {
  const isDefaultEnglish = message.includes(property) || message.startsWith('each value');
  if (!isDefaultEnglish) return message;
  const translate = FRENCH_DEFAULTS[constraint];
  return translate ? translate(message.match(/\d+/g) ?? []) : 'Valeur non valide.';
}

function rank(constraint: string): number {
  const index = PRIORITY.indexOf(constraint);
  return index === -1 ? PRIORITY.length : index;
}

export function flattenValidationErrors(errors: ValidationError[], parent = ''): FieldError[] {
  return errors.flatMap((error) => {
    const field = parent ? `${parent}.${error.property}` : error.property;
    const own = error.constraints
      ? (() => {
          const [constraint, message] = Object.entries(error.constraints).sort(
            ([a], [b]) => rank(a) - rank(b),
          )[0]!;
          return [{ field, messages: [toFrench(constraint, message, error.property)] }];
        })()
      : [];
    return [...own, ...flattenValidationErrors(error.children ?? [], field)];
  });
}

/**
 * Validation stricte des entrées : propriétés inconnues refusées,
 * conversion des types, un message clair en français par champ.
 */
export function createValidationPipe(): ValidationPipe {
  return new ValidationPipe({
    whitelist: true,
    forbidNonWhitelisted: true,
    transform: true,
    transformOptions: { enableImplicitConversion: false },
    exceptionFactory: (errors) =>
      new ApiError(
        HttpStatus.BAD_REQUEST,
        'VALIDATION_FAILED',
        'Certaines informations sont manquantes ou incorrectes.',
        flattenValidationErrors(errors),
      ),
  });
}

import type { en } from './en';

export type Language = 'en' | 'ar';
export type PluralCategory = 'zero' | 'one' | 'two' | 'few' | 'many' | 'other';
/** `other` is always present. Each language must supply the categories its rule can return. */
export type PluralEntry = Partial<Record<PluralCategory, string>> & { other: string };

type English = typeof en;
export type MessageKey = keyof English;
export type Messages = { [K in MessageKey]: English[K] extends string ? string : Required<PluralEntry> };

type ParamNames<S> = S extends `${string}{${infer P}}${infer Rest}` ? P | ParamNames<Rest> : never;
type TextOf<K extends MessageKey> = English[K] extends { other: infer S } ? S : English[K];
type ParamsOf<K extends MessageKey> = Record<ParamNames<TextOf<K>>, string | number>;
/** Parameters are required exactly when the English text uses them. */
export type Args<K extends MessageKey> = [ParamNames<TextOf<K>>] extends [never] ? [] : [ParamsOf<K>];

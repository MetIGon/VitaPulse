import type { User } from '../types';

export function cn(...values: Array<string | false | null | undefined>): string {
  return values.filter(Boolean).join(' ');
}

export function initials(name?: string | null, contact?: string | null): string {
  const source = (name || '').trim();
  if (source) {
    const parts = source.split(/\s+/).filter(Boolean);
    if (parts.length >= 2) return (parts[0][0] + parts[1][0]).toUpperCase();
    return parts[0].slice(0, 2).toUpperCase();
  }
  const fallback = (contact || '').replace(/^\+/, '').trim();
  if (!fallback) return 'VP';
  return fallback.slice(0, 2).toUpperCase();
}

export function firstName(name?: string | null, contact?: string | null): string {
  const source = (name || '').trim();
  if (source) return source.split(/\s+/)[0];
  if (contact) return contact.includes('@') ? contact.split('@')[0] : contact;
  return 'друг';
}

export function userDisplayName(user: Pick<User, 'name' | 'contact'> | null | undefined): string {
  if (!user) return 'Пользователь';
  return user.name?.trim() || user.contact;
}

export function hashCode(value: string): number {
  let hash = 0;
  for (let i = 0; i < value.length; i += 1) {
    hash = (hash * 31 + value.charCodeAt(i)) | 0;
  }
  return Math.abs(hash);
}

/** Returns a readable hex color for avatars from the brand palette. */
export function avatarColor(seed: string): string {
  const palette = ['#1F6F5C', '#2C816B', '#5B7C99', '#B08968', '#168B72', '#C77A05'];
  return palette[hashCode(seed) % palette.length];
}

export function stripPhoneMask(contact: string): string {
  return contact.replace(/\s+/g, ' ').trim();
}

export function formatPhonePretty(contact: string): string {
  const digits = contact.replace(/\D/g, '');
  if (digits.length === 11 && digits.startsWith('7')) {
    return `+7 ${digits.slice(1, 4)} ${digits.slice(4, 7)}-${digits.slice(7, 9)}-${digits.slice(9, 11)}`;
  }
  return contact;
}

export function formatContact(contact: string, type?: 'email' | 'phone'): string {
  if (type === 'phone' || (!contact.includes('@') && /^\+?\d/.test(contact))) {
    return formatPhonePretty(contact);
  }
  return contact;
}

export function plural(n: number, one: string, few: string, many: string): string {
  const abs = Math.abs(n) % 100;
  const last = abs % 10;
  if (abs > 10 && abs < 20) return many;
  if (last > 1 && last < 5) return few;
  if (last === 1) return one;
  return many;
}

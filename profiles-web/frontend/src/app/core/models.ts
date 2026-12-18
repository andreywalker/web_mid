// Types of the JSON the API sends and receives.

export interface User {
  id: number;
  email: string;
  display_name: string;
  created_at: string;
}

export interface Me {
  user: User;
  backup: { revision: number; updated_at: string | null; persons: number; groups: number; fields: number };
}

export interface AuthResponse {
  token: string;
  user: User;
}

export interface Group {
  id: string;
  name: string;
  is_default: boolean;
  person_count: number;
}

export type FieldType = 'TEXT' | 'NUMBER' | 'DATE' | 'BOOLEAN';

export interface FieldDef {
  id: string;
  name: string;
  type: FieldType;
  deletable: boolean;
  position: number;
  built_in_key: string | null;
}

export interface CustomValue {
  field_id: string;
  name: string;
  type: FieldType;
  built_in_key: string | null;
  value: string;
}

/** What the web form sends. */
export interface PersonInput {
  first_name: string;
  surname: string;
  name: string;
  birth_date: string; // YYYY-MM-DD
  group_id: string;
  met: string;
  subtitle: string;
  photo: string | null; // sha256 of the photo
  phone: string;
  telegram: string;
  instagram: string;
  other_media: string;
  values: Record<string, string>; // field id -> value
}

export interface Person extends Omit<PersonInput, 'phone' | 'telegram' | 'instagram' | 'other_media'> {
  id: string;
  phone: string | null;
  telegram: string | null;
  instagram: string | null;
  other_media: string | null;
  group: { id: string; name: string; is_default: boolean } | null;
  age: number;
  next_birthday: string;
  days_until_birthday: number;
  turns: number;
  custom_fields: CustomValue[];
  share_token: string | null;
  updated_at: string;
}

export interface Page<T> {
  items: T[];
  total: number;
  page: number;
  page_size: number;
  pages: number;
}

export interface PersonQuery {
  search?: string;
  group_id?: string;
  sort?: string;
  page?: number;
  page_size?: number;
}

export interface HistoryEntry {
  id: string;
  source: 'web' | 'phone';
  time: string;
  changes: { kind: 'person' | 'group' | 'field'; id: string; action: 'created' | 'edited' | 'deleted'; label: string }[];
}

export interface SharedPerson {
  first_name: string;
  surname: string;
  name: string;
  subtitle: string;
  age: number;
  birthday: string; // MM-DD
  next_birthday: string;
  days_until_birthday: number;
  turns: number;
  custom_fields: CustomValue[];
  has_photo: boolean;
  owner: string;
}

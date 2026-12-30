export interface FieldSpec {
  key: string;
  label: string;
  kind: 'text' | 'secret' | 'email' | 'select' | 'url';
  placeholder?: string;
  help?: string;
  required?: boolean;
  options?: { value: string; label: string }[];
}

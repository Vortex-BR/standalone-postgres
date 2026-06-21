interface TemplateContact {
  name: string;
  phone: string;
  customFields: Record<string, unknown>;
}

export function resolveMessageTemplate(template: string, contact: TemplateContact): string {
  const values: Record<string, unknown> = {
    ...contact.customFields,
    name: contact.name,
    phone: contact.phone,
  };

  return template.replace(/\{([^{}]+)\}/g, (_match, key: string) => {
    const value = values[key.trim()];
    return value === null || value === undefined ? '' : String(value);
  });
}

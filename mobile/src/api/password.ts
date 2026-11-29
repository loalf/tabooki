import { useMutation, useQueryClient } from '@tanstack/react-query';

import { api, ApiError } from './client';

/** A 422 from the password endpoint: which field is wrong (currentPassword, newPassword). */
export class PasswordError extends ApiError {
  readonly fields: string[];

  constructor(status: number, fields: string[] = []) {
    super(status);
    this.fields = fields;
  }
}

export const MIN_PASSWORD_LENGTH = 8;

/**
 * Change it, or add one (currentPassword empty) after signing up with Google. This phone stays
 * signed in; the other phones and browsers are signed out.
 */
export function useChangePassword() {
  const queryClient = useQueryClient();
  return useMutation<void, PasswordError, { currentPassword: string; newPassword: string }>({
    mutationFn: async (body) => {
      const { error, response } = await api.POST('/api/me/password', { body });
      if (!response.ok) {
        const violations = error && typeof error === 'object' && 'violations' in error ? (error as { violations: { propertyPath: string }[] }).violations : [];
        throw new PasswordError(response.status, violations.map((v) => v.propertyPath));
      }
    },
    // A first password changes Me.hasPassword.
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['me'] }),
  });
}

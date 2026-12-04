export const MIN_PASSWORD_LENGTH = 8;

/**
 * The rules every new password must meet. The server's schema enforces them, and the
 * requirement chips under each "New password" field show which ones are met as the User types.
 * Login does not check them: passwords set before they existed keep working.
 */
export const PASSWORD_REQUIREMENTS = [
  {
    label: `${MIN_PASSWORD_LENGTH}+ characters`,
    message: `Use at least ${MIN_PASSWORD_LENGTH} characters.`,
    isMet: (password: string) => password.length >= MIN_PASSWORD_LENGTH,
  },
  {
    label: "Uppercase letter",
    message: "Add at least one uppercase letter.",
    isMet: (password: string) => /[A-Z]/.test(password),
  },
  {
    label: "Number",
    message: "Add at least one number.",
    isMet: (password: string) => /\d/.test(password),
  },
  {
    label: "Special character",
    message: "Add at least one special character.",
    isMet: (password: string) => /[^A-Za-z0-9]/.test(password),
  },
] as const;

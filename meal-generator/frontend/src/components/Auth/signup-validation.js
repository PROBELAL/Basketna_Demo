export function signupError({ name, email, password, confirmPassword }) {
  if (!name.trim() || name.trim().length > 100) return 'invalid_name';
  const address = email.trim();
  if (address.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(address)) return 'invalid_email';
  if ([...password].length < 10 || new TextEncoder().encode(password).length > 72) return 'invalid_password';
  if (password !== confirmPassword) return 'password_mismatch';
  return '';
}

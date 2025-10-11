// Use Web Crypto API which works in both Node.js and Edge Runtime
export async function hashPassword(password: string): Promise<string> {
  const encoder = new TextEncoder();
  const data = encoder.encode(password);
  const hashBuffer = await crypto.subtle.digest('SHA-256', data);
  const hashArray = Array.from(new Uint8Array(hashBuffer));
  const hashHex = hashArray.map(b => b.toString(16).padStart(2, '0')).join('');
  return hashHex;
}

export function verifyPassword(inputPassword: string): boolean {
  const correctPassword = process.env.AUTH_PASSWORD;
  if (!correctPassword) {
    throw new Error('AUTH_PASSWORD environment variable is not set');
  }
  return inputPassword === correctPassword;
}

export async function getAuthToken(): Promise<string> {
  const password = process.env.AUTH_PASSWORD;
  if (!password) {
    throw new Error('AUTH_PASSWORD environment variable is not set');
  }
  return await hashPassword(password);
}

export async function verifyAuthToken(token: string): Promise<boolean> {
  try {
    const expectedToken = await getAuthToken();
    return token === expectedToken;
  } catch {
    return false;
  }
}


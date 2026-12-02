import { cookies } from 'next/headers';
import { verifyAdminToken, AdminPayload } from './auth';

/**
 * Verifies the admin JWT session cookie for protected /api/admin/* endpoints.
 */
export async function requireAdmin(): Promise<AdminPayload | null> {
  try {
    const cookieStore = await cookies();
    const token = cookieStore.get('avora_admin_token')?.value;
    if (!token) return null;
    return await verifyAdminToken(token);
  } catch {
    return null;
  }
}

export async function mohonEmelAkaun(action: 'reset' | 'resend' | 'change', email: string, token?: string) {
  try {
    const response = await fetch('/api/auth/account-email', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: JSON.stringify({ action, email }),
    });
    const hasil = await response.json();
    return { error: response.ok ? null : new Error(hasil.error || `HTTP ${response.status}`) };
  } catch (error) {
    return { error: error instanceof Error ? error : new Error(String(error)) };
  }
}
